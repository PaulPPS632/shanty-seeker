-- ==========================================================================
-- Roles (USER / ADMIN) y panel de administracion de creditos.
--
-- Idea de seguridad, que es lo contrario de como funciona el backend:
--   * creditos_otorgar()       -> NADIE la ejecuta salvo el dueno de la base.
--                                 Ni siquiera service_role. Es lo que impide
--                                 que una fuga de la secret key acune creditos.
--   * creditos_otorgar_admin() -> la ejecuta `authenticated`, PERO comprueba
--                                 por dentro que auth.uid() sea ADMIN.
--
-- La diferencia clave: el admin se identifica con auth.uid(), que sale del JWT
-- verificado por Supabase, NO de un parametro. Un usuario normal que llame a
-- la funcion desde la consola del navegador se lleva un 'no_autorizado', y no
-- hay forma de suplantar a otro porque el uuid no se pasa: se lee del token.
--
-- Fichero idempotente, igual que 20260909143000.
-- ==========================================================================


-- --------------------------------------------------------------------------
-- Rol por usuario. Una fila por usuario, igual que creditos_saldo.
-- --------------------------------------------------------------------------
create table if not exists public.usuario_roles (
  user_id        uuid        primary key
                             references auth.users (id) on delete cascade,
  rol            text        not null default 'USER',
  -- Quien lo cambio la ultima vez, para poder auditar un ascenso a ADMIN.
  asignado_por   uuid        references auth.users (id) on delete set null,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),

  constraint usuario_roles_rol_ok check (rol in ('USER', 'ADMIN'))
);

-- Listar todos los admins es una consulta frecuente del panel y son pocos:
-- indice parcial diminuto.
create index if not exists usuario_roles_admin_idx
  on public.usuario_roles (user_id)
  where rol = 'ADMIN';


-- --------------------------------------------------------------------------
-- es_admin(): el guardian de todo lo de abajo.
--
-- STABLE y SECURITY DEFINER: tiene que poder leer usuario_roles desde dentro
-- de otra funcion sin depender de los permisos del llamante, y sin que RLS
-- (que solo deja ver la fila propia) la ciegue.
-- --------------------------------------------------------------------------
create or replace function public.es_admin(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select r.rol = 'ADMIN' from public.usuario_roles r where r.user_id = p_user_id),
    false
  );
$$;

comment on function public.es_admin(uuid) is
  'true si el usuario es ADMIN. Sin argumento usa auth.uid(), que es el uso normal.';


-- --------------------------------------------------------------------------
-- Alta de usuario -> rol USER.
--
-- Mismo contrato que el trigger de creditos: corre DENTRO de la transaccion
-- de GoTrue, asi que se traga cualquier error. Un fallo aqui no puede impedir
-- que alguien se registre.
-- --------------------------------------------------------------------------
create or replace function public.roles_on_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.usuario_roles (user_id, rol)
  values (new.id, 'USER')
  on conflict (user_id) do nothing;

  return new;
exception when others then
  raise warning 'roles: no se pudo asignar rol a % (%): %',
    new.id, coalesce(new.email, '-'), sqlerrm;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_roles on auth.users;
create trigger on_auth_user_created_roles
  after insert on auth.users
  for each row execute function public.roles_on_auth_user_created();


-- Backfill: todos los usuarios existentes quedan como USER.
-- El primer ADMIN se nombra a mano, ver el comentario al final del fichero.
insert into public.usuario_roles (user_id, rol)
select u.id, 'USER'
  from auth.users u
 where u.deleted_at is null
   and coalesce(u.is_anonymous, false) = false
on conflict (user_id) do nothing;


-- ==========================================================================
-- API del panel de administracion.
--
-- Todas comprueban es_admin(auth.uid()) por dentro y se conceden a
-- `authenticated`: las llama el navegador del admin directamente, sin pasar
-- por el backend. Ninguna acepta el uuid del admin como parametro -- se lee
-- del JWT -- asi que no se puede suplantar.
-- ==========================================================================


