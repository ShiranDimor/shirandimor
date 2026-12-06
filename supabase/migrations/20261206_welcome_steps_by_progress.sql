-- שירן 6.12: ההתראות למנויים חדשים הולכות לפי מה שעשו בפועל (מי שהפעילו התראות מקבלים תזכורת מהאתר, לא ווטסאפ).
-- 3 צעדים חדשים ברצף הקליטה (מדלגים עליהם בשקט אם הצעד כבר נעשה - ר' skipIf ב-lib/sequences.ts),
-- והצעדים הקיימים מקבלים מספור חדש. מי שכבר באמצע הרצף ממשיך מאותו מקום בדיוק (מיפוי last_step_sent).
begin;
update public.sequence_progress set last_step_sent = case last_step_sent when 2 then 3 when 3 then 5 when 4 then 6 when 5 then 8 else last_step_sent end
  where sequence_key = 'welcome-subscriber' and last_step_sent >= 2;
update public.automation_rules set step_index = case key when 'welcome-subscriber-2' then 3 when 'welcome-subscriber-3' then 5 when 'welcome-subscriber-4' then 6 when 'welcome-subscriber-5' then 8 else step_index end
  where sequence_key = 'welcome-subscriber';
update public.automation_rules set day_offset = 23, schedule_label = 'יום 23 מההצטרפות (רק למי שעוד לא הגיע ללייב)', name = 'קליטה למנוי - יום 23: לייבים (רק למי שעוד לא הגיע)' where key = 'welcome-subscriber-5';
insert into public.automation_rules (key, name, enabled, day_offset, step_index, auto_publish, sequence_key, schedule_label, is_sequence_step) values
  ('welcome-subscriber-lesson1', 'קליטה למנוי - יום 2: השיעור הראשון (רק למי שעוד לא צפה)', true, 2, 2, false, 'welcome-subscriber', 'יום 2 מההצטרפות (רק למי שעוד לא צפה בשיעור)', true),
  ('welcome-subscriber-live1', 'קליטה למנוי - יום 5: הלייב הקרוב (רק למי שעוד לא הגיע)', true, 5, 4, false, 'welcome-subscriber', 'יום 5 מההצטרפות (רק למי שעוד לא נרשם או הגיע ללייב)', true),
  ('welcome-subscriber-lesson2', 'קליטה למנוי - יום 16: השיעורים מחכים (רק למי שעוד לא צפה)', true, 16, 7, false, 'welcome-subscriber', 'יום 16 מההצטרפות (רק למי שעוד לא צפה בשיעור)', true)
on conflict (key) do nothing;
commit;
