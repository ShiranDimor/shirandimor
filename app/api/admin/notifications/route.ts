import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

async function requireAdmin(request: Request) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace('Bearer ', '');

  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;

  const { data: adminProfile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  if (adminProfile?.role !== 'admin') return null;

  return user;
}

// GET - היסטוריית ההתראות האחרונות, עם confirmedCount אמיתי לצד sent_count הקיים - ההבדל
// בין השניים הוא בדיוק הפער בין "שירות הפוש הסכים לקבל" לבין "המכשיר באמת הציג" (ר'
// public/sw.js ו-/api/push/receipt). לא confirmedCount==sent_count זה לא תמיד תקלה - זה
// יכול להיות גם מכשיר כבוי/לא מחובר לרשת כרגע, לא רק שבור
export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });

  // 16.12 (שירן: "איפה אני יכולה לבדוק לבד מי קיבל"): ?log=<id> - שמות מי שאישר קבלה, ולמנויים גם מי לא
  const logId = new URL(request.url).searchParams.get('log');
  if (logId) return NextResponse.json(await whoGot(logId));

  const { data: logs, error } = await supabaseAdmin
    .from('notification_log')
    .select('id, kind, audience, title, body, created_at, sent_count, failed_count, removed_stale_count, configured')
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) return NextResponse.json({ error: 'שגיאה בטעינת ההיסטוריה' }, { status: 500 });

  const logIds = (logs || []).map((l) => l.id);
  const { data: receipts } = logIds.length
    ? await supabaseAdmin.from('notification_receipts').select('notification_log_id, push_subscription_id').in('notification_log_id', logIds)
    : { data: [] as { notification_log_id: string; push_subscription_id: string }[] };

  const subIds = Array.from(new Set((receipts || []).map((r) => r.push_subscription_id)));
  const { data: subs } = subIds.length
    ? await supabaseAdmin.from('push_subscriptions').select('id, user_id, phone, email').in('id', subIds)
    : { data: [] as { id: string; user_id: string | null; phone: string | null; email: string | null }[] };
  const subById = new Map((subs || []).map((s) => [s.id, s]));

  // סופרים לפי אדם, לא לפי מכשיר - אותו עיקרון כמו sent_count ב-lib/webPush.ts, כדי ששני
  // המספרים (נשלח/אושר) יספרו את אותה אוכלוסייה ואפשר יהיה להשוות ביניהם ישירות
  const confirmedRecipientsByLog = new Map<string, Set<string>>();
  for (const r of receipts || []) {
    const sub = subById.get(r.push_subscription_id);
    const key = sub?.user_id
      ? `u:${sub.user_id}`
      : `c:${(sub?.phone || '').replace(/\D/g, '').slice(-9)}|${(sub?.email || '').trim().toLowerCase()}`;
    const set = confirmedRecipientsByLog.get(r.notification_log_id) || new Set<string>();
    set.add(key);
    confirmedRecipientsByLog.set(r.notification_log_id, set);
  }

  const rows = (logs || []).map((l) => ({ ...l, confirmedCount: confirmedRecipientsByLog.get(l.id)?.size || 0 }));

  return NextResponse.json({ rows });
}

async function whoGot(logId: string) {
  const { data: log } = await supabaseAdmin.from('notification_log').select('audience').eq('id', logId).maybeSingle();
  const { data: rec } = await supabaseAdmin.from('notification_receipts').select('push_subscription_id, clicked_at').eq('notification_log_id', logId);
  const subIds = Array.from(new Set((rec || []).map((r) => r.push_subscription_id)));
  const { data: subs } = subIds.length ? await supabaseAdmin.from('push_subscriptions').select('id, user_id, phone, email').in('id', subIds) : { data: [] as any[] };
  const userIds = Array.from(new Set((subs || []).map((s: any) => s.user_id).filter(Boolean)));
  const { data: profs } = userIds.length ? await supabaseAdmin.from('profiles').select('id, full_name').in('id', userIds) : { data: [] as any[] };
  const nameOf = new Map((profs || []).map((p: any) => [p.id, p.full_name || 'ללא שם']));
  const clicked = new Set((rec || []).filter((r) => r.clicked_at).map((r) => r.push_subscription_id));
  const got = new Map<string, { name: string; clicked: boolean }>();
  for (const s of (subs || []) as any[]) {
    const key = s.user_id ? `u:${s.user_id}` : `c:${s.email || s.phone || s.id}`;
    const name = s.user_id ? nameOf.get(s.user_id) || 'ללא שם' : (s.email || (s.phone ? String(s.phone) : 'אורח/ת בלי פרטים'));
    const prev = got.get(key);
    got.set(key, { name, clicked: (prev?.clicked || false) || clicked.has(s.id) });
  }
  let missing: string[] = [];
  if (log?.audience === 'subscribers') {
    const { data: members } = await supabaseAdmin.from('profiles').select('id, full_name').eq('subscription_status', 'active').neq('role', 'admin').or('excluded_from_subscriber_list.is.null,excluded_from_subscriber_list.eq.false');
    const gotIds = new Set(Array.from(got.keys()).filter((k) => k.startsWith('u:')).map((k) => k.slice(2)));
    missing = (members || []).filter((m: any) => !gotIds.has(m.id)).map((m: any) => m.full_name || 'ללא שם').sort((a: string, b: string) => a.localeCompare(b, 'he'));
  }
  const received = Array.from(got.values()).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  return { received, missing };
}
