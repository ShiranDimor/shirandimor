-- סנכרון חדר הבקרה עם הנתונים האמיתיים שכבר קיימים במערכת (שירן, 3.12: "למה אין סנכרון של כל הנתונים?")
-- חדר הבקרה קורא מ-tasks / goals / decisions(pending). הסוכנים והאתר כותבים ל-ceo_tasks ול-board_items.
-- כאן: (1) העתקה חד-פעמית של מה שפתוח, (2) טריגרים שממשיכים להעתיק כל שורה חדשה, (3) יעדים, (4) גישה לדיווחי הסוכנים.

-- עמודות שחדר הבקרה מצפה להן בטבלת decisions הקיימת (יומן ההחלטות)
alter table public.decisions add column if not exists description text;
alter table public.decisions add column if not exists business_area_id uuid references public.business_areas(id) on delete set null;
alter table public.decisions add column if not exists project_id uuid references public.projects(id) on delete set null;
alter table public.decisions add column if not exists requested_by text;
alter table public.decisions add column if not exists decided_at timestamptz;

-- מקור לכל משימה מועתקת, כדי לא להעתיק פעמיים
alter table public.tasks add column if not exists source_ref text unique;

create or replace function public.ceo_area_id(p text) returns uuid language sql stable as $$
  select id from public.business_areas where name = case
    when p in ('מנויים','failed_charge','cancel_request','referral','referral_reward') then 'מנויים ושימור לקוחות'
    when p in ('שיווק','מכירות','תוכן','payment_abandon','abandon','lead','email_optout') then 'שיווק ותוכן'
    when p in ('ליווי') then 'ליווי אישי ומסלולים'
    when p in ('מסחר','תיק') then 'תיק המסחר והתכנים'
    else 'תפעול וטכנולוגיה' end
  limit 1;
$$;

create or replace function public.mirror_ceo_task() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.done_at is null and new.deleted_at is null then
    insert into public.tasks (title, description, business_area_id, owner_name, status, priority, due_at, source_ref)
    values (new.title, new.note, public.ceo_area_id(new.dept), 'שירן', 'new',
            case when new.urgent then 'critical' else 'medium' end,
            case when new.due_date is not null then (new.due_date::timestamp + interval '18 hours') at time zone 'Asia/Jerusalem' end,
            'ceo_tasks:' || new.id)
    on conflict (source_ref) do nothing;
  end if;
  return new;
end $$;

create or replace function public.mirror_board_item() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- בקשות הסרה מהמיילים מטופלות אוטומטית (עוברות לקבוצת הסר ושירן מקבלת התראה) - לא משימה
  if new.resolved_at is null and new.kind <> 'email_optout' then
    insert into public.tasks (title, description, business_area_id, owner_name, status, priority, source_ref)
    values (new.title,
            concat_ws(' · ', nullif(new.detail,''), nullif(new.person_name,''), nullif(new.person_phone,''), nullif(new.link,'')),
            public.ceo_area_id(new.kind), 'שירן', 'new',
            case when new.kind = 'failed_charge' then 'critical'
                 when new.kind in ('cancel_request','payment_abandon','abandon') then 'high'
                 when new.kind in ('email_optout') then 'low' else 'medium' end,
            'board_items:' || new.id)
    on conflict (source_ref) do nothing;
  end if;
  return new;
end $$;

drop trigger if exists trg_mirror_ceo_task on public.ceo_tasks;
create trigger trg_mirror_ceo_task after insert on public.ceo_tasks for each row execute function public.mirror_ceo_task();
drop trigger if exists trg_mirror_board_item on public.board_items;
create trigger trg_mirror_board_item after insert on public.board_items for each row execute function public.mirror_board_item();

-- העתקה חד-פעמית של מה שפתוח עכשיו
insert into public.tasks (title, description, business_area_id, owner_name, status, priority, due_at, source_ref, created_at)
select title, note, public.ceo_area_id(dept), 'שירן', 'new', case when urgent then 'critical' else 'medium' end,
       case when due_date is not null then (due_date::timestamp + interval '18 hours') at time zone 'Asia/Jerusalem' end,
       'ceo_tasks:' || id, created_at
from public.ceo_tasks where done_at is null and deleted_at is null
on conflict (source_ref) do nothing;

insert into public.tasks (title, description, business_area_id, owner_name, status, priority, source_ref, created_at)
select title, concat_ws(' · ', nullif(detail,''), nullif(person_name,''), nullif(person_phone,''), nullif(link,'')),
       public.ceo_area_id(kind), 'שירן', 'new',
       case when kind = 'failed_charge' then 'critical' when kind in ('cancel_request','payment_abandon','abandon') then 'high' when kind = 'email_optout' then 'low' else 'medium' end,
       'board_items:' || id, created_at
from public.board_items where resolved_at is null and kind <> 'email_optout'
on conflict (source_ref) do nothing;

-- היעדים העסקיים שכבר הוגדרו (business_goals) - נכנסים לטבלת היעדים של חדר הבקרה
insert into public.goals (name, target_value, unit, period, data_source, business_area_id)
select g.label, g.target, g.unit, 'monthly', 'business_goals:' || g.key,
       public.ceo_area_id(case when g.key in ('cost_per_sub','leads_week','trials_month') then 'שיווק' else 'מנויים' end)
from public.business_goals g
where not exists (select 1 from public.goals x where x.data_source = 'business_goals:' || g.key);

-- דיווחי הסוכנים - קריאה לאדמין (לכרטיס "תקלות בסוכנים ואוטומציות")
drop policy if exists admin_read_agent_runs on public.agent_runs;
create policy admin_read_agent_runs on public.agent_runs for select using (public.is_admin());
