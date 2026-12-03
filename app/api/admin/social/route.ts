import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return p?.role === 'admin' ? user : null;
}

// "מנהל הסושיאל" (שירן 3.12): במקום לצאת לשיחה נפרדת - רואים כאן מה מתוכנן ומה עלה, ונותנים
// הוראות. כל בקשה נשמרת ב-social_requests ונפתחת כמשימה לעוזר הביצועי, שמבצע אותה בלוח התוכן
// (marketing_posts) ומעדכן כאן את התוצאה
const COLS = 'id, content_type, platform, status, scheduled_at, published_at, topic, hook, caption, publish_error';
export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const now = new Date();
  const [up, recent, reqs, report] = await Promise.all([
    supabaseAdmin.from('marketing_posts').select(COLS).eq('status', 'scheduled').gte('scheduled_at', new Date(now.getTime() - 3600e3).toISOString())
      .lte('scheduled_at', new Date(now.getTime() + 7 * 864e5).toISOString()).order('scheduled_at').limit(60),
    supabaseAdmin.from('marketing_posts').select(COLS).or(`published_at.gte.${new Date(now.getTime() - 3 * 864e5).toISOString()},publish_error.not.is.null`)
      .gte('updated_at', new Date(now.getTime() - 3 * 864e5).toISOString()).order('updated_at', { ascending: false }).limit(30),
    supabaseAdmin.from('social_requests').select('id, text, file_url, file_name, status, result, created_at, updated_at').order('created_at', { ascending: false }).limit(20),
    supabaseAdmin.from('marketing_daily_reports').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const slim = (p: any) => ({
    id: p.id, type: p.content_type, platform: p.platform, status: p.status, at: p.published_at || p.scheduled_at,
    text: String(p.hook || p.topic || p.caption || '').replace(/\s+/g, ' ').slice(0, 90), error: p.publish_error || null,
  });
  return NextResponse.json({
    upcoming: (up.data || []).map(slim),
    recent: (recent.data || []).map(slim),
    requests: reqs.data || [],
    report: report.data ? { headline: (report.data as any).headline || null, at: (report.data as any).created_at || null } : null,
  });
}

// POST - בקשה חדשה למנהל הסושיאל (טקסט + קובץ אופציונלי שכבר הועלה ל-social-uploads)
export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const text = String(body.text || '').trim().slice(0, 3000);
  const fileUrl = typeof body.fileUrl === 'string' && body.fileUrl.startsWith('https://') ? body.fileUrl : null;
  const fileName = fileUrl ? String(body.fileName || '').slice(0, 200) : null;
  if (!text) return NextResponse.json({ error: 'צריך לכתוב מה לעשות' }, { status: 400 });

  const { data: req, error } = await supabaseAdmin.from('social_requests').insert({ text, file_url: fileUrl, file_name: fileName }).select('id').single();
  if (error || !req) return NextResponse.json({ error: 'השמירה נכשלה' }, { status: 500 });

  const { data: area } = await supabaseAdmin.from('business_areas').select('id').eq('name', 'שיווק ותוכן').maybeSingle();
  const { data: task } = await supabaseAdmin.from('tasks').insert({
    title: `מנהל הסושיאל: ${text.slice(0, 80)}`,
    description: `בקשה של שירן למנהל הסושיאל (social_requests:${req.id}):\n${text}${fileUrl ? `\n\nקובץ מצורף: ${fileUrl}` : ''}\n\nלבצע בלוח התוכן (marketing_posts) לפי הכללים בסעיף 2ב, ואז: update social_requests set status='done', result='<מה נעשה, מתי ייצא>', updated_at=now() where id=${req.id};`,
    business_area_id: area?.id || null, owner_name: 'Claude', status: 'new', priority: 'high',
    source_ref: `social_requests:${req.id}`, claude_status: 'queued', claude_requested_at: new Date().toISOString(),
  }).select('id').single();
  if (task) await supabaseAdmin.from('social_requests').update({ task_id: task.id }).eq('id', req.id);
  return NextResponse.json({ ok: true, id: req.id });
}
