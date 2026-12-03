-- כששירן סוגרת משימה בחדר הבקרה - מעדכנים גם את המקור (ceo_tasks / board_items), כדי שהסוכנים יראו אותה סגורה
create or replace function public.backsync_task_status() returns trigger language plpgsql security definer set search_path = public as $$
declare src text; sid bigint;
begin
  if new.source_ref is null or new.status is not distinct from old.status then return new; end if;
  src := split_part(new.source_ref, ':', 1); sid := nullif(split_part(new.source_ref, ':', 2), '')::bigint;
  if src = 'ceo_tasks' then
    if new.status = 'done' then update public.ceo_tasks set done_at = coalesce(done_at, now()) where id = sid;
    elsif new.status = 'cancelled' then update public.ceo_tasks set deleted_at = coalesce(deleted_at, now()) where id = sid;
    else update public.ceo_tasks set done_at = null, deleted_at = null where id = sid; end if;
  elsif src = 'board_items' then
    update public.board_items set resolved_at = case when new.status in ('done','cancelled') then coalesce(resolved_at, now()) else null end where id = sid;
  end if;
  return new;
end $$;
drop trigger if exists trg_backsync_task_status on public.tasks;
create trigger trg_backsync_task_status after update of status on public.tasks for each row execute function public.backsync_task_status();
