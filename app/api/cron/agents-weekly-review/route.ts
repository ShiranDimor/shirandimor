import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { AGENTS } from '@/lib/agents';

export const dynamic = 'force-dynamic';

// שירן 14.12: "אני רוצה לכתוב לכל סוכן שיבדוק את כל מה שהוא עושה וישפר את זה... לא רוצה לבוא לפה כל הזמן".
// כל יום ראשון בבוקר: בקשת בדיקה-ושיפור אחת לכל הצוות (agent_notes 'all' + משימה לעוזר הביצועי), פעם אחת בשבוע.
const TEXT = 'בדיקה שבועית אוטומטית: כל סוכן עובר על מה שעשה השבוע, מתקן מה שנכשל ומשפר את עצמו';

export async function GET(request: Request) {
  const auth = request.headers.get('authorization');
  if (auth !== `Bearer ${process.env.CRON_SECRET}` && auth !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const week = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  const key = `agents-weekly-review-${week}`;
  const { data: dup } = await supabaseAdmin.from('admin_kv').select('key').eq('key', key).maybeSingle();
  if (dup) return NextResponse.json({ ok: true, skipped: 'already' });

  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data: runs } = await supabaseAdmin.from('agent_runs').select('agent_key, status').gte('ran_at', since);
  const failed = new Map<string, number>();
  for (const r of runs || []) if (r.status && r.status !== 'ok') failed.set(r.agent_key, (failed.get(r.agent_key) || 0) + 1);

  const { data: note, error } = await supabaseAdmin.from('agent_notes').insert({ agent_key: 'all', kind: 'note', text: TEXT }).select('id').single();
  if (error || !note) return NextResponse.json({ error: 'note_failed', detail: error?.message }, { status: 500 });
  const list = AGENTS.map((a) => {
    const keys = a.runKey ? [a.runKey, ...(a.alsoRuns || [])] : [];
    const bad = keys.reduce((n, k) => n + (failed.get(k) || 0), 0);
    return `- ${a.name}${keys.length ? ` (agent_runs.agent_key in ${keys.join(', ')}${bad ? `, ${bad} ריצות לא תקינות השבוע` : ''})` : ''}`;
  }).join('\n');
  const { data: area } = await supabaseAdmin.from('business_areas').select('id').eq('name', 'תפעול וטכנולוגיה').maybeSingle();
  const { data: task } = await supabaseAdmin.from('tasks').insert({
    title: 'בדיקה שבועית של כל הצוות - לבדוק ולשפר',
    description: `${TEXT}.\n\nלכל סוכן: (1) ריצות 7 הימים האחרונים ב-agent_runs - כשלים, ריצות שלא קרו, תוצאות ריקות; (2) הערות פתוחות שלו ב-agent_notes; (3) מה שירן כתבה/תיקנה השבוע בבורד ובצ'אט, ובאילו עמודים בחדר הבקרה היא באמת נכנסת (admin_page_views) - עמוד שלא נפתח שבועיים: להציע לקפל; (4) לשפר הוראות/קוד בהתאם, בלי לשנות כללים קשיחים (ווטסאפ, כסף, הסר, אישורי מיילים לרשימות, CLAUDE.md).\nלא להטריד את שירן - רק אם משהו דורש החלטה שלה (כסף/מייל לרשימה/שינוי באתר).\n\n${list}\n\nבסוף: update agent_notes set status='applied', result='<שורה לכל סוכן: מה השתפר>', updated_at=now() where id=${note.id};`,
    business_area_id: area?.id || null, owner_name: 'Claude', status: 'new', priority: 'medium',
    source_ref: `agent_notes:${note.id}`, claude_status: 'queued', claude_requested_at: new Date().toISOString(),
  }).select('id').single();
  if (task) await supabaseAdmin.from('agent_notes').update({ task_id: task.id }).eq('id', note.id);
  await supabaseAdmin.from('admin_kv').upsert({ key, value: { note: note.id } });
  return NextResponse.json({ ok: true, note: note.id, task: task?.id });
}
