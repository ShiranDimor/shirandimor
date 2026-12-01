-- היעדים של העסק בלוח הבקרה (1.12.2026). שירן עורכת את היעד מתוך הבורד.
create table if not exists public.business_goals (
  key text primary key,
  label text not null,
  target numeric not null,
  unit text not null default '',
  direction text not null default 'up', -- up = כמה שיותר, down = כמה שפחות
  sort int not null default 50,
  updated_at timestamptz not null default now()
);
alter table public.business_goals enable row level security;
insert into public.business_goals (key,label,target,unit,direction,sort) values
 ('mrr','הכנסה חודשית חוזרת',20000,'₪','up',10),
 ('paying','מנויים משלמים',50,'','up',20),
 ('trials_month','הצטרפויות ₪1 החודש',30,'','up',30),
 ('conversion','₪1 שממשיכים לשלם',60,'%','up',40),
 ('churn','עזיבה חודשית',6,'%','down',50),
 ('cost_per_sub','עלות מנוי מקמפיין',60,'₪','down',60),
 ('reach','מנויים שמקבלים התראות',90,'%','up',70),
 ('leads_week','לידים בשבוע',25,'','up',80)
on conflict (key) do nothing;
