-- ==========================================================================
-- Creditos: saldo por usuario + libro mayor (auditoria de busquedas).
--
-- Reglas del diseno:
--   * El saldo es una columna materializada. Se decrementa con un UPDATE
--     condicional atomico; el CHECK saldo >= 0 es la ultima red.
--   * El libro mayor NUNCA reescribe importes: una correccion es una fila
--     nueva que apunta a la original (ref_movimiento_id). Asi sum(delta)
--     siempre es igual al saldo.
--   * Nadie escribe estas tablas directamente. Ni el navegador, ni el backend
--     con la clave secreta. Todo pasa por las funciones SECURITY DEFINER.
--
-- Este fichero es IDEMPOTENTE de principio a fin: se puede re-ejecutar entero
-- sin errores. (La migracion 20260827000000 no lo es -- sus `create policy` no
-- llevan guarda -- y por eso hace falta `supabase migration repair` antes del
-- primer `db push`. Ver el README de despliegue.)
-- ==========================================================================


-- --------------------------------------------------------------------------
-- Configuracion. Precios y bono viven en la base para poder cambiar una
-- tarifa con un UPDATE, sin desplegar el backend.
-- --------------------------------------------------------------------------
create table if not exists public.creditos_config (
  clave          text        primary key,
  valor          jsonb       not null,
  descripcion    text,
  actualizado_en timestamptz not null default now()
);

insert into public.creditos_config (clave, valor, descripcion) values
  ('bono_inicial',
   '100'::jsonb,
   'Creditos que recibe un usuario al registrarse.'),

  -- Precio MAXIMO que se reserva por accion. Lo que se cobra de verdad se
  -- decide al liquidar: una ficha RUC que salio de la cache cuesta 0.
  -- Unidad de referencia: una ranura de la cola serial de SUNAT.
  ('precios',
   '{
      "ruc":             2,
      "foto":            3,
      "foto.cache":      3,
      "trabajo":         2,
      "utp":             4,
      "campanias":       1,
      "cupones.pdf":     2,
      "cupones.50":      2,
      "padron.search":   1,
      "padron.dni":      1,
      "padron.nombre":   1,
      "telefonos":       1,
      "empresas":        1
    }'::jsonb,
   'Precio maximo reservado por accion. 0 = gratis pero se audita igual.'),

  ('reserva_max_edad_min',
   '15'::jsonb,
   'Minutos tras los cuales una reserva sin liquidar se devuelve sola.')
on conflict (clave) do nothing;


-- --------------------------------------------------------------------------
-- Saldo: una fila por usuario. Es el punto de serializacion de todo el
-- sistema: el row lock de esta fila es lo que impide el saldo negativo.
-- --------------------------------------------------------------------------
create table if not exists public.creditos_saldo (
  user_id        uuid        primary key
                             references auth.users (id) on delete cascade,
  -- integer y no numeric: son unidades enteras y cabe de sobra.
  saldo          integer     not null default 0,
  -- Contadores monotonos para el panel. Se mantienen en el mismo UPDATE, asi
  -- que son gratis, y al ser monotonos no anaden invariantes nuevos.
  total_gastado  bigint      not null default 0,
  total_recibido bigint      not null default 0,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),

  constraint creditos_saldo_no_negativo check (saldo >= 0)
);


-- --------------------------------------------------------------------------
-- Libro mayor. Es a la vez la contabilidad y el "conteo de busquedas": cada
-- fila dice quien, que endpoint, que DNI/RUC busco, cuanto costo y de donde
-- salio el dato.
-- --------------------------------------------------------------------------
create table if not exists public.creditos_movimientos (
  id                bigint generated always as identity primary key,
  user_id           uuid        not null
                                references auth.users (id) on delete cascade,

  -- Negativo = consumo, positivo = abono, 0 = fila de auditoria sin coste.
  delta             integer     not null,
  -- Saldo justo despues de este movimiento. Hace el libro auto-verificable.
  saldo_posterior   integer     not null,

  tipo              text        not null,
  estado            text        not null default 'liquidado',

  -- ---- auditoria de la busqueda -----------------------------------------
  -- Codigo corto y estable: 'ruc', 'foto', 'trabajo', 'telefonos'...
  accion            text        not null,
  -- Patron de la ruta, no la URL cruda: 'GET /api/ruc/:ruc'. Asi agrupa.
  endpoint          text,
  -- LO BUSCADO: el DNI o el RUC. Esta es la columna del conteo de busquedas.
  objetivo          text,
  -- Se rellena al liquidar: 'db' | 'sunat' | 'reniec' | 'mtpe' | 'barrido'.
  origen            text,

  -- ---- contabilidad ------------------------------------------------------
  costo_final       integer,
  -- Una fila de reembolso apunta a la reserva que corrige.
  ref_movimiento_id bigint      references public.creditos_movimientos (id)
                                on delete set null,

  -- ---- trazabilidad ------------------------------------------------------
  -- Clave de idempotencia GENERADA POR EL BACKEND.
  -- OJO: NO se usa req_id para esto. requestContext.ts acepta el header
  -- X-Request-Id entrante, o sea que lo controla el cliente; usarlo como
  -- clave de cobro daria busquedas gratis ilimitadas mandando siempre el
  -- mismo valor.
  idem_key          uuid,
  -- reqId de la peticion HTTP, solo para cruzar con los logs de pino/nginx.
  req_id            text,
  -- Agrupador logico: todas las llamadas de una misma vista de persona.
  grupo             uuid,
  meta              jsonb       not null default '{}'::jsonb,

  creado_en         timestamptz not null default now(),
  liquidado_en      timestamptz,

  constraint creditos_mov_tipo_ok check (
    tipo in ('consumo','reembolso','recarga','bono_inicial','ajuste','rechazo')
  ),
  constraint creditos_mov_estado_ok check (
    estado in ('reservado','liquidado','revertido','rechazado')
  ),
  -- El signo del delta tiene que cuadrar con el tipo. Sin esto una 'recarga'
  -- podria restar creditos y el nombre mentiria.
  constraint creditos_mov_signo_ok check (
       (tipo = 'consumo'                               and delta <= 0)
    or (tipo in ('reembolso','recarga','bono_inicial') and delta >  0)
    or (tipo = 'rechazo'                               and delta =  0)
    or (tipo = 'ajuste')
  ),
  constraint creditos_mov_saldo_ok check (saldo_posterior >= 0),
  constraint creditos_mov_costo_ok check (costo_final is null or costo_final >= 0),
  constraint creditos_mov_reembolso_ref check (
    tipo <> 'reembolso' or ref_movimiento_id is not null
  )
);


