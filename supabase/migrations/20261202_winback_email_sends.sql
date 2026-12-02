-- מייל חד-פעמי "חוזרים / מצטרפים" (2.12.2026) - מי כבר קיבל/ה, כדי לא לשלוח פעמיים
create table if not exists public.winback_email_sends (
  email text primary key,
  monday_item_id text,
  monday_group text,
  sent_at timestamptz not null default now()
);
alter table public.winback_email_sends enable row level security;
