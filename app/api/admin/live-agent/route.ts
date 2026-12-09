import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return p?.role === 'admin' ? user : null;
}

// "סוכן הלייבים" (שירן 9.12: "מקום אחד שאני אוכל לשלוח אליו את הבקשות שלי בכל מה שקשור ללייבים"):
// נושאים, מצגות והכנה לכל לייב. כל בקשה נשמרת ב-live_requests ונפתחת כמשימה לעוזר הביצועי,
// שמבצע לפי docs/lives-playbook.md, שומר את המצגת ב-lives.slides_url ומעדכן כאן את התוצאה
export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const now = Date.now();
  const [up, past, reqs] = await Promise.all([
    supabaseAdmin.from('lives').select('id, title, scheduled_at, open_to_all, slides_url, prep_notes').eq('published', true)
      .gte('scheduled_at', new Date(now - 3 * 3600e3).toISOString()).lte('scheduled_at', new Date(now + 21 * 864e5).toISOString()).order('scheduled_at').limit(20),
    supabaseAdmin.from('lives').select('id, title, scheduled_at, slides_url').not('slides_url', 'is', null)
      .lt('scheduled_at', new Date(now - 3 * 3600e3).toISOString()).order('scheduled_at', { ascending: false }).limit(10),
    supabaseAdmin.from('live_requests').select('id, live_id, text, file_url, file_name, status, result, created_at').order('created_at', { ascending: false }).limit(20),
  ]);
  return NextResponse.json({ upcoming: up.data || [], past: past.data || [], requests: reqs.data || [] });
}

export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const text = String(body.text || '').trim().slice(0, 3000);
  // תשובה לשאלה של הסוכן (status='needs_shiran'): מחזירים את אותה בקשה לתור עם התשובה, בלי לפתוח חדשה
  const replyTo = Number(body.replyTo) || 0;
  if (replyTo && text) {
    const { data: r } = await supabaseAdmin.from('live_requests').select('id, task_id').eq('id', replyTo).maybeSingle();
    if (!r) return NextResponse.json({ error: 'הבקשה לא נמצאה' }, { status: 404 });
    if (r.task_id) {
      const { data: t } = await supabaseAdmin.from('tasks').select('claude_note').eq('id', r.task_id).maybeSingle();
      await supabaseAdmin.from('tasks').update({
        claude_status: 'queued', status: 'new', claude_requested_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        claude_note: `${t?.claude_note || ''}\n✏️ שירן ענתה (${new Date().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}): ${text}`.trim(),
      }).eq('id', r.task_id);
    }
    await supabaseAdmin.from('live_requests').update({ status: 'queued', result: `התשובה שלך: ${text}`, updated_at: new Date().toISOString() }).eq('id', replyTo);
    return NextResponse.json({ ok: true, id: replyTo });
  }
  const liveId = typeof body.liveId === 'string' && /^[0-9a-f-]{36}$/.test(body.liveId) ? body.liveId : null;
  const fileUrl = typeof body.fileUrl === 'string' && body.fileUrl.startsWith('https://') ? body.fileUrl : null;
  const fileName = fileUrl ? String(body.fileName || '').slice(0, 200) : null;
  if (!text) return NextResponse.json({ error: 'צריך לכתוב מה לעשות' }, { status: 400 });

  let liveLine = 'לא נבחר לייב - להבין מהבקשה לאיזה לייב היא מתייחסת (או נושא כללי לתכנון).';
  if (liveId) {
    const { data: l } = await supabaseAdmin.from('lives').select('title, scheduled_at, open_to_all').eq('id', liveId).maybeSingle();
    if (l) liveLine = `הלייב: ${l.title} · ${new Date(l.scheduled_at).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}${l.open_to_all ? ' · פתוח לכולם (גם לא מנויים)' : ' · למנויים'} (lives.id = ${liveId})`;
  }
  const { data: req, error } = await supabaseAdmin.from('live_requests').insert({ live_id: liveId, text, file_url: fileUrl, file_name: fileName }).select('id').single();
  if (error || !req) return NextResponse.json({ error: 'השמירה נכשלה' }, { status: 500 });

  const { data: task } = await supabaseAdmin.from('tasks').insert({
    title: `סוכן הלייבים: ${text.slice(0, 80)}`,
    description: `בקשה של שירן לסוכן הלייבים (live_requests:${req.id}):\n${text}${fileUrl ? `\n\nקובץ מצורף: ${fileUrl}` : ''}\n\n${liveLine}\n\nלבצע לפי docs/lives-playbook.md בריפו (חובה לקרוא לפני). מצגת/חומר שנוצר - לשמור ב-lives.slides_url ו-lives.prep_notes של הלייב. בסוף: update live_requests set status='done', result='<מה הוכן + קישור>', updated_at=now() where id=${req.id}; (אם חסר מידע שרק שירן יודעת: status='needs_shiran' ו-result עם שאלה אחת ברורה).`,
    owner_name: 'Claude', status: 'new', priority: 'high',
    source_ref: `live_requests:${req.id}`, claude_status: 'queued', claude_requested_at: new Date().toISOString(),
  }).select('id').single();
  if (task) await supabaseAdmin.from('live_requests').update({ task_id: task.id }).eq('id', req.id);
  return NextResponse.json({ ok: true, id: req.id });
}
