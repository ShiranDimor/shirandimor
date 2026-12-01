-- חבר מביא חבר (1.12.2026): קוד אישי לכל מנוי/ה, ומעקב אחרי חברים שהצטרפו דרכו. ר' lib/referrals.ts
alter table public.profiles add column if not exists referral_code text;
create unique index if not exists profiles_referral_code_key on public.profiles (referral_code) where referral_code is not null;
alter table public.referrals add column if not exists referral_code text;
alter table public.referrals add column if not exists joined_at timestamptz;
alter table public.referrals add column if not exists completed_at timestamptz;
alter table public.referrals add column if not exists reward_given_at timestamptz;
create unique index if not exists referrals_friend_phone_key on public.referrals (recommended_phone) where recommended_phone is not null and referral_code is not null;
