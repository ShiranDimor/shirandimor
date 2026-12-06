-- נוסחים ששירן ערכה בעמודי האדמין (6.12: עריכת הודעות הווטסאפ בתוכנית ההתראות). מפתח -> טקסט.
create table if not exists public.admin_kv (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.admin_kv enable row level security;
create policy admin_kv_admin on public.admin_kv for all using (public.is_admin()) with check (public.is_admin());
