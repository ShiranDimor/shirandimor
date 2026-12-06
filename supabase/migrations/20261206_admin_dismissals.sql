-- שירן 6.12: "טיפלתי ועדיין זה בסטטוס דורש בדיקה - אין לי איך לעדכן שזה טופל". כפתור "✓ טופל" ב"מה דורש את תשומת הלב שלי".
-- פריט מוסתר עד שמופיע מקרה חדש שלו (תאריך הפריט אחרי dismissed_at).
create table if not exists public.admin_dismissals (
  item_id text primary key,
  dismissed_at timestamptz not null default now()
);
alter table public.admin_dismissals enable row level security;
create policy admin_dismissals_admin on public.admin_dismissals for all using (public.is_admin()) with check (public.is_admin());
-- תזכורת תוכנית המסחר השבועית הוסרה מה-cron (7da0728) אבל השורה נשארה "פעילה" - ולכן הופיעה כ"לא רצה מעל שבוע"
update public.automation_rules set enabled = false where key = 'weekly-trading-plan-reminder';
