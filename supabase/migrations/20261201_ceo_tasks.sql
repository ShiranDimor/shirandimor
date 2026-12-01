-- המשימות של שירן בלוח הבקרה (1.12.2026) - רשימה שמסמנים בה וי. מוצגות רק משימות פתוחות.
create table if not exists public.ceo_tasks (
  id bigint generated always as identity primary key,
  title text not null,
  note text,
  dept text,                -- שיווק | מכירות | מנויים | תוכן | ליווי | כללי
  due_date date,
  done_at timestamptz,
  source text default 'manual',   -- manual (שירן) / claude (סוכן)
  created_at timestamptz not null default now()
);
create index if not exists ceo_tasks_open_idx on public.ceo_tasks (done_at, due_date, created_at);
alter table public.ceo_tasks enable row level security;

-- דחוף (כוכב) ומחיקה רכה (אפשר לשחזר)
alter table public.ceo_tasks add column if not exists urgent boolean not null default false;
alter table public.ceo_tasks add column if not exists deleted_at timestamptz;
