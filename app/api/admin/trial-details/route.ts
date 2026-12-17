import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// עמוד "מנויי ₪1 - אחד אחד" (שירן 17.12: "לעבור על הכל בבוקר עם אפשרות לטיפול והבנה"):
// מספרים לכל מנוי ₪1 שלא מופיעים ב-trial-watch - שיעורים, תיק, התראות שהגיעו ונלחצו, הרשמות ללייב, שיחות עם דור.
async function isAdmin(request: Request): Promise<boolean> {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return false;
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return false;
  const { data } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return data?.role === 'admin';
}

export async function GET(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  const ids = (new URL(request.url).searchParams.get('ids') || '').split(',').filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 80);
  if (!ids.length) return NextResponse.json({ details: {} });
  const since14 = new Date(Date.now() - 14 * 864e5).toISOString();
  const [prof, act, subs, regs, dor, kv] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, email, terms_accepted_at, last_seen_at, full_name').in('id', ids),
    supabaseAdmin.from('member_activity').select('user_id, kind, ref, created_at').in('user_id', ids),
    supabaseAdmin.from('push_subscriptions').select('id, user_id, invalid_at').in('user_id', ids),
    supabaseAdmin.from('live_registrations').select('user_id, created_at').in('user_id', ids),
    supabaseAdmin.from('support_bot_messages').select('user_id, role, content, created_at').in('user_id', ids).order('created_at', { ascending: false }),
    supabaseAdmin.from('admin_kv').select('value').eq('key', 'cancel-queue').maybeSingle(),
  ]);
  const subIds = (subs.data || []).map((s) => s.id);
  const rec = subIds.length ? await supabaseAdmin.from('notification_receipts').select('push_subscription_id, received_at, clicked_at').in('push_subscription_id', subIds) : { data: [] as any[] };
  let cancelQ: { name: string; date: string }[] = [];
  try { cancelQ = JSON.parse(kv.data?.value || '[]'); } catch { /* */ }
  const toks = (x: string) => String(x || '').replace(/["'׳״()]/g, ' ').split(/\s+/).map((t) => t.replace(/[יו]/g, '')).filter(Boolean);
  const details: Record<string, unknown> = {};
  for (const id of ids) {
    const p = (prof.data || []).find((x) => x.id === id);
    const a = (act.data || []).filter((x) => x.user_id === id);
    const mySubs = (subs.data || []).filter((x) => x.user_id === id).map((x) => x.id);
    const r = (rec.data || []).filter((x: any) => mySubs.includes(x.push_subscription_id));
    const d = (dor.data || []).filter((x) => x.user_id === id);
    const ft = toks(p?.full_name || '');
    const cq = cancelQ.find((c) => { const bt = toks(c.name); return bt.length > 0 && bt.every((t) => ft.includes(t)); });
    details[id] = {
      email: p?.email || null,
      termsAt: p?.terms_accepted_at || null,
      lessons: a.filter((x) => x.kind === 'lesson_view').length,
      portfolio: a.filter((x) => x.kind === 'portfolio_view').length,
      liveJoins: a.filter((x) => x.kind === 'live_join').length,
      liveRegs: (regs.data || []).filter((x) => x.user_id === id).length,
      pushReceived14: r.filter((x: any) => x.received_at && x.received_at >= since14).length,
      pushClicks: r.filter((x: any) => x.clicked_at).length,
      dorCount: d.filter((x) => x.role === 'user').length,
      dorLast: d.filter((x) => x.role === 'user').slice(0, 3).map((x) => ({ at: x.created_at, text: String(x.content || '').slice(0, 220) })),
      cancelRequested: cq ? cq.date : null,
    };
  }
  return NextResponse.json({ details });
}