-- --------------------------------------------------------------------------
-- Indices. Uno por consulta, y cada uno justificado.
-- --------------------------------------------------------------------------

-- (1) "ultimos N movimientos del usuario X": panel del usuario y snippets de
--     admin. El DESC calza con el ORDER BY -> index scan sin sort. Tambien
--     sirve "gasto del mes de X" como range scan dentro del prefijo user_id.
create index if not exists creditos_mov_user_creado_idx
  on public.creditos_movimientos (user_id, creado_en desc);

-- (2) Idempotencia. Es la busqueda y a la vez la garantia FISICA de no cobrar
--     dos veces. Parcial: los movimientos de admin y los reembolsos no llevan
--     clave y no ensucian el indice. El par (user_id, idem_key) evita que una
--     clave repetida entre dos usuarios distintos cruce sus movimientos.
create unique index if not exists creditos_mov_idem_uidx
  on public.creditos_movimientos (user_id, idem_key)
  where idem_key is not null;

-- (3) Anti-doble-reembolso DECLARATIVO: una reserva no puede tener mas de un
--     movimiento que la corrija, aunque alguien escriba SQL a mano.
create unique index if not exists creditos_mov_ref_uidx
  on public.creditos_movimientos (ref_movimiento_id)
  where ref_movimiento_id is not null;

-- (4) Barrido de reservas huerfanas (el backend murio a mitad de peticion).
--     Indice parcial diminuto: solo contiene las reservas vivas. Al liquidar,
--     la fila sale del indice sola.
create index if not exists creditos_mov_reservados_idx
  on public.creditos_movimientos (creado_en)
  where estado = 'reservado';

-- (5) EL CONTEO DE BUSQUEDAS: cuantas veces se consulto el RUC X o el DNI Y.
--     accion va primero porque particiona el espacio de nombres de objetivo
--     (un DNI y un RUC no son la misma clase de cosa).
create index if not exists creditos_mov_accion_objetivo_idx
  on public.creditos_movimientos (accion, objetivo, creado_en desc)
  where objetivo is not null;

-- (6) "cuanto costo esta vista de persona": agrupa las N llamadas a /ruc mas
--     el padron, el telefono y el MTPE de una misma pagina.
create index if not exists creditos_mov_grupo_idx
  on public.creditos_movimientos (grupo)
  where grupo is not null;

-- NO se crea indice suelto sobre (creado_en): el informe "gasto total por
-- usuario este mes" es un agregado sobre todos los usuarios y el planner
-- resuelve con el indice (1) o un seq scan paralelo. Un indice mas se pagaria
-- en CADA insert de CADA consulta de RUC.
-- Cuando la tabla pase de ~50M filas, `create index using brin (creado_en)`
-- es la herramienta correcta para informes por rango de fechas sobre una
-- tabla append-only naturalmente ordenada. Todavia no.


-- ==========================================================================
-- Funciones
--
-- Todas llevan `set search_path = ''`, que obliga a calificar cada nombre con
-- su esquema. Sin eso, una funcion SECURITY DEFINER es un vector de escalada:
-- cualquiera que pueda crear objetos en un esquema del search_path del
-- llamante puede sombrear un nombre y ejecutar su codigo como el dueno.
-- (pg_catalog se busca siempre, asi que now(), coalesce, etc. resuelven.)
-- ==========================================================================


-- --------------------------------------------------------------------------
-- Lector de configuracion.
-- --------------------------------------------------------------------------
create or replace function public.creditos_conf(
  p_clave   text,
  p_defecto jsonb default null
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select c.valor from public.creditos_config c where c.clave = p_clave),
    p_defecto
  );
$$;


-- --------------------------------------------------------------------------
-- Sonda de arranque del backend.
-- --------------------------------------------------------------------------
create or replace function public.creditos_ping()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('ok', true, 'ts', now());
$$;


