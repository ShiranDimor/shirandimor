-- חדר הבקרה של שירן - תשתית נתונים ראשונית למערכת ניהול העסק (מבנה העסק, משימות, פרויקטים,
-- יעדים, החלטות, רעיונות, יומן פעילות). כל הטבלאות ריקות מראש מלבד business_areas שמקבלת את
-- 5 התחומים האמיתיים של העסק (שירן אישרה את החלוקה הזו ב-2.12) - שום נתון מומצא אחר, לפי
-- העיקרון המפורש שלה נגד נתוני דמה.

-- מבנה העסק (היה "מחלקות" באפיון - הותאם לעסק סולו-אמיתי: תחומי אחריות, לא עובדים בדויים)
create table if not exists business_areas (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  owner_name text not null default 'שירן דימור',
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  business_area_id uuid references business_areas(id) on delete set null,
  owner_name text not null default 'שירן דימור',
  status text not null default 'planned' check (status in ('planned', 'in_progress', 'blocked', 'at_risk', 'completed', 'cancelled')),
  progress_pct integer not null default 0 check (progress_pct between 0 and 100),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  business_area_id uuid references business_areas(id) on delete set null,
  project_id uuid references projects(id) on delete set null,
  owner_name text,
  status text not null default 'new' check (status in ('new', 'planned', 'in_progress', 'waiting', 'blocked', 'review', 'done', 'cancelled')),
  priority text not null default 'medium' check (priority in ('critical', 'high', 'medium', 'low')),
  due_at timestamptz,
  needs_ceo_approval boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  business_area_id uuid references business_areas(id) on delete set null,
  target_value numeric,
  current_value numeric,
  unit text,
  period text not null default 'quarterly' check (period in ('monthly', 'quarterly', 'yearly')),
  start_at timestamptz,
  end_at timestamptz,
  data_source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists decisions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  business_area_id uuid references business_areas(id) on delete set null,
  project_id uuid references projects(id) on delete set null,
  requested_by text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists ideas (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  domain text,
  potential text,
  estimated_cost text,
  complexity text check (complexity in ('low', 'medium', 'high')),
  priority text not null default 'medium' check (priority in ('critical', 'high', 'medium', 'low')),
  owner_name text,
  status text not null default 'new' check (status in ('new', 'evaluating', 'approved', 'in_progress', 'done', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- יומן פעילות של המערכת החדשה - מי עשה מה ומתי, כולל הבחנה בין משתמש/ת לסוכן/אוטומציה
create table if not exists ceo_activity_log (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('user', 'agent', 'automation', 'system')),
  actor_name text not null,
  action text not null,
  entity_type text,
  entity_id uuid,
  details jsonb,
  created_at timestamptz not null default now()
);

alter table business_areas enable row level security;
alter table projects enable row level security;
alter table tasks enable row level security;
alter table goals enable row level security;
alter table decisions enable row level security;
alter table ideas enable row level security;
alter table ceo_activity_log enable row level security;

create policy admin_manage_business_areas on business_areas for all using (is_admin());
create policy admin_manage_projects on projects for all using (is_admin());
create policy admin_manage_tasks on tasks for all using (is_admin());
create policy admin_manage_goals on goals for all using (is_admin());
create policy admin_manage_decisions on decisions for all using (is_admin());
create policy admin_manage_ideas on ideas for all using (is_admin());
create policy admin_manage_ceo_activity_log on ceo_activity_log for all using (is_admin());

-- 5 תחומי העסק האמיתיים שאושרו - לא עובדים/מחלקות בדויים, רק תחומי אחריות אמיתיים בעסק סולו
insert into business_areas (name, description, owner_name) values
  ('מנויים ושימור לקוחות', 'ניהול מנויים פעילים, חידושים, שימור וטיפול בביטולים', 'שירן דימור'),
  ('שיווק ותוכן', 'רשתות חברתיות, קמפיינים, לידים ותוכן שיווקי', 'שירן דימור'),
  ('תיק המסחר והתכנים', 'ניהול התיק הפומבי, עסקאות, שיעורים ותוכן מסחר', 'שירן דימור'),
  ('ליווי אישי ומסלולים', 'תלמידי ליווי אישי, מסלולים בתשלום והתקדמותם', 'שירן דימור'),
  ('תפעול וטכנולוגיה', 'האתר, האוטומציות, האינטגרציות והתשתית הטכנית', 'שירן דימור')
on conflict do nothing;
