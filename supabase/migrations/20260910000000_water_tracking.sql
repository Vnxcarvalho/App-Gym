-- =========================================================
-- Monitoramento de água
-- =========================================================
-- Meta diária (definida pelo usuário) no perfil + um registro por "gole"
-- adicionado; o total do dia é a soma dos registros de logged_at = hoje.

alter table public.profiles
  add column if not exists water_goal_ml integer not null default 2000
    check (water_goal_ml between 100 and 20000);

create table if not exists public.water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  logged_at date not null default current_date,
  amount_ml integer not null check (amount_ml > 0 and amount_ml <= 5000),
  created_at timestamptz not null default now()
);

create index if not exists water_logs_user_day_idx
  on public.water_logs (user_id, logged_at desc);

alter table public.water_logs enable row level security;

drop policy if exists "water_logs_all_own_or_admin" on public.water_logs;
create policy "water_logs_all_own_or_admin" on public.water_logs
  for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
