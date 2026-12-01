-- לוח הבקרה של שירן (דף הבית של האדמין) - 1.12.2026
-- board_items: דברים שמחכים לשירן ש"סוכנים" חיצוניים מוסיפים (למשל חיוב שנכשל או בקשת ביטול
-- שזוהו במייל של Grow). פריטים שמחושבים חי מהנתונים לא נשמרים כאן.
-- daily_reviews: הסקירה היומית שנכתבת כל בוקר ומוצגת בראש לוח הבקרה.
-- שתי הטבלאות לשרת בלבד (service role), בלי מדיניות גישה ציבורית.

create table if not exists public.board_items (
  id bigint generated always as identity primary key,
  kind text not null,              -- failed_charge | cancel_request | other
  title text not null,
  detail text,
  person_name text,
  person_phone text,
  link text,
  priority int not null default 50, -- נמוך = דחוף יותר (מסודר לפי כסף)
  source text,                      -- מי הוסיף: grow_email_agent, manual...
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists board_items_open_idx on public.board_items (resolved_at, priority, created_at);
alter table public.board_items enable row level security;

create table if not exists public.daily_reviews (
  review_date date primary key,
  headline text not null,
  numbers text,        -- אתמול מול שלשום
  agents_did text,     -- מה הסוכנים עשו לבד
  social_ads text,     -- סושיאל וקמפיין
  decision text,       -- החלטה אחת להיום
  weekly text,         -- רק בשישי: המגמה של השבוע
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.daily_reviews enable row level security;