-- --------------------------------------------------------------------------
-- Listado de usuarios con su rol y su saldo. Es la pantalla principal.
-- --------------------------------------------------------------------------
create or replace function public.admin_listar_usuarios(
  p_busqueda text default null,
  p_limite   integer default 100,
  p_offset   integer default 0
)
returns table (
  user_id        uuid,
  email          text,
  rol            text,
  saldo          integer,
  total_gastado  bigint,
  total_recibido bigint,
  creado_en      timestamptz,
  ultimo_acceso  timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.es_admin(auth.uid()) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  return query
    select u.id,
           u.email,
           coalesce(r.rol, 'USER'),
           coalesce(s.saldo, 0),
           coalesce(s.total_gastado, 0),
           coalesce(s.total_recibido, 0),
           u.created_at,
           u.last_sign_in_at
      from auth.users u
      left join public.usuario_roles  r on r.user_id = u.id
      left join public.creditos_saldo s on s.user_id = u.id
     where u.deleted_at is null
       and coalesce(u.is_anonymous, false) = false
       and (p_busqueda is null or btrim(p_busqueda) = ''
            or u.email ilike '%' || btrim(p_busqueda) || '%')
     order by u.created_at desc
     limit greatest(least(coalesce(p_limite, 100), 500), 1)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;


-- --------------------------------------------------------------------------
-- Recargar creditos a un usuario. El corazon del panel.
--
-- Reusa creditos_otorgar(), que es la que mantiene saldo y libro en la misma
-- transaccion. Aqui solo se anade el control de acceso y la traza de QUIEN
-- recargo.
-- --------------------------------------------------------------------------
create or replace function public.admin_otorgar_creditos(
  p_user_id uuid,
  p_monto   integer,
  p_nota    text default null
)
returns table (
  ok            boolean,
  motivo        text,
  movimiento_id bigint,
  saldo_final   integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
begin
  if not public.es_admin(v_admin) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  -- Techo por operacion: un dedo resbalado no deberia poder regalar un millon.
  -- Para mas, se repite la operacion (y quedan dos asientos en el libro).
  if p_monto is null or p_monto = 0 or abs(p_monto) > 100000 then
    return query select false, 'monto_invalido'::text, null::bigint, 0;
    return;
  end if;

  return query
    select * from public.creditos_otorgar(
      p_user_id,
      p_monto,
      case when p_monto > 0 then 'recarga' else 'ajuste' end,
      p_nota,
      -- Traza de quien lo hizo. creditos_otorgar ya guarda session_user, pero
      -- eso seria 'authenticator' para todas las llamadas via PostgREST: el
      -- unico dato util es este uuid.
      jsonb_build_object('admin_id', v_admin, 'via', 'panel')
    );
end;
$$;


-- --------------------------------------------------------------------------
-- Cambiar el rol de un usuario.
-- --------------------------------------------------------------------------
create or replace function public.admin_cambiar_rol(
  p_user_id uuid,
  p_rol     text
)
returns table (ok boolean, motivo text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
begin
  if not public.es_admin(v_admin) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  if p_rol not in ('USER', 'ADMIN') then
    return query select false, 'rol_invalido'::text;
    return;
  end if;

  -- Un admin no puede degradarse a si mismo: es la forma mas facil de dejar
  -- el sistema sin ningun administrador y tener que entrar por el editor SQL.
  if p_user_id = v_admin and p_rol <> 'ADMIN' then
    return query select false, 'no_puedes_degradarte'::text;
    return;
  end if;

  insert into public.usuario_roles (user_id, rol, asignado_por)
  values (p_user_id, p_rol, v_admin)
  on conflict (user_id) do update
    set rol = excluded.rol,
        asignado_por = excluded.asignado_por,
        actualizado_en = now();

  return query select true, 'ok'::text;
end;
$$;


-- --------------------------------------------------------------------------
-- Movimientos de un usuario cualquiera: para investigar en que se le fue el
-- saldo. Es la version admin de creditos_mis_movimientos.
-- --------------------------------------------------------------------------
create or replace function public.admin_movimientos(
  p_user_id uuid,
  p_limite  integer default 50
)
returns table (
  id              bigint,
  creado_en       timestamptz,
  tipo            text,
  estado          text,
  accion          text,
  objetivo        text,
  origen          text,
  delta           integer,
  saldo_posterior integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.es_admin(auth.uid()) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  return query
    select m.id, m.creado_en, m.tipo, m.estado, m.accion, m.objetivo,
           m.origen, m.delta, m.saldo_posterior
      from public.creditos_movimientos m
     where m.user_id = p_user_id
     order by m.creado_en desc
     limit greatest(least(coalesce(p_limite, 50), 500), 1);
end;
$$;


-- --------------------------------------------------------------------------
-- Resumen para la cabecera del panel.
-- --------------------------------------------------------------------------
create or replace function public.admin_resumen()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v jsonb;
begin
  if not public.es_admin(auth.uid()) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'usuarios',        (select count(*) from auth.users
                         where deleted_at is null and coalesce(is_anonymous,false) = false),
    'admins',          (select count(*) from public.usuario_roles where rol = 'ADMIN'),
    'saldo_total',     (select coalesce(sum(saldo), 0) from public.creditos_saldo),
    'gastado_hoy',     (select coalesce(-sum(delta), 0) from public.creditos_movimientos
                         where tipo = 'consumo' and creado_en >= date_trunc('day', now())),
    'consultas_hoy',   (select count(*) from public.creditos_movimientos
                         where tipo = 'consumo' and creado_en >= date_trunc('day', now())),
    'rechazos_hoy',    (select count(*) from public.creditos_movimientos
                         where tipo = 'rechazo' and creado_en >= date_trunc('day', now())),
    'reservas_colgadas',(select count(*) from public.creditos_movimientos
                         where estado = 'reservado' and creado_en < now() - interval '15 minutes')
  ) into v;

  return v;
end;
$$;


-- --------------------------------------------------------------------------
-- Lo mas buscado. Es el "conteo de busquedas" que motivo todo esto.
-- --------------------------------------------------------------------------
create or replace function public.admin_top_busquedas(
  p_dias   integer default 30,
  p_limite integer default 50
)
returns table (
  accion   text,
  objetivo text,
  veces    bigint,
  usuarios bigint,
  creditos bigint,
  ultima   timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.es_admin(auth.uid()) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  return query
    select m.accion,
           m.objetivo,
           count(*),
           count(distinct m.user_id),
           coalesce(sum(coalesce(m.costo_final, -m.delta)), 0)::bigint,
           max(m.creado_en)
      from public.creditos_movimientos m
     where m.tipo = 'consumo'
       and m.objetivo is not null
       and m.creado_en >= now() - make_interval(days => greatest(coalesce(p_dias, 30), 1))
     group by m.accion, m.objetivo
     order by count(*) desc
     limit greatest(least(coalesce(p_limite, 50), 500), 1);
end;
$$;


-- ==========================================================================
-- SEGURIDAD
-- ==========================================================================

alter table public.usuario_roles enable row level security;

-- Cada uno ve su propio rol (el frontend lo necesita para decidir si pinta el
-- enlace al panel). Los admins ven todos, para el listado.
drop policy if exists "usuario_roles_select_propio" on public.usuario_roles;
create policy "usuario_roles_select_propio" on public.usuario_roles
  for select to authenticated
  using ((select auth.uid()) = user_id or public.es_admin((select auth.uid())));

-- SIN politicas de insert/update/delete.
--
-- Esto es lo que impide el ascenso propio. Con una politica de UPDATE al
-- estilo favoritos, cualquier usuario abriria la consola y correria
--     supabase.from('usuario_roles').update({rol:'ADMIN'}).eq('user_id', miId)
-- y RLS lo autorizaria, porque la fila es suya. El rol solo se cambia por
-- admin_cambiar_rol(), que exige ser ADMIN de antemano.
revoke all on public.usuario_roles from public, anon, authenticated, service_role;
grant select on public.usuario_roles to authenticated;
-- El backend lo lee para poder eximir a los admins del cobro, si algun dia se
-- quiere. Solo lectura.
grant select on public.usuario_roles to service_role;


-- ---- EXECUTE ------------------------------------------------------------
-- Estas SI se conceden a `authenticated`: las llama el navegador del admin.
-- Es seguro porque cada una comprueba es_admin(auth.uid()) por dentro, y el
-- uuid sale del JWT verificado por Supabase, no de un parametro.
revoke all on function public.admin_listar_usuarios(text,integer,integer) from public, anon;
grant execute on function public.admin_listar_usuarios(text,integer,integer) to authenticated;

revoke all on function public.admin_otorgar_creditos(uuid,integer,text) from public, anon;
grant execute on function public.admin_otorgar_creditos(uuid,integer,text) to authenticated;

revoke all on function public.admin_cambiar_rol(uuid,text) from public, anon;
grant execute on function public.admin_cambiar_rol(uuid,text) to authenticated;

revoke all on function public.admin_movimientos(uuid,integer) from public, anon;
grant execute on function public.admin_movimientos(uuid,integer) to authenticated;

revoke all on function public.admin_resumen() from public, anon;
grant execute on function public.admin_resumen() to authenticated;

revoke all on function public.admin_top_busquedas(integer,integer) from public, anon;
grant execute on function public.admin_top_busquedas(integer,integer) to authenticated;

-- es_admin la usa el frontend para saber si pinta el enlace al panel.
revoke all on function public.es_admin(uuid) from public, anon;
grant execute on function public.es_admin(uuid) to authenticated, service_role;

-- El trigger no lo llama nadie de fuera.
revoke all on function public.roles_on_auth_user_created()
  from public, anon, authenticated, service_role;

-- OJO: creditos_otorgar() sigue SIN concederse a nadie (ni a service_role).
-- admin_otorgar_creditos la invoca desde dentro, y como es SECURITY DEFINER
-- corre con los permisos del dueno, asi que no hace falta el grant. Esa es la
-- razon de tener dos funciones en vez de una.


-- --------------------------------------------------------------------------
-- PostgREST cachea el esquema.
-- --------------------------------------------------------------------------
notify pgrst, 'reload schema';


-- ==========================================================================
-- NOMBRAR AL PRIMER ADMIN
--
-- No se puede hacer desde el panel (haria falta ya ser admin), asi que va a
-- mano UNA vez, desde el editor SQL del dashboard:
--
--   insert into public.usuario_roles (user_id, rol)
--   select id, 'ADMIN' from auth.users where email = 'tu@correo.com'
--   on conflict (user_id) do update set rol = 'ADMIN', actualizado_en = now();
--
-- Comprobarlo:
--   select u.email, r.rol from auth.users u
--     join public.usuario_roles r on r.user_id = u.id where r.rol = 'ADMIN';
-- ==========================================================================
