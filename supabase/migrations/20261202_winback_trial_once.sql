-- מנוי/ה לשעבר יכול/ה לחזור ב-₪1 פעם אחת נוספת בלבד (שירן 2.12.2026). הבדיקה לפי נייד.
alter table public.profiles add column if not exists winback_trial_used_at timestamptz;
