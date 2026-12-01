-- הפסקת מנוי + החזרה (1.12.2026): דף /leaving שומר סיבה ומעביר לשירן בקשה/הצעת ₪200/שיחה,
-- ורצף פוש 'winback-ex-member' (ימים 3, 21, 60) למי שהסנכרון מול מאנדיי הוריד לו גישה
insert into public.automation_rules (key, name, schedule_label, enabled, is_sequence_step, sequence_key, step_index, day_offset, auto_publish) values
 ('winback-ex-member-1','החזרה - יום 3: מה היה חסר?','יום 3 מהעזיבה',true,true,'winback-ex-member',1,3,false),
 ('winback-ex-member-2','החזרה - יום 21: מה קרה מאז','יום 21 מהעזיבה',true,true,'winback-ex-member',2,21,false),
 ('winback-ex-member-3','החזרה - יום 60: הדלת פתוחה','יום 60 מהעזיבה',true,true,'winback-ex-member',3,60,false)
on conflict (key) do nothing;
create table if not exists public.exit_feedback (
  id bigint generated always as identity primary key,
  user_id uuid, full_name text, phone text,
  reason text not null, detail text, choice text not null,
  was_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.exit_feedback enable row level security;
-- תזכורת חבר מביא חבר: pg_cron 'referral-reminders' = '15 17,18 * * 4' (הקוד שולח רק ב-20 שעון ישראל)

-- עדכון 1.12 (שירן): "כל מה שקשור לביטול רק דרכי - שום דבר באתר לאף אחד".
-- הוסרו דף /leaving וה-API שלו; הצעד הראשון ברצף ההחזרה (שקישר לדף) כובה; הטבלה נמחקה.
update public.automation_rules set enabled = false where key = 'winback-ex-member-1';
drop table if exists public.exit_feedback;
