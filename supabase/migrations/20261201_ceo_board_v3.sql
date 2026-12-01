-- לוח בקרה גרסה 3 (1.12.2026): יעדים מאושרים ומותאמי-קצב, יומן החלטות, דיווחי סוכנים
alter table public.business_goals add column if not exists confirmed_at timestamptz;
alter table public.business_goals add column if not exists paced boolean not null default false;
update public.business_goals set paced = true where key = 'trials_month';
update public.business_goals set label = 'עזיבה ב-30 יום' where key = 'churn';

-- יומן החלטות: מקום אחד לכל מה שהוחלט (במקום שיחות לא מסונכרנות)
create table if not exists public.decisions (
  id bigint generated always as identity primary key,
  decided_on date not null default (now() at time zone 'Asia/Jerusalem')::date,
  title text not null,
  detail text,
  area text default 'כללי',
  status text not null default 'active',  -- active (בתוקף) | doing (בביצוע) | dropped (בוטלה)
  source text default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.decisions enable row level security;

-- דיווח של כל סוכן (משימה מתוזמנת) בסוף ריצה - כדי לראות בבורד שהצוות עובד
create table if not exists public.agent_runs (
  id bigint generated always as identity primary key,
  agent_key text not null,
  ran_at timestamptz not null default now(),
  status text not null default 'ok',   -- ok | warn | error
  summary text,
  needs_shiran boolean not null default false
);
create index if not exists agent_runs_key_idx on public.agent_runs (agent_key, ran_at desc);
alter table public.agent_runs enable row level security;

-- מה ביומן גוגל היום (סוכן הסקירה ממלא כל בוקר)
alter table public.daily_reviews add column if not exists calendar text;
-- הוסרה טבלה ישנה שלא בשימוש (טקסט שהודבק פעם לניתוח). שום חיבור לוואטסאפ.
drop table if exists public.whatsapp_analyses;
