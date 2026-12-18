import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { nameBlocked } from '@/lib/retentionAgent';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// "האם ה-₪1 שווה?" (שירן 17.12: "כמה נרשמו, כמה המשיכו, כמה חויבו, כמה ביטלו - איך היית רוצה לראות את זה כמנכ"ל").
// מקורות: מאנדיי (מי נרשם בהטבת "חודש ראשון ב-1 ש"ח" + עלות ששילם + קבוצה), האתר (סטטוס מנוי, ביטול),
// קבלות Grow שנקלטות מהמייל (grow_email_recovery_log) - חיוב = קבלה 25+ ימים אחרי ההצטרפות, ורשימת הביטולים מהיומן.
async function isAdmin(request: Request): Promise<boolean> {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return false;
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return false;
  const { data } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return data?.role === 'admin';
}

const DAY = 864e5;
const d9 = (p: string | null | undefined) => (p || '').replace(/\D/g, '').slice(-9);
const LEFT_GROUPS = ['נרשם וביטל', 'בווטאפ אבל לא מנוי', 'נרשם ביטל וביקש הסר', 'לידים לא רלוונטים'];
const kv = async (key: string) => {
  const { data } = await supabaseAdmin.from('admin_kv').select('value').eq('key', key).maybeSingle();
  try { const a = JSON.parse(String(data?.value || '[]')); return Array.isArray(a) ? a : []; } catch { return []; }
};

export type Outcome = 'paid_stay' | 'paid_leaving' | 'paid_left' | 'left_before' | 'trial' | 'trial_leaving' | 'pending';
type Person = { name: string; start: string; outcome: Outcome; note: string };

