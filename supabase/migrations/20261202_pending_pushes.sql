-- התראות לשירן (אדמין) שנוצרו בשעות השקטות - ממתינות כאן ויוצאות ב-08:00 (ר' lib/quietHours.ts)
create table if not exists public.pending_pushes (
  id bigserial primary key,
  user_id uuid not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.pending_pushes enable row level security;
