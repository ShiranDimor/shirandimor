import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToAdmins } from '@/lib/webPush';

export const dynamic = 'force-dynamic';

// שירן (13.12): "תשלח לי עדכון כל פעם שמישהו מדליק התראות עד שנגיע ליעד במקום שאני אכנס לבדוק כל הזמן".
// כל 5 דקות: סופר מי שהפעיל התראות ואינו מנוי (אותו חישוב כמו lead_push בבורד), ועל כל אחד חדש - התראה אחת
// לטלפון שלה עם השם (אם השאיר) והמונה מול היעד. כשמגיעים ליעד - התראה אחת אחרונה ומפסיק.
const SEEN = 'alerts-watch-seen';
const DONE = 'alerts-watch-goal-reached';

export async function GET(request: Request) {
  const auth = request.headers.get('authorization');
  if (auth !== `Bearer ${process.env.CRON_SECRET}` && auth !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { data: done } = await supabaseAdmin.from('admin_kv').select('key').eq('key', DONE).maybeSingle();
  if (done) return NextResponse.json({ ok: true, stopped: true });

  const [profilesRes, pushRes, goalRes, seenRes] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, full_name, role, subscription_status, excluded_from_subscriber_list'),
    supabaseAdmin.from('push_subscriptions').select('user_id, endpoint, name').is('invalid_at', null),
    supabaseAdmin.from('business_goals').select('target').eq('key', 'lead_push').maybeSingle(),
    supabaseAdmin.from('admin_kv').select('value').eq('key', SEEN).maybeSingle(),
  ]);
  if (profilesRes.error || pushRes.error) return NextResponse.json({ error: 'read_failed' }, { status: 500 });
  const goal = Number(goalRes.data?.target) || 50;
  const profiles = new Map((profilesRes.data || []).map((p: any) => [p.id, p]));
  const notLead = (id: string) => { const p: any = profiles.get(id); return p && (p.role === 'admin' || p.excluded_from_subscriber_list || p.subscription_status === 'active'); };

  const current = new Map<string, string>(); // מפתח -> שם להצגה
  for (const r of pushRes.data || []) {
    if (r.user_id && notLead(r.user_id)) continue;
    const key = r.user_id || r.endpoint;
    const name = (r.user_id && (profiles.get(r.user_id) as any)?.full_name) || r.name || '';
    if (!current.has(key) || (name && !current.get(key))) current.set(key, String(name || '').trim());
  }

  let seen: string[] | null = null;
  try { seen = seenRes.data?.value ? JSON.parse(String(seenRes.data.value)) : null; } catch { seen = null; }
  const now = new Date().toISOString();
  const save = (keys: string[]) => supabaseAdmin.from('admin_kv').upsert({ key: SEEN, value: JSON.stringify(keys), updated_at: now });

  // ריצה ראשונה - רק נקודת התחלה, בלי התראות על מי שכבר היה
  if (!seen) { await save([...current.keys()]); return NextResponse.json({ ok: true, init: current.size }); }

  const seenSet = new Set(seen);
  const fresh = [...current.keys()].filter((k) => !seenSet.has(k));
  const count = current.size;
  let i = 0;
  for (const k of fresh) {
    i++;
    const name = current.get(k);
    const n = count - fresh.length + i;
    try {
      await sendPushToAdmins({
        title: `🔔 עוד מישהו הפעיל התראות (${n}/${goal})`,
        body: `${name ? `התראות הופעלו אצל ${name}.` : 'התראות הופעלו (בלי שם).'} ${n >= goal ? 'הגענו ליעד! 🎉' : `נשארו עוד ${goal - n} עד היעד.`}`,
        url: '/admin',
      }, 'announcement', `alerts-watch:${k.slice(-40)}`);
    } catch { /* ננסה בפעם הבאה רק על מי שעוד לא נשמר */ }
  }
  await save([...new Set([...seen, ...current.keys()])]);
  if (count >= goal) await supabaseAdmin.from('admin_kv').upsert({ key: DONE, value: now, updated_at: now });
  return NextResponse.json({ ok: true, count, goal, fresh: fresh.length });
}