-- --------------------------------------------------------------------------
-- Alta perezosa de la cuenta. Devuelve false si el uuid no existe en
-- auth.users (token forjado, o usuario borrado entre el login y la llamada).
-- Siempre crea en 0: el bono de alta lo decide UNICAMENTE el trigger, para
-- que nadie lo cobre dos veces.
-- --------------------------------------------------------------------------
create or replace function public.creditos_asegurar_cuenta(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.creditos_saldo (user_id, saldo)
  values (p_user_id, 0)
  on conflict (user_id) do nothing;

  return true;
exception when foreign_key_violation then
  return false;
end;
$$;


-- --------------------------------------------------------------------------
-- Saldo de un usuario (lo usa GET /api/creditos y el modo `log`).
-- --------------------------------------------------------------------------
create or replace function public.creditos_saldo_de(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'saldo',          coalesce(s.saldo, 0),
    'total_gastado',  coalesce(s.total_gastado, 0),
    'total_recibido', coalesce(s.total_recibido, 0),
    'existe',         (s.user_id is not null)
  )
  from (select p_user_id as uid) q
  left join public.creditos_saldo s on s.user_id = q.uid;
$$;


-- --------------------------------------------------------------------------
-- RESERVA. Cobra por adelantado el precio maximo de una accion.
--
-- Devuelve:
--   ok            -> el backend sigue (200) o corta (402)
--   motivo        -> 'reservado' | 'gratis' | 'duplicado'
--                    | 'saldo_insuficiente' | 'usuario_desconocido'
--   movimiento_id -> el id con el que MAS TARDE se llama a creditos_liquidar
--   costo         -> lo que se reservo
--   saldo_final   -> lo que le queda (cabecera X-Creditos-Saldo)
--   duplicado     -> true si esta idem_key ya se habia cobrado
-- --------------------------------------------------------------------------
create or replace function public.creditos_reservar(
  p_user_id  uuid,
  p_costo    integer,
  p_accion   text,
  p_endpoint text  default null,
  p_objetivo text  default null,
  p_idem_key uuid  default null,
  p_req_id   text  default null,
  p_grupo    uuid  default null,
  p_meta     jsonb default '{}'::jsonb
)
returns table (
  ok            boolean,
  motivo        text,
  movimiento_id bigint,
  costo         integer,
  saldo_final   integer,
  duplicado     boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_saldo integer;
  v_id    bigint;
  v_mov   public.creditos_movimientos%rowtype;
begin
  -- ---- validacion de entrada --------------------------------------------
  if p_user_id is null then
    raise exception 'creditos_reservar: p_user_id es obligatorio' using errcode = '22023';
  end if;

  if p_costo is null or p_costo < 0 then
    raise exception 'creditos_reservar: costo invalido (%)', p_costo using errcode = '22023';
  end if;

  if p_accion is null or btrim(p_accion) = '' then
    raise exception 'creditos_reservar: p_accion es obligatorio' using errcode = '22023';
  end if;

  -- ---- (0) idempotencia: camino rapido ----------------------------------
  -- Si esta clave ya se cobro se devuelve EL MISMO movimiento, sin tocar el
  -- saldo. El backend puede reintentar sin miedo.
  if p_idem_key is not null then
    select m.* into v_mov
      from public.creditos_movimientos m
     where m.user_id  = p_user_id
       and m.idem_key = p_idem_key;

    if found then
      select s.saldo into v_saldo
        from public.creditos_saldo s where s.user_id = p_user_id;

      return query select true, 'duplicado'::text, v_mov.id,
                          (-v_mov.delta)::integer, coalesce(v_saldo, 0), true;
      return;
    end if;
  end if;

  -- ---- (1) llamada gratis ------------------------------------------------
  -- Coste 0 no toca el saldo, pero SI deja asiento: el conteo de busquedas
  -- tambien cuenta lo que no se cobra.
  if p_costo = 0 then
    if not public.creditos_asegurar_cuenta(p_user_id) then
      return query select false, 'usuario_desconocido'::text, null::bigint, 0, 0, false;
      return;
    end if;

    select s.saldo into v_saldo
      from public.creditos_saldo s where s.user_id = p_user_id;

    begin
      insert into public.creditos_movimientos (
        user_id, delta, saldo_posterior, tipo, estado, accion, endpoint,
        objetivo, costo_final, idem_key, req_id, grupo, meta, liquidado_en
      ) values (
        p_user_id, 0, coalesce(v_saldo, 0), 'consumo', 'liquidado', p_accion,
        p_endpoint, p_objetivo, 0, p_idem_key, p_req_id, p_grupo,
        coalesce(p_meta, '{}'::jsonb), now()
      )
      returning id into v_id;
    exception when unique_violation then
      select m.id into v_id
        from public.creditos_movimientos m
       where m.user_id = p_user_id and m.idem_key = p_idem_key;

      return query select true, 'duplicado'::text, v_id, 0, coalesce(v_saldo, 0), true;
      return;
    end;

    return query select true, 'gratis'::text, v_id, 0, coalesce(v_saldo, 0), false;
    return;
  end if;

  -- ---- (2) COBRO ATOMICO -------------------------------------------------
  -- El UPDATE y el INSERT van dentro de un bloque con EXCEPTION, es decir en
  -- una SUBTRANSACCION. Si el INSERT choca con la idem_key porque una peticion
  -- gemela gano la carrera, el UPDATE del saldo tambien se deshace. Sin el
  -- bloque se cobraria dos veces.
  begin
    -- ESTA es la sentencia que hace todo el trabajo.
    --
    -- Bajo READ COMMITTED, cuando el UPDATE llega a una fila que otra
    -- transaccion ya modifico, Postgres NO sigue con su snapshot viejo ni se
    -- salta la fila: bloquea en el tuple lock y, al liberarse, recorre la
    -- cadena de versiones y REEVALUA el WHERE contra la version nueva
    -- (EvalPlanQual). Si el saldo ya no alcanza, la fila sale del resultado y
    -- FOUND es falso. Con 50 debitos simultaneos de 1 sobre un saldo de 3,
    -- pasan exactamente 3. No hay lost update ni ventana con valor negativo.
    update public.creditos_saldo s
       set saldo          = s.saldo - p_costo,
           total_gastado  = s.total_gastado + p_costo,
           actualizado_en = now()
     where s.user_id = p_user_id
       and s.saldo  >= p_costo
    returning s.saldo into v_saldo;

    if found then
      insert into public.creditos_movimientos (
        user_id, delta, saldo_posterior, tipo, estado, accion, endpoint,
        objetivo, idem_key, req_id, grupo, meta
      ) values (
        p_user_id, -p_costo, v_saldo, 'consumo', 'reservado', p_accion,
        p_endpoint, p_objetivo, p_idem_key, p_req_id, p_grupo,
        coalesce(p_meta, '{}'::jsonb)
      )
      returning id into v_id;

      return query select true, 'reservado'::text, v_id, p_costo, v_saldo, false;
      return;
    end if;

  exception when unique_violation then
    -- Carrera de idem_key. La subtransaccion revirtio el UPDATE; se devuelve
    -- el movimiento de la peticion que gano.
    select m.* into v_mov
      from public.creditos_movimientos m
     where m.user_id = p_user_id and m.idem_key = p_idem_key;

    select s.saldo into v_saldo
      from public.creditos_saldo s where s.user_id = p_user_id;

    return query select true, 'duplicado'::text, v_mov.id,
                        (-v_mov.delta)::integer, coalesce(v_saldo, 0), true;
    return;
  end;

  -- ---- (3) no alcanzo ----------------------------------------------------
  -- Se deja asiento del rechazo: saber quien topa el muro de pago y cuantas
  -- veces es exactamente la senal de a quien ofrecerle una recarga.
  -- OJO: la fila de rechazo NO consume la idem_key, para que el reintento
  -- despues de recargar si cobre.
  if not public.creditos_asegurar_cuenta(p_user_id) then
    return query select false, 'usuario_desconocido'::text, null::bigint, p_costo, 0, false;
    return;
  end if;

  select s.saldo into v_saldo
    from public.creditos_saldo s where s.user_id = p_user_id;

  insert into public.creditos_movimientos (
    user_id, delta, saldo_posterior, tipo, estado, accion, endpoint,
    objetivo, req_id, grupo, meta, liquidado_en
  ) values (
    p_user_id, 0, coalesce(v_saldo, 0), 'rechazo', 'rechazado', p_accion,
    p_endpoint, p_objetivo, p_req_id, p_grupo,
    coalesce(p_meta, '{}'::jsonb) || jsonb_build_object('costo_pedido', p_costo),
    now()
  )
  returning id into v_id;

  return query select false, 'saldo_insuficiente'::text, v_id, p_costo,
                      coalesce(v_saldo, 0), false;
end;
$$;

comment on function public.creditos_reservar(uuid,integer,text,text,text,uuid,text,uuid,jsonb) is
  'Reserva creditos de forma atomica. ok=false + motivo=saldo_insuficiente -> HTTP 402.';


-- --------------------------------------------------------------------------
-- LIQUIDACION. Cierra una reserva con el coste REAL:
--   p_costo_real = 0            -> reembolso total (la peticion fallo)
--   0 < p_costo_real < reserva  -> reembolso parcial (el RUC salio de cache)
--   p_costo_real = reserva      -> se confirma, no se mueve el saldo
--
-- Nunca puede cobrar MAS de lo reservado: si la clave del backend se filtrara
-- no debe poder convertir una reserva de 1 en un cargo de 10000. Para cobrar
-- mas hace falta una reserva nueva, que si pasa por el CHECK de saldo.
-- --------------------------------------------------------------------------
create or replace function public.creditos_liquidar(
  p_movimiento_id bigint,
  p_costo_real    integer,
  p_origen        text  default null,
  p_meta          jsonb default null
)
returns table (
  ok          boolean,
  motivo      text,
  reservado   integer,
  cobrado     integer,
  reembolsado integer,
  saldo_final integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user      uuid;
  v_reservado integer;
  v_estado    text;
  v_diff      integer;
  v_saldo     integer;
begin
  if p_costo_real is null or p_costo_real < 0 then
    raise exception 'creditos_liquidar: costo real invalido (%)', p_costo_real
      using errcode = '22023';
  end if;

  -- ---- (1) clasificacion (solo para devolver un motivo util) -------------
  select m.user_id, (-m.delta)::integer, m.estado
    into v_user, v_reservado, v_estado
    from public.creditos_movimientos m
   where m.id = p_movimiento_id;

  if not found then
    return query select false, 'no_existe'::text, 0, 0, 0, 0;
    return;
  end if;

  select s.saldo into v_saldo
    from public.creditos_saldo s where s.user_id = v_user;

  if v_estado <> 'reservado' then
    return query select false, 'ya_liquidado'::text, v_reservado, 0, 0, coalesce(v_saldo, 0);
    return;
  end if;

  if p_costo_real > v_reservado then
    return query select false, 'costo_mayor_que_reserva'::text, v_reservado, 0, 0,
                        coalesce(v_saldo, 0);
    return;
  end if;

  -- ---- (2) CERROJO ANTI-DOBLE-REEMBOLSO ----------------------------------
  -- Este UPDATE condicional es la autoridad, no el SELECT de arriba. Solo UNA
  -- llamada puede sacar el movimiento del estado 'reservado'. Dos
  -- liquidaciones simultaneas: la segunda se bloquea en el row lock y al
  -- despertar Postgres reevalua `m.estado = 'reservado'` contra la version ya
  -- comprometida por la primera (EvalPlanQual). Falla el predicado -> 0 filas
  -- -> 'ya_liquidado'. Nunca se devuelven creditos dos veces.
  update public.creditos_movimientos m
     set estado       = case when p_costo_real = 0 then 'revertido' else 'liquidado' end,
         costo_final  = p_costo_real,
         origen       = coalesce(p_origen, m.origen),
         liquidado_en = now(),
         meta         = m.meta || coalesce(p_meta, '{}'::jsonb)
   where m.id     = p_movimiento_id
     and m.estado = 'reservado';

  if not found then
    return query select false, 'ya_liquidado'::text, v_reservado, 0, 0, coalesce(v_saldo, 0);
    return;
  end if;

  v_diff := v_reservado - p_costo_real;

  -- ---- (3) devolucion ----------------------------------------------------
  if v_diff > 0 then
    update public.creditos_saldo s
       set saldo          = s.saldo + v_diff,
           total_gastado  = greatest(0, s.total_gastado - v_diff),
           actualizado_en = now()
     where s.user_id = v_user
    returning s.saldo into v_saldo;

    -- El libro es APPEND-ONLY para los importes: el delta de la reserva NO se
    -- toca. La correccion es una fila nueva que apunta a la original, asi
    -- sum(delta) sigue siendo exactamente el saldo. El indice unico parcial
    -- creditos_mov_ref_uidx hace fisicamente imposible que existan dos
    -- reembolsos para la misma reserva.
    insert into public.creditos_movimientos (
      user_id, delta, saldo_posterior, tipo, estado, accion, endpoint,
      objetivo, origen, ref_movimiento_id, req_id, grupo, meta, liquidado_en
    )
    select v_user, v_diff, v_saldo, 'reembolso', 'liquidado', m.accion,
           m.endpoint, m.objetivo, coalesce(p_origen, m.origen), m.id,
           m.req_id, m.grupo,
           jsonb_build_object('reservado', v_reservado, 'costo_real', p_costo_real)
             || coalesce(p_meta, '{}'::jsonb),
           now()
      from public.creditos_movimientos m
     where m.id = p_movimiento_id;
  end if;

  return query select true,
    case when p_costo_real = 0 then 'reembolso_total'
         when v_diff > 0      then 'reembolso_parcial'
         else                      'confirmado' end,
    v_reservado, p_costo_real, v_diff, coalesce(v_saldo, 0);
end;
$$;

comment on function public.creditos_liquidar(bigint,integer,text,jsonb) is
  'Cierra una reserva con el coste real. 0 = reembolso total. No puede cobrar mas de lo reservado.';


-- --------------------------------------------------------------------------
-- Recarga manual. p_monto negativo = quita creditos (ajuste); el WHERE impide
-- dejar el saldo negativo.
--
-- OJO: esta funcion NO se le concede a service_role. Si la clave secreta del
-- backend se filtra, el atacante puede GASTAR creditos ajenos (y queda
-- registrado en el libro) pero NO puede ACUNARLOS. Ese es el punto.
-- --------------------------------------------------------------------------
create or replace function public.creditos_otorgar(
  p_user_id uuid,
  p_monto   integer,
  p_tipo    text  default 'recarga',
  p_nota    text  default null,
  p_meta    jsonb default '{}'::jsonb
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
  v_saldo integer;
  v_id    bigint;
begin
  if p_monto is null or p_monto = 0 then
    raise exception 'creditos_otorgar: monto invalido (%)', p_monto using errcode = '22023';
  end if;

  if p_tipo not in ('recarga','bono_inicial','ajuste') then
    raise exception 'creditos_otorgar: tipo invalido (%)', p_tipo using errcode = '22023';
  end if;

  if not public.creditos_asegurar_cuenta(p_user_id) then
    return query select false, 'usuario_desconocido'::text, null::bigint, 0;
    return;
  end if;

  update public.creditos_saldo s
     set saldo          = s.saldo + p_monto,
         total_recibido = s.total_recibido + greatest(p_monto, 0),
         actualizado_en = now()
   where s.user_id = p_user_id
     and s.saldo + p_monto >= 0
  returning s.saldo into v_saldo;

  if not found then
    select s.saldo into v_saldo from public.creditos_saldo s where s.user_id = p_user_id;
    return query select false, 'saldo_insuficiente'::text, null::bigint, coalesce(v_saldo, 0);
    return;
  end if;

  insert into public.creditos_movimientos (
    user_id, delta, saldo_posterior, tipo, estado, accion, meta, liquidado_en
  ) values (
    p_user_id, p_monto, v_saldo,
    case when p_monto > 0 then p_tipo else 'ajuste' end,
    'liquidado', 'admin',
    coalesce(p_meta, '{}'::jsonb)
      || jsonb_build_object(
           'nota', p_nota,
           -- current_user dentro de un SECURITY DEFINER es el DUENO, no quien
           -- llama. session_user es el rol de login real.
           'session_user', session_user,
           'jwt_role', current_setting('request.jwt.claim.role', true)
         ),
    now()
  )
  returning id into v_id;

  return query select true, 'ok'::text, v_id, v_saldo;
end;
$$;


-- Version por email, que es como el dueno piensa en sus usuarios.
create or replace function public.creditos_otorgar_email(
  p_email text,
  p_monto integer,
  p_nota  text default null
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
declare v_user uuid;
begin
  select u.id into v_user
    from auth.users u
   where lower(u.email) = lower(btrim(p_email))
     and u.deleted_at is null
   order by u.created_at
   limit 1;

  if v_user is null then
    return query select false, 'email_no_encontrado'::text, null::bigint, 0;
    return;
  end if;

  return query select * from public.creditos_otorgar(v_user, p_monto, 'recarga', p_nota);
end;
$$;


-- --------------------------------------------------------------------------
-- Barrido de reservas huerfanas: el backend se murio entre reservar y
-- liquidar, y esos creditos quedarian retenidos para siempre.
-- --------------------------------------------------------------------------
create or replace function public.creditos_barrer_reservas(
  p_edad interval default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_edad interval;
  v_n    integer := 0;
  r      record;
begin
  v_edad := coalesce(
    p_edad,
    make_interval(mins => coalesce(
      (public.creditos_conf('reserva_max_edad_min', '15'::jsonb))::text::int, 15))
  );

  for r in
    select m.id
      from public.creditos_movimientos m
     where m.estado    = 'reservado'
       and m.creado_en < now() - v_edad
     order by m.id
     -- skip locked: si otra ejecucion del barrido ya tiene la fila, se salta.
     for update skip locked
  loop
    perform public.creditos_liquidar(
      r.id, 0, 'barrido',
      jsonb_build_object('barrido', true, 'edad', v_edad::text)
    );
    v_n := v_n + 1;
  end loop;

  return v_n;
end;
$$;


-- --------------------------------------------------------------------------
-- Auditoria de integridad. Vacio = el saldo materializado y el libro cuadran.
-- --------------------------------------------------------------------------
create or replace function public.creditos_reconciliar()
returns table (
  user_id    uuid,
  saldo      integer,
  suma_libro bigint,
  diferencia bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id,
         s.saldo,
         coalesce(l.suma, 0),
         s.saldo::bigint - coalesce(l.suma, 0)
    from public.creditos_saldo s
    left join (
      select m.user_id as uid, sum(m.delta)::bigint as suma
        from public.creditos_movimientos m
       group by m.user_id
    ) l on l.uid = s.user_id
   where s.saldo::bigint <> coalesce(l.suma, 0);
$$;

comment on function public.creditos_reconciliar() is
  'Vacio = todo cuadra. Cualquier fila es una deriva a investigar.';


-- --------------------------------------------------------------------------
-- Alta de usuario -> saldo inicial.
--
-- CRITICO: este trigger corre DENTRO de la transaccion con la que GoTrue
-- inserta en auth.users. Si lanza una excepcion, el INSERT en auth.users se
-- DESHACE y el usuario ve "Database error saving new user" (500). Un fallo
-- del sistema de creditos NO puede impedir que alguien se registre, asi que
-- se traga cualquier error y deja un WARNING en los logs de Postgres. A quien
-- se le escape lo recoge creditos_asegurar_cuenta en su primera llamada.
--
-- SECURITY DEFINER es obligatorio: el trigger corre como supabase_auth_admin,
-- que no tiene permisos sobre public.creditos_saldo (se los quitamos a todos
-- a proposito mas abajo). La alternativa -- conceder INSERT a
-- supabase_auth_admin -- abriria un boquete justo en el muro que levantamos.
-- --------------------------------------------------------------------------
create or replace function public.creditos_on_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bono integer;
begin
  -- Los usuarios anonimos serian una fabrica de creditos gratis: uno nuevo
  -- por cada recarga de pagina.
  if coalesce(new.is_anonymous, false) then
    return new;
  end if;

  v_bono := coalesce((public.creditos_conf('bono_inicial', '0'::jsonb))::text::int, 0);

  insert into public.creditos_saldo (user_id, saldo, total_recibido)
  values (new.id, v_bono, greatest(v_bono, 0))
  on conflict (user_id) do nothing;

  if v_bono > 0 then
    insert into public.creditos_movimientos (
      user_id, delta, saldo_posterior, tipo, estado, accion, meta, liquidado_en
    ) values (
      new.id, v_bono, v_bono, 'bono_inicial', 'liquidado', 'alta',
      jsonb_build_object('email', new.email,
                         'proveedor', new.raw_app_meta_data->>'provider'),
      now()
    );
  end if;

  return new;
exception when others then
  raise warning 'creditos: fallo el bono inicial de % (%): %',
    new.id, coalesce(new.email, '-'), sqlerrm;
  return new;   -- el alta sigue adelante, pase lo que pase
end;
$$;

-- AFTER, no BEFORE: la FK de creditos_saldo apunta a auth.users(id) y esa
-- fila tiene que existir ya.
-- drop + create para que el fichero se pueda re-ejecutar entero.
drop trigger if exists on_auth_user_created_creditos on auth.users;
create trigger on_auth_user_created_creditos
  after insert on auth.users
  for each row execute function public.creditos_on_auth_user_created();


-- --------------------------------------------------------------------------
-- Backfill de los usuarios que ya existen. Idempotente.
-- --------------------------------------------------------------------------
do $$
declare
  v_bono integer := coalesce((public.creditos_conf('bono_inicial','0'::jsonb))::text::int, 0);
begin
  -- (a) cuenta para todo el que no la tenga
  insert into public.creditos_saldo (user_id, saldo, total_recibido)
  select u.id, v_bono, greatest(v_bono, 0)
    from auth.users u
   where u.deleted_at is null
     and coalesce(u.is_anonymous, false) = false
  on conflict (user_id) do nothing;

  -- (b) asiento del bono, solo para quien no tiene NINGUN movimiento todavia.
  --     Sin esto, creditos_reconciliar() reportaria a todos como derivados
  --     (saldo=100, sum(delta)=0).
  insert into public.creditos_movimientos (
    user_id, delta, saldo_posterior, tipo, estado, accion, meta, liquidado_en
  )
  select s.user_id, s.saldo, s.saldo, 'bono_inicial', 'liquidado', 'backfill',
         jsonb_build_object('motivo', 'alta anterior al sistema de creditos'),
         now()
    from public.creditos_saldo s
   where s.saldo > 0
     and not exists (
       select 1 from public.creditos_movimientos m where m.user_id = s.user_id
     );
end $$;


-- ==========================================================================
-- SEGURIDAD
--
-- Dos capas distintas, y es importante no confundirlas:
--   * RLS  -> contiene al NAVEGADOR (rol `authenticated`, publishable key).
--   * GRANT-> contiene al BACKEND  (rol `service_role`, secret key), que
--             tiene BYPASSRLS y por tanto NO ve ninguna politica.
-- RLS no es, ni puede ser, una defensa contra la clave de servicio.
-- ==========================================================================

alter table public.creditos_saldo       enable row level security;
alter table public.creditos_movimientos enable row level security;
alter table public.creditos_config      enable row level security;

-- NO se usa FORCE ROW LEVEL SECURITY: aplicaria las politicas tambien al
-- DUENO de la tabla, y nuestras funciones SECURITY DEFINER corren como el
-- dueno. Con FORCE y sin politica para postgres, el sistema entero de
-- creditos dejaria de funcionar. Trampa sutil, queda documentada aqui.

-- ---- lectura del propio saldo ------------------------------------------
drop policy if exists "creditos_saldo_select_own" on public.creditos_saldo;
create policy "creditos_saldo_select_own" on public.creditos_saldo
  for select to authenticated
  -- (select auth.uid()) envuelto en subselect: se evalua UNA vez como
  -- InitPlan en vez de una vez por fila.
  using ((select auth.uid()) = user_id);

drop policy if exists "creditos_movimientos_select_own" on public.creditos_movimientos;
create policy "creditos_movimientos_select_own" on public.creditos_movimientos
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- El frontend solo necesita ver la tarifa, no el bono ni la config interna.
drop policy if exists "creditos_config_precios_publico" on public.creditos_config;
create policy "creditos_config_precios_publico" on public.creditos_config
  for select to authenticated
  using (clave = 'precios');

-- NO HAY politicas de INSERT, UPDATE ni DELETE en ninguna de las tres tablas.
-- Con RLS activo, la AUSENCIA de politica para un comando ya ES una
-- denegacion para todo rol sin BYPASSRLS. No hace falta escribir un "deny".
--
-- Contraste deliberado con favoritos (20260827000000), que SI deja escribir
-- al cliente. Alli esta bien: un favorito es dato de conveniencia del
-- usuario. Aqui seria catastrofico, porque NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
-- va inlineada en el bundle de JS que descarga cada visitante. Con una
-- politica de UPDATE al estilo favoritos, cualquiera abre devtools y corre
--     supabase.from('creditos_saldo').update({saldo: 999999}).eq('user_id', miId)
-- y RLS lo AUTORIZARIA: la fila es suya, auth.uid() = user_id es cierto.
-- Regla: dato de conveniencia -> escribible por el cliente bajo RLS;
--        cualquier cosa con valor economico -> solo lectura para el cliente.


-- ---- GRANTs: lo unico que contiene a service_role ----------------------
-- Supabase trae ALTER DEFAULT PRIVILEGES que concede ALL sobre cada tabla
-- nueva de public a anon, authenticated y service_role. Estos revoke NO son
-- opcionales: sin ellos las tablas nacen con permisos de escritura dados.
-- Se revoca de `public` (no solo de anon/authenticated) para cubrir tambien
-- `authenticator` y cualquier rol que Supabase anada mas adelante.
revoke all on public.creditos_saldo       from public, anon, authenticated, service_role;
revoke all on public.creditos_movimientos from public, anon, authenticated, service_role;
revoke all on public.creditos_config      from public, anon, authenticated, service_role;

-- El navegador ve su saldo (RLS lo recorta a su fila) y la tarifa.
grant select on public.creditos_saldo  to authenticated;
grant select on public.creditos_config to authenticated;

-- El backend SOLO LEE. Escribe unicamente a traves de las funciones.
grant select on public.creditos_saldo       to service_role;
grant select on public.creditos_movimientos to service_role;
grant select on public.creditos_config      to service_role;


-- ---- EXECUTE sobre las funciones ---------------------------------------
-- CRITICO. Postgres concede EXECUTE a PUBLIC en toda funcion nueva por
-- defecto, y anon/authenticated heredan de PUBLIC. Sin estos revoke,
-- cualquier visitante con la publishable key podria hacer
--     supabase.rpc('creditos_reservar', { p_user_id: '<el de otro>', ... })
-- y como la funcion es SECURITY DEFINER, FUNCIONARIA: vaciaria el saldo de
-- quien quisiera. RLS no protege de esto -- filtra filas, no llamadas a
-- funciones.
--
-- Segundo motivo: p_user_id es un PARAMETRO en vez de auth.uid(), asi que
-- estas funciones nunca deben ser alcanzables por un rol de usuario final.
-- El backend es quien ya verifico el JWT contra el JWKS y pasa el `sub`.

revoke all on function public.creditos_reservar(uuid,integer,text,text,text,uuid,text,uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.creditos_reservar(uuid,integer,text,text,text,uuid,text,uuid,jsonb)
  to service_role;

revoke all on function public.creditos_liquidar(bigint,integer,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.creditos_liquidar(bigint,integer,text,jsonb)
  to service_role;

revoke all on function public.creditos_saldo_de(uuid) from public, anon, authenticated;
grant execute on function public.creditos_saldo_de(uuid) to service_role;

revoke all on function public.creditos_conf(text, jsonb) from public, anon, authenticated;
grant execute on function public.creditos_conf(text, jsonb) to service_role;

revoke all on function public.creditos_ping() from public, anon, authenticated;
grant execute on function public.creditos_ping() to service_role;

-- Auxiliar interna: nadie de fuera la llama.
revoke all on function public.creditos_asegurar_cuenta(uuid)
  from public, anon, authenticated, service_role;

-- ACUNAR CREDITOS: solo el dueno de la base (editor SQL / postgres).
-- Ni el backend ni el navegador. Si la secret key se filtra, el atacante
-- puede gastar (y queda registrado) pero no puede crear saldo de la nada.
revoke all on function public.creditos_otorgar(uuid,integer,text,text,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.creditos_otorgar_email(text,integer,text)
  from public, anon, authenticated, service_role;
revoke all on function public.creditos_barrer_reservas(interval)
  from public, anon, authenticated, service_role;
revoke all on function public.creditos_reconciliar()
  from public, anon, authenticated, service_role;


-- --------------------------------------------------------------------------
-- Vista curada para el frontend: el navegador no debe ver meta, idem_key ni
-- req_id (acumulan detalle interno: IPs, codigos de error, datos de terceros).
--
-- Vista SECURITY DEFINER (el modo por defecto) con el filtro explicito: el
-- llamante NO necesita permisos sobre la tabla base. Con security_invoker
-- haria falta darle SELECT sobre creditos_movimientos, y entonces podria
-- consultarla directa y leer meta igualmente.
-- security_barrier evita que un WHERE inyectado por PostgREST con una funcion
-- barata se evalue antes que el filtro de usuario.
-- --------------------------------------------------------------------------
create or replace view public.creditos_mis_movimientos
  with (security_barrier = true) as
select m.id,
       m.creado_en,
       m.tipo,
       m.estado,
       m.accion,
       m.endpoint,
       m.objetivo,
       m.origen,
       m.delta,
       m.saldo_posterior,
       m.costo_final
  from public.creditos_movimientos m
 where m.user_id = (select auth.uid());

revoke all on public.creditos_mis_movimientos from public, anon, authenticated, service_role;
grant select on public.creditos_mis_movimientos to authenticated;


-- --------------------------------------------------------------------------
-- Realtime: para que el saldo del sidebar baje solo mientras se consume, sin
-- polling. postgres_changes respeta RLS, asi que cada suscriptor solo recibe
-- su propia fila.
-- --------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename  = 'creditos_saldo'
  ) then
    alter publication supabase_realtime add table public.creditos_saldo;
  end if;
exception when undefined_object then
  raise notice 'no existe la publicacion supabase_realtime; se omite realtime';
end $$;


-- --------------------------------------------------------------------------
-- PostgREST cachea el esquema. Sin esto, las RPC nuevas devuelven
-- 404 "Could not find the function public.creditos_reservar" hasta el
-- siguiente reinicio del servicio.
-- --------------------------------------------------------------------------
notify pgrst, 'reload schema';
