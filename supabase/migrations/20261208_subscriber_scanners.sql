-- סורקי המניות של שירן (FINVIZ) - רק למנויים פעילים (8.12.2026, בקשה מלוח המנכ"לית).
-- הטבלה סגורה לכולם חוץ מאדמין; מנויים מקבלים את הקישורים רק דרך /api/scanners, שבודק זכאות
-- בצד השרת (hasActiveEntitlement) - כך שהקישורים לא נחשפים למי שלא מנוי.
create table if not exists public.subscriber_scanners (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  url text not null,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.subscriber_scanners enable row level security;
create policy subscriber_scanners_admin on public.subscriber_scanners for all using (public.is_admin()) with check (public.is_admin());
