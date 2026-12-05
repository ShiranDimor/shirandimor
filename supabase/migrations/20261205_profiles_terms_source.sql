-- איפה המנוי אישר את ההסכם (שירן 5.12): site = תיבת האישור באתר (מ-22.11.2026),
-- google_form = חתם בגוגל פורם לפני שהאישור עבר לאתר (המנויים הוותיקים - לא מבקשים מהם שוב)
alter table public.profiles add column if not exists terms_source text check (terms_source in ('site','google_form'));
update public.profiles set terms_source = case when terms_accepted_at < '2026-11-22' then 'google_form' else 'site' end
where terms_accepted_at is not null and terms_source is null;
