-- מניעת עיבוד חוזר של אותו מייל תשלום מ-Grow על ידי app/api/cron/check-grow-emails. עד עכשיו
-- היחידה שמנעה כפילות הייתה הבדיקה "newlyActivated" ב-ensureActiveSubscriberAccount - זה מספיק
-- נגד הרצה חוזרת על מנוי/ה שנשאר/ה פעיל/ה, אבל נשבר כשמנוי/ה ששוחזר/ה מהמייל מבטל/ת שוב תוך
-- כמה דקות (קרה בפועל ליוסי ויצנר ב-3.12.2026): אותו מייל תשלום ממשיך להיסרק כל רבע שעה עד 3
-- ימים, רואה role=lead שוב, וחושב שזו הפעלה חדשה לגיטימית - שוחזר/בוטל בלולאה. הטבלה הזו זוכרת
-- לפי message_id של Gmail (מזהה יציב) שהמייל הזה כבר טופל פעם אחת, בלי קשר למה שקרה אחר כך
-- לסטטוס המנוי/ה - לא נוגעים בו שוב גם אם המערכת תמצא אותו שוב בסריקה הבאה.
create table if not exists grow_email_recovery_log (
  id uuid primary key default gen_random_uuid(),
  message_id text not null unique,
  transaction_id text,
  phone text,
  name text,
  outcome text not null check (outcome in ('recovered', 'already_active', 'failed', 'skipped_no_email')),
  created_at timestamptz not null default now()
);

alter table grow_email_recovery_log enable row level security;
create policy admin_read_grow_email_recovery_log on grow_email_recovery_log for select using (is_admin());