export async function GET(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  try {
    // מטמון של שעה - הלוח הראשי טוען את זה בכל כניסה, ולא שורפים מכסת מאנדיי
    const fresh = new URL(request.url).searchParams.get('fresh') === '1';
    if (!fresh) {
      const { data: c } = await supabaseAdmin.from('admin_kv').select('value, updated_at').eq('key', 'trial-stats-cache').maybeSingle();
      if (c?.value && Date.now() - new Date(c.updated_at).getTime() < 3600e3) return NextResponse.json(JSON.parse(c.value));
    }
    const token = process.env.MONDAY_API_TOKEN;
    if (!token) return NextResponse.json({ error: 'מאנדיי לא מחובר' }, { status: 502 });
    const q = `query { items_page_by_column_values (board_id: 1815901970, limit: 300, columns: [{column_id: "color_mkv7fdjh", column_values: ["חודש ראשון ב-1 ש\\"ח"]}]) { items { name group { title } column_values (ids: ["contact_phone", "date_mkn2e0s6", "numbers_mkn2nxdj", "timerange_mknswqs0"]) { id text } } } }`;
    const res = await fetch('https://api.monday.com/v2', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: token }, body: JSON.stringify({ query: q }) });
    const j = await res.json();
    if (!res.ok || j.errors) {
      const limit = JSON.stringify(j.errors || '').includes('DAILY_LIMIT');
      return NextResponse.json({ error: limit ? 'המכסה היומית של מאנדיי נגמרה - הנתונים יחזרו כשהיא תתחדש (בלילה)' : 'לא הצלחנו לקרוא ממאנדיי - כדאי לנסות שוב' }, { status: 502 });
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items: any[] = j.data?.items_page_by_column_values?.items || [];

    const [profsRes, growRes, cq, hidden, noContact, excl] = await Promise.all([
      supabaseAdmin.from('profiles').select('id, full_name, phone, subscription_status, subscription_started_at, subscription_cancelled_at').not('phone', 'is', null),
      supabaseAdmin.from('grow_email_recovery_log').select('phone, created_at'),
      kv('cancel-queue'), kv('trials-hidden'), kv('no-auto-contact'), kv('trial-stats-exclude'),
    ]);
    const profBy = new Map((profsRes.data || []).map((p) => [d9(p.phone), p]));
    const grow = (growRes.data || []).map((g) => ({ p: d9(g.phone), t: new Date(g.created_at).getTime() }));
    const leaving = new Set<string>([...hidden, ...noContact].map(String));
    const exclude = new Set<string>(excl.map((x) => d9(String(x))));
    const now = Date.now();

    const people: Person[] = [];
    for (const it of items) {
      const col = (id: string) => (it.column_values.find((c: { id: string }) => c.id === id)?.text || '').trim();
      const p9 = d9(col('contact_phone'));
      if (!p9 || exclude.has(p9)) continue;
      const prof = profBy.get(p9);
      const name = String(prof?.full_name || it.name).replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
      const dates = [col('date_mkn2e0s6'), prof?.subscription_started_at || ''].filter(Boolean).map((x) => new Date(x).getTime()).filter((x) => !isNaN(x));
      if (!dates.length) continue;
      const start = Math.min(...dates);
      const price = Number(col('numbers_mkn2nxdj')) || 0;
      const charged = price >= 200 || grow.some((g) => g.p === p9 && g.t >= start + 25 * DAY);
      const left = prof?.subscription_status === 'cancelled' || LEFT_GROUPS.includes(it.group?.title);
      const asked = (prof && leaving.has(prof.id)) || cq.some((c: { name: string }) => nameBlocked(name, [c.name]));
      let outcome: Outcome;
      if (charged) outcome = left ? 'paid_left' : asked ? 'paid_leaving' : 'paid_stay';
      else if (left) outcome = 'left_before';
      else if (now < start + 30 * DAY) outcome = asked ? 'trial_leaving' : 'trial';
      else outcome = 'pending';
      const day = Math.min(30, Math.floor((now - start) / DAY) + 1);
      const note = outcome === 'trial' || outcome === 'trial_leaving' ? `יום ${day} מתוך 30` : new Date(start).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });
      people.push({ name, start: new Date(start).toISOString(), outcome, note });
    }
    people.sort((a, b) => a.start.localeCompare(b.start));

    const n = (...o: Outcome[]) => people.filter((x) => o.includes(x.outcome)).length;
    const paid = n('paid_stay', 'paid_leaving', 'paid_left');
    const decided = paid + n('left_before');
    const stay = n('paid_stay');
    const first = people.length ? new Date(people[0].start).getTime() : now;
    const months = Math.max(1, (now - first) / (30 * DAY));
    const staying = people.filter((x) => x.outcome === 'paid_stay').map((x) => new Date(x.start).getTime() + 60 * DAY).filter((t) => t > now).sort((a, b) => a - b);

    const out = {
      people,
      totals: {
        signups: people.length, decided, paid, stay, paidLeaving: n('paid_leaving'), paidLeft: n('paid_left'), leftBefore: n('left_before'),
        trial: n('trial', 'trial_leaving'), trialLeaving: n('trial_leaving'), pending: n('pending'),
        perMonth: Math.round(people.length / months), revenueIn: paid * 400, mrrFromStay: stay * 400,
        nextSecondCharge: staying[0] ? new Date(staying[0]).toISOString() : null,
        since: new Date(first).toISOString(),
      },
    };
    await supabaseAdmin.from('admin_kv').upsert({ key: 'trial-stats-cache', value: JSON.stringify(out), updated_at: new Date().toISOString() });
    return NextResponse.json(out);
  } catch (e) {
    console.error('trial-stats', e);
    // מאנדיי לא זמין (למשל מכסה יומית) - מציגים את החישוב האחרון במקום ריק
    const { data: c } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'trial-stats-cache').maybeSingle();
    if (c?.value) return NextResponse.json(JSON.parse(c.value));
    return NextResponse.json({ error: 'לא הצלחנו לחשב את הנתונים - כדאי לנסות שוב' }, { status: 502 });
  }
}
