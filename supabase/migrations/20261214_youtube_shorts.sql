-- תוכנית הצמיחה 14.12 (מהלך 6): כל רילס שפורסם עולה גם כ-YouTube Short (lib/youtubeShorts.ts)
alter table public.marketing_posts
  add column if not exists youtube_short_id text,
  add column if not exists youtube_short_at timestamptz,
  add column if not exists youtube_short_error text,
  add column if not exists youtube_short_attempts int not null default 0;
