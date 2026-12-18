// "שלב במשפך" במאנדיי (תוכנית 30 יום, שירן אישרה 18.12.2026): עמודה אחת שמתמלאת לבד כל בוקר, כדי ששירן
// לא תצטרך למיין קבוצות. השלבים: 1 ליד חדש · 2 קיבל הודעה ראשונה · 3 פעיל באתר (התראות/מייל) · 4 חודש ב-₪1 ·
// 5 משלם ₪400 · בצד: עזב / לא בתהליך / הסר - לא פונים. לא מזיז קבוצות ולא נוגע בשום עמודה אחרת.
// הערוץ בווטסאפ לא שלב (אי אפשר לדעת מי עוקב) - ושום דבר כאן לא קשור לווטסאפ.
import { supabaseAdmin } from '@/lib/instantLogin';
import { normalizePhone, normalizeEmail } from '@/lib/webPush';

const BOARD = '1815901970';
const STAGE_COL = 'color_mma5hpmb';
const L = {
  lead: '1. ליד חדש',
  messaged: '2. קיבל הודעה ראשונה',
  active: '3. פעיל באתר',
  trial: '4. חודש ב-₪1',
  paying: '5. משלם ₪400',
  left: 'עזב',
  out: 'לא בתהליך',
  remove: 'הסר - לא פונים',
} as const;
const REMOVE_GROUPS = new Set(['group_mkp6ahax', 'group_mm0w4x7']);
const OUT_GROUPS = new Set(['group_mkp6khf3', 'group_mkp5k90f', 'group_mkpd3pd3', 'group_mm8gemg1']);
const SUBSCRIBERS = 'new_group95562';
const LEFT_GROUP = 'group_mknpf333';
const MESSAGED_STATUSES = new Set(['נשלח ברוכים הבאים', 'יצרתי קשר פעם 2', 'לא ענה כמה פעמים']);

type Item = { id: string; group: { id: string }; column_values: { id: string; text: string | null }[] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function monday(token: string, query: string, variables: Record<string, unknown> = {}) {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token, 'API-Version': '2024-10' },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  });
  const json = await res.json();
  if (json?.errors) throw new Error('monday: ' + JSON.stringify(json.errors).slice(0, 300));
  return json.data;
}

export async function syncFunnelStages(): Promise<{ checked: number; changed: number; counts: Record<string, number> }> {
  const token = process.env.MONDAY_API_TOKEN;
  if (!token) throw new Error('MONDAY_API_TOKEN חסר');

  // מי פעיל באתר: התראות פוש פעילות (לפי טלפון, או טלפון של הפרופיל) או הרשמה למיילים (לא הוסר)
  const [{ data: pushes }, { data: emails }, { data: profs }] = await Promise.all([
    supabaseAdmin.from('push_subscriptions').select('user_id, phone').is('invalid_at', null),
    supabaseAdmin.from('free_alert_emails').select('email').is('unsubscribed_at', null),
    supabaseAdmin.from('profiles').select('id, phone'),
  ]);
  const profPhone = new Map((profs || []).map((p) => [p.id as string, normalizePhone(p.phone as string)]));
  const activePhones = new Set<string>();
  for (const p of pushes || []) {
    const ph = normalizePhone(p.phone as string) || (p.user_id ? profPhone.get(p.user_id as string) || '' : '');
    if (ph) activePhones.add(ph);
  }
  const activeEmails = new Set((emails || []).map((e) => normalizeEmail(e.email as string)).filter(Boolean));

  const cols = ['status', 'contact_phone', 'contact_email', 'date_mm0c2z84', 'numbers_mkn2nxdj', STAGE_COL];
  const items: Item[] = [];
  let cursor: string | null = null;
  do {
    const q = cursor
      ? `query ($c: String!, $cols: [String!]) { next_items_page (limit: 500, cursor: $c) { cursor items { id group { id } column_values (ids: $cols) { id text } } } }`
      : `query ($b: [ID!], $cols: [String!]) { boards (ids: $b) { items_page (limit: 500) { cursor items { id group { id } column_values (ids: $cols) { id text } } } } }`;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d: any = await monday(token, q, cursor ? { c: cursor, cols } : { b: [BOARD], cols });
    const page: { cursor: string | null; items: Item[] } = cursor ? d.next_items_page : d.boards[0].items_page;
    items.push(...page.items);
    cursor = page.cursor;
  } while (cursor);

  const counts: Record<string, number> = {};
  const changes: { id: string; label: string }[] = [];
  for (const it of items) {
    const col = (id: string) => (it.column_values.find((c) => c.id === id)?.text || '').trim();
    const g = it.group?.id;
    let stage: string;
    if (REMOVE_GROUPS.has(g) || col('status') === 'הסר') stage = L.remove;
    else if (OUT_GROUPS.has(g)) stage = L.out;
    else if (g === LEFT_GROUP) stage = L.left;
    else if (g === SUBSCRIBERS) stage = Number(col('numbers_mkn2nxdj')) >= 200 ? L.paying : L.trial;
    else if (activePhones.has(normalizePhone(col('contact_phone'))) || activeEmails.has(normalizeEmail(col('contact_email')))) stage = L.active;
    else if (MESSAGED_STATUSES.has(col('status')) || /^\d{4}-\d{2}-\d{2}/.test(col('date_mm0c2z84'))) stage = L.messaged;
    else stage = L.lead;
    counts[stage] = (counts[stage] || 0) + 1;
    if (col(STAGE_COL) !== stage) changes.push({ id: it.id, label: stage });
  }

  // עדכון רק של מה שהשתנה, 25 כרטיסים בכל קריאה
  for (let i = 0; i < changes.length; i += 25) {
    const chunk = changes.slice(i, i + 25);
    const body = chunk.map((c, j) => `m${j}: change_column_value (board_id: ${BOARD}, item_id: ${c.id}, column_id: "${STAGE_COL}", value: ${JSON.stringify(JSON.stringify({ label: c.label }))}) { id }`).join('\n');
    await monday(token, `mutation {\n${body}\n}`);
  }
  return { checked: items.length, changed: changes.length, counts };
}
