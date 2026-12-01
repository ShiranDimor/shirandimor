import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// המשימות של שירן בלוח הבקרה (טבלת ceo_tasks).
// GET → פתוחות + שבוצעו לאחרונה (14 יום) + מונים.
// POST: {add:{title,note?,dept?,due_date?,urgent?}} | {update:{id,...שדות}} | {done:id} | {undo:id}
//       | {delete:id} (מחיקה רכה) | {restore:id}

const FIELDS = ['title', 'note', 'dept', 'due_date', 'urgent'] as const;

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: profile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return profile?.role === 'admin' ? user : null;
}

function israelDayStartIso() {
  const ymd = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const offset = new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem', timeZoneName: 'shortOffset' }).match(/GMT([+-]\d+)/)?.[1] || '+2';
  const h = String(Math.abs(Number(offset))).padStart(2, '0');
  return new Date(`${ymd}T00:00:00${Number(offset) >= 0 ? '+' : '-'}${h}:00`).toISOString();
}

function clean(input: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const f of FIELDS) {
    if (!(f in input)) continue;
    const v = input[f];
    if (f === 'urgent') out.urgent = !!v;
    else if (f === 'title') { const t = String(v || '').trim().slice(0, 300); if (t) out.title = t; }
    else if (f === 'due_date') out.due_date = v && /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : null;
    else out[f] = v ? String(v).slice(0, 1000) : null;
  }
  return out;
}

const COLS = 'id,title,note,dept,due_date,urgent,source,created_at,done_at';

export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
  const twoWeeks = new Date(Date.now() - 14 * 24 * 3600_000).toISOString();
  const [open, done, doneToday, doneWeek] = await Promise.all([
    supabaseAdmin.from('ceo_tasks').select(COLS).is('done_at', null).is('deleted_at', null)
      .order('urgent', { ascending: false }).order('due_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true }),
    supabaseAdmin.from('ceo_tasks').select(COLS).not('done_at', 'is', null).is('deleted_at', null).gte('done_at', twoWeeks)
      .order('done_at', { ascending: false }).limit(30),
    supabaseAdmin.from('ceo_tasks').select('id', { count: 'exact', head: true }).is('deleted_at', null).gte('done_at', israelDayStartIso()),
    supabaseAdmin.from('ceo_tasks').select('id', { count: 'exact', head: true }).is('deleted_at', null).gte('done_at', weekAgo),
  ]);
  if (open.error) return NextResponse.json({ error: 'לא הצלחנו לטעון משימות' }, { status: 500 });
  return NextResponse.json({ tasks: open.data || [], done: done.data || [], doneToday: doneToday.count || 0, doneWeek: doneWeek.count || 0 });
}

export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const id = (k: string) => (Number.isFinite(Number(body?.[k])) ? Number(body[k]) : null);
  let error = null;

  if (body?.add) {
    const row = clean(body.add);
    if (!row.title) return NextResponse.json({ error: 'חסרה כותרת' }, { status: 400 });
    ({ error } = await supabaseAdmin.from('ceo_tasks').insert({ dept: 'כללי', ...row, source: body.add.source === 'board' ? 'board' : 'manual' }));
  } else if (body?.update && Number.isFinite(Number(body.update.id))) {
    ({ error } = await supabaseAdmin.from('ceo_tasks').update(clean(body.update)).eq('id', Number(body.update.id)));
  } else if (id('done') != null) {
    ({ error } = await supabaseAdmin.from('ceo_tasks').update({ done_at: new Date().toISOString() }).eq('id', id('done')!));
  } else if (id('undo') != null) {
    ({ error } = await supabaseAdmin.from('ceo_tasks').update({ done_at: null }).eq('id', id('undo')!));
  } else if (id('delete') != null) {
    ({ error } = await supabaseAdmin.from('ceo_tasks').update({ deleted_at: new Date().toISOString() }).eq('id', id('delete')!));
  } else if (id('restore') != null) {
    ({ error } = await supabaseAdmin.from('ceo_tasks').update({ deleted_at: null }).eq('id', id('restore')!));
  } else {
    return NextResponse.json({ error: 'בקשה לא תקינה' }, { status: 400 });
  }
  if (error) return NextResponse.json({ error: 'השמירה נכשלה' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
