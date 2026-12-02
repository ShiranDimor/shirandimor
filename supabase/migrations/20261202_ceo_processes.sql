-- חדר הבקרה של שירן - "תהליכים עסקיים" (section 9 בבריף המקורי): תבנית לתהליך חוזר
-- (למשל "סגירת חודש", "קליטת מנוי/ה חדש/ה") עם רשימת שלבים, בנפרד מ-projects/tasks
-- שהם לעבודה חד-פעמית. ריק מראש - אין נתון מומצא, יתמלא כשתשירן תיצור תהליך בפועל.

create table if not exists processes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  business_area_id uuid references business_areas(id) on delete set null,
  frequency text not null default 'as_needed' check (frequency in ('one_time', 'weekly', 'monthly', 'quarterly', 'as_needed')),
  owner_name text not null default 'שירן דימור',
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists process_steps (
  id uuid primary key default gen_random_uuid(),
  process_id uuid not null references processes(id) on delete cascade,
  title text not null,
  order_index integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists process_runs (
  id uuid primary key default gen_random_uuid(),
  process_id uuid not null references processes(id) on delete cascade,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  completed_step_ids uuid[] not null default '{}',
  notes text,
  created_at timestamptz not null default now()
);

alter table processes enable row level security;
alter table process_steps enable row level security;
alter table process_runs enable row level security;

create policy admin_manage_processes on processes for all using (is_admin());
create policy admin_manage_process_steps on process_steps for all using (is_admin());
create policy admin_manage_process_runs on process_runs for all using (is_admin());
