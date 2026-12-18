import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// "כמה זמן מנוי נשאר" (שירן 17.12: "כמה זמן הם מנויים, מה הממוצע שמנוי מבטל - כדי להבין כמה ליד עולה לנו
// וכמה זמן הוא נשאר"). מקור: כל מי שהיה אי פעם מנוי במאנדיי - קבוצת הסוחרים (פעילים) + נרשם וביטל + נרשם ביטל
// וביקש הסר, לפי "תאריך הרשמה", "תאריך ביטול", "עלות חודשית" ו"נרשם בזכות הטבה". הפעילים נספרים עד היום
// (עוד לא עזבו), ולכן "כמה זמן נשארים" מחושב בשיטת שרידות (קפלן-מאייר) ולא ממוצע פשוט של מי שעזב.
async function isAdmin(request: Request): Promise<boolean> {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return false;
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return false;
  const { data } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return data?.role === 'admin';
}

const MONTH = 30.44 * 864e5;
type Rec = { m: number; active: boolean; offer: string; price: number };
const offerOf = (t: string) => (/1 ש/.test(t) ? '₪1' : /50%/.test(t) ? '50% חודש ראשון' : /יומהולדת|יומולדת/.test(t) ? 'הטבת יומולדת' : /חודשיים/.test(t) ? 'חודשיים + מתנה' : 'מחיר מלא');

// שרידות: אחוז שעדיין מנויים אחרי t חודשים (הפעילים "נחתכים" ביום שלהם, לא נספרים כעוזבים)
function survival(rs: Rec[], horizon: number) {
  let s = 1; const out: number[] = [1];
  for (let t = 1; t <= horizon; t++) {
    const atRisk = rs.filter((r) => r.m >= t - 1);
    const ev = atRisk.filter((r) => !r.active && r.m < t).length;
    if (atRisk.length) s *= 1 - ev / atRisk.length;
    out.push(s);
  }
  return out;
}

export async function GET(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  try {
    if (new URL(request.url).searchParams.get('fresh') !== '1') {
      const { data: c } = await supabaseAdmin.from('admin_kv').select('value, updated_at').eq('key', 'retention-stats-cache').maybeSingle();
      if (c?.value && Date.now() - new Date(c.updated_at).getTime() < 6 * 3600e3) return NextResponse.json(JSON.parse(c.value));
    }
    const token = process.env.MONDAY_API_TOKEN;
    if (!token) return NextResponse.json({ error: 'מאנדיי לא מחובר' }, { status: 502 });
    const q = `query { boards (ids: [1815901970]) { groups (ids: ["new_group95562", "group_mknpf333", "group_mm0w4x7"]) { id items_page (limit: 500) { items { column_values (ids: ["date_mkn2e0s6", "timerange_mknswqs0", "numbers_mkn2nxdj", "color_mkv7fdjh"]) { id text } } } } } }`;
    const res = await fetch('https://api.monday.com/v2', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: token }, body: JSON.stringify({ query: q }) });
    const j = await res.json();
    if (!res.ok || j.errors) return NextResponse.json({ error: JSON.stringify(j.errors || '').includes('DAILY_LIMIT') ? 'המכסה היומית של מאנדיי נגמרה - הנתונים יחזרו בלילה' : 'לא הצלחנו לקרוא ממאנדיי' }, { status: 502 });

    const now = Date.now();
    const recs: Rec[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const g of j.data.boards[0].groups as any[]) {
      for (const it of g.items_page.items) {
        const col = (id: string) => (it.column_values.find((c: { id: string }) => c.id === id)?.text || '').trim();
        const join = new Date(col('date_mkn2e0s6')).getTime();
        if (isNaN(join)) continue;
        const active = g.id === 'new_group95562';
        const end = active ? now : new Date(col('timerange_mknswqs0').split(' - ')[0]).getTime();
        if (isNaN(end) || end < join) continue;
        const price = Number(col('numbers_mkn2nxdj')) || 0;
        recs.push({ m: (end - join) / MONTH, active, offer: offerOf(col('color_mkv7fdjh')), price: price >= 200 && price <= 500 ? price : 400 });
      }
    }
    const left = recs.filter((r) => !r.active).map((r) => r.m).sort((a, b) => a - b);
    const surv = survival(recs, 36);
    const lifeMonths = surv.slice(1).reduce((a, b) => a + b, 0) + 0.5; // ממוצע חיים (עד 3 שנים)
    const avgPrice = Math.round(recs.filter((r) => r.active).reduce((a, r) => a + r.price, 0) / Math.max(1, recs.filter((r) => r.active).length));
    const ltv = Math.round(lifeMonths * avgPrice / 50) * 50;
    const buckets = [
      { l: 'פחות מחודש', a: 0, b: 1 }, { l: '1-2 חודשים', a: 1, b: 2 }, { l: '2-3 חודשים', a: 2, b: 3 },
      { l: '3-6 חודשים', a: 3, b: 6 }, { l: '6-12 חודשים', a: 6, b: 12 }, { l: 'יותר משנה', a: 12, b: 999 },
    ].map((x) => ({ label: x.l, n: left.filter((m) => m >= x.a && m < x.b).length }));
    const offers = ['מחיר מלא', '50% חודש ראשון', 'הטבת יומולדת', 'חודשיים + מתנה', '₪1'].map((o) => {
      const rs = recs.filter((r) => r.offer === o);
      const s = survival(rs, 6);
      const l = rs.filter((r) => !r.active);
      return { offer: o, n: rs.length, active: rs.length - l.length, after3: Math.round(s[3] * 100), avgLeft: l.length ? Math.round((l.reduce((a, r) => a + r.m, 0) / l.length) * 10) / 10 : null, young: rs.filter((r) => r.m < 3).length > rs.length / 2 };
    }).filter((o) => o.n > 0);
    const { data: cpl } = await supabaseAdmin.from('admin_kv').select('value, updated_at').eq('key', 'cost_per_lead').maybeSingle();
    const costPerLead = cpl?.value && /^\d+(\.\d+)?$/.test(cpl.value) ? Number(cpl.value) : null;

    const out = {
      total: recs.length, active: recs.filter((r) => r.active).length, left: left.length,
      lifeMonths: Math.round(lifeMonths * 10) / 10,
      medianLeftMonths: left.length ? Math.round(left[Math.floor(left.length / 2)] * 10) / 10 : null,
      avgLeftMonths: left.length ? Math.round((left.reduce((a, b) => a + b, 0) / left.length) * 10) / 10 : null,
      avgPrice, ltv, maxCostPerMember: Math.round(ltv / 3 / 50) * 50, costPerLead,
      costPerLeadAt: cpl?.updated_at || null, costPerLeadTarget: 15,
      curve: surv.slice(0, 13).map((s, t) => ({ month: t, pct: Math.round(s * 100) })),
      buckets, offers,
    };
    await supabaseAdmin.from('admin_kv').upsert({ key: 'retention-stats-cache', value: JSON.stringify(out), updated_at: new Date().toISOString() });
    return NextResponse.json(out);
  } catch (e) {
    console.error('retention-stats', e);
    return NextResponse.json({ error: 'לא הצלחנו לחשב - כדאי לנסות שוב' }, { status: 502 });
  }
}
