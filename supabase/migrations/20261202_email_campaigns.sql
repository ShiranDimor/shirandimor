-- קמפייני מייל (2.12.2026): רשימה מאושרת של 'הדלת פתוחה', שליחות של סדרת המיילים, ואישורי שירן לכל מייל בסדרה
create table if not exists public.winback_email_approved (email text primary key, approved_at timestamptz not null default now());
alter table public.winback_email_approved enable row level security;
create table if not exists public.email_campaign_sends (campaign text not null, email text not null, monday_item_id text, sent_at timestamptz not null default now(), primary key (campaign, email));
alter table public.email_campaign_sends enable row level security;
create table if not exists public.email_series_approvals (step_id text primary key, approved_at timestamptz not null default now());
alter table public.email_series_approvals enable row level security;
