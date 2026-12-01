import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// המשימות של שירן בלוח הבקרה (טבלת ceo_tasks). GET מחזיר רק פתוחות + כמה הושלמו היום.
// POST: {add: {title, note?, dept?, due_date?}} | {done: id} | {undo: id}

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: profile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return profile?.role === 'admin' ? user : null;
}

function israelDayStartIso() {
  const ymd = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  // תחילת היום בישראל (חורף UTC+2, קיץ UTC+3) - מספיק מדויק לספירת "הושלמו היום"
  const offset = new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem', timeZoneName: 'shortOffset' }).match(/GMT([+-]\d+)/)?.[1] || '+2';
  const h = String(Math.abs(Number(offset))).padStart(2, '0');
  return new Date(`${ymd}T00:00:00${Number(offset) >= 0 ? '+' : '-'}${h}:00`).toISOString();
}

export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const [open, doneToday] = await Promise.all([
    supabaseAdmin.from('ceo_tasks').select('id,title,note,dept,due_date,source,created_at').is('done_at', null)
      .order('due_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true }),
    supabaseAdmin.from('ceo_tasks').select('id', { count: 'exact', head: true }).gte('done_at', israelDayStartIso()),
  ]);
  if (open.error) return NextResponse.json({ error: 'לא הצלחנו לטעון משימות' }, { status: 500 });
  return NextResponse.json({ tasks: open.data || [], doneToday: doneToday.count || 0 });
}

export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  if (body?.add?.title && String(body.add.title).trim()) {
    const { title, note, dept, due_date } = body.add;
    const { error } = await supabaseAdmin.from('ceo_tasks').insert({
      title: String(title).trim().slice(0, 300),
      note: note ? String(note).slice(0, 1000) : null,
      dept: dept || 'כללי',
      due_date: due_date || null,
      source: 'manual',
    });
    if (error) return NextResponse.json({ error: 'שמירה נכשלה' }, { status: 500 });
  } else if (Number.isFinite(Number(body?.done))) {
    await supabaseAdmin.from('ceo_tasks').update({ done_at: new Date().toISOString() }).eq('id', Number(body.done));
  } else if (Number.isFinite(Number(body?.undo))) {
    await supabaseAdmin.from('ceo_tasks').update({ done_at: null }).eq('id', Number(body.undo));
  } else {
    return NextResponse.json({ error: 'בקשה לא תקינה' }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
