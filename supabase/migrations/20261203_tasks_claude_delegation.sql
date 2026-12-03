-- "תן ל-Claude לעשות את זה" - שירן מעבירה משימה לסוכן, והסוכן מעדכן כאן מה עשה
alter table public.tasks add column if not exists claude_status text check (claude_status in ('queued','working','done','needs_shiran'));
alter table public.tasks add column if not exists claude_requested_at timestamptz;
alter table public.tasks add column if not exists claude_note text;
