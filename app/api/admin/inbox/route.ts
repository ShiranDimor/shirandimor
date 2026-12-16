import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return p?.role === 'admin' ? user : null;
}

// "מה לעשות?" + "מחכה לך" בלוח המנכ"לית (שירן 3.12: "לעבוד רק מהסוכנים בבורד"). כל בקשה נכנסת
// לתור של העוזר הביצועי (tasks, claude_status='queued'), שמנתב אותה לסוכן הנכון. מה שמחכה לה
// (needs_shiran) ומה שבוצע ועוד לא ראתה - מוצג כאן, עם "מאשרת" / "לתקן" / "ראיתי"
const COLS = 'id, title, description, claude_status, claude_note, source_ref, updated_at, created_at, attachment_url, shiran_seen_at';
const MINE = 'source_ref.like.board_request*,source_ref.like.social_requests*,source_ref.like.agent_notes*,source_ref.like.comments*';
const label = (ref: string | null) => !ref ? 'משימה' : ref.startsWith('social_requests') ? 'מנהל הסושיאל' : ref.startsWith('agent_notes') ? 'הערה לסוכן' : ref.startsWith('board_request') ? 'בקשה שלך' : ref.startsWith('comments') ? 'תגובות ברשתות' : 'משימה';

export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  const [waiting, done, working] = await Promise.all([
    supabaseAdmin.from('tasks').select(COLS).eq('claude_status', 'needs_shiran').not('status', 'in', '(done,cancelled)').order('updated_at', { ascending: false }).limit(30),
    supabaseAdmin.from('tasks').select(COLS).eq('claude_status', 'done').is('shiran_seen_at', null).gte('updated_at', weekAgo).or(MINE).order('updated_at', { ascending: false }).limit(20),
    supabaseAdmin.from('tasks').select(COLS).in('claude_status', ['queued', 'working']).order('created_at', { ascending: false }).limit(20),
  ]);
  const slim = (t: any) => ({ id: t.id, title: t.title, from: label(t.source_ref), note: t.claude_note, status: t.claude_status, at: t.updated_at || t.created_at, file: t.attachment_url });
  return NextResponse.json({ waiting: (waiting.data || []).map(slim), done: (done.data || []).map(slim), working: (working.data || []).map(slim) });
}

export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || '');
  const now = new Date().toISOString();
  const stamp = new Date().toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });

  if (action === 'ask') {
    const text = String(body.text || '').trim().slice(0, 3000);
    if (!text) return NextResponse.json({ error: 'צריך לכתוב מה לעשות' }, { status: 400 });
    const fileUrl = typeof body.fileUrl === 'string' && body.fileUrl.startsWith('https://') ? body.fileUrl : null;
    const { error } = await supabaseAdmin.from('tasks').insert({
      title: text.split('\n')[0].slice(0, 90),
      description: `בקשה של שירן מלוח המנכ"לית (תיבת "מה לעשות?"):\n${text}${fileUrl ? `\n\nקובץ מצורף: ${fileUrl}` : ''}`,
      owner_name: 'Claude', status: 'new', priority: body.urgent ? 'critical' : 'high',
      source_ref: `board_request:${Date.now()}`, claude_status: 'queued', claude_requested_at: now, attachment_url: fileUrl,
    });
    if (error) return NextResponse.json({ error: 'השמירה נכשלה' }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  // "סמני הכל כנראה" - אישורי "בוצע" הם לידיעה בלבד, לא צריך ללחוץ על כל אחד (שירן 4.12: "רעש")
  if (action === 'seen_all') {
    await supabaseAdmin.from('tasks').update({ shiran_seen_at: now }).eq('claude_status', 'done').is('shiran_seen_at', null);
    return NextResponse.json({ ok: true });
  }

  const id = String(body.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'משימה לא מוכרת' }, { status: 400 });
  const { data: t } = await supabaseAdmin.from('tasks').select('id, claude_note, source_ref').eq('id', id).maybeSingle();
  if (!t) return NextResponse.json({ error: 'משימה לא מוכרת' }, { status: 404 });

  if (action === 'seen') {
    // 16.12 (שירן: "לוחצת לא צריך וזה לא עובד"): על פריט שמחכה לה - "לא צריך" סוגר אותו (לא רק מסמן נצפה),
    // אחרת הוא נשאר ב"מחכה לך" כי הרשימה מסננת לפי claude_status
    const { data: cur } = await supabaseAdmin.from('tasks').select('claude_status').eq('id', id).maybeSingle();
    if (cur?.claude_status === 'needs_shiran') {
      await supabaseAdmin.from('tasks').update({ shiran_seen_at: now, status: 'cancelled', claude_status: 'done', claude_note: `${t.claude_note || ''}\n\n${stamp} שירן: לא צריך`, updated_at: now }).eq('id', id);
    } else {
      await supabaseAdmin.from('tasks').update({ shiran_seen_at: now }).eq('id', id);
    }
    return NextResponse.json({ ok: true });
  }
  if (action === 'approve' || action === 'fix') {
    const text = String(body.text || '').trim().slice(0, 2000);
    if (action === 'fix' && !text) return NextResponse.json({ error: 'מה לתקן?' }, { status: 400 });
    const line = action === 'approve' ? `✅ שירן אישרה (${stamp})${text ? `: ${text}` : ''}` : `✏️ שירן ביקשה לתקן (${stamp}): ${text}`;
    await supabaseAdmin.from('tasks').update({
      claude_status: 'queued', status: 'new', claude_requested_at: now, updated_at: now,
      claude_note: `${t.claude_note ? `${t.claude_note}\n\n` : ''}${line}`,
    }).eq('id', id);
    if (t.source_ref?.startsWith('social_requests:') && /^\d+$/.test(t.source_ref.split(':')[1] || '')) {
      await supabaseAdmin.from('social_requests').update({ status: 'open', updated_at: now }).eq('id', Number(t.source_ref.split(':')[1]));
    }
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'פעולה לא מוכרת' }, { status: 400 });
}
