-- Favoritos: DNIs guardados por el usuario.
create table if not exists public.favoritos (
  user_id uuid not null references auth.users (id) on delete cascade,
  dni text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, dni)
);

create index if not exists favoritos_user_id_created_at_idx
  on public.favoritos (user_id, created_at desc);

alter table public.favoritos enable row level security;

create policy "favoritos_select_own" on public.favoritos
  for select using (auth.uid() = user_id);

create policy "favoritos_insert_own" on public.favoritos
  for insert with check (auth.uid() = user_id);

create policy "favoritos_delete_own" on public.favoritos
  for delete using (auth.uid() = user_id);

-- Vistos recientemente: DNIs consultados por el usuario en /panel/personas/[id].
create table if not exists public.vistos_recientemente (
  user_id uuid not null references auth.users (id) on delete cascade,
  dni text not null,
  viewed_at timestamptz not null default now(),
  primary key (user_id, dni)
);

create index if not exists vistos_recientemente_user_id_viewed_at_idx
  on public.vistos_recientemente (user_id, viewed_at desc);

alter table public.vistos_recientemente enable row level security;

create policy "vistos_recientemente_select_own" on public.vistos_recientemente
  for select using (auth.uid() = user_id);

create policy "vistos_recientemente_insert_own" on public.vistos_recientemente
  for insert with check (auth.uid() = user_id);

create policy "vistos_recientemente_update_own" on public.vistos_recientemente
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
