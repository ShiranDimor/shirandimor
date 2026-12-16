import { supabaseAdmin } from '@/lib/instantLogin';

// 16.12: מכסת הקריאות היומית של מאנדיי נגמרה שוב ב-16:36 וחסמה את לוחות הניהול ואת הלידים מהאתר.
// הסיבה העיקרית: בדיקות "האם איש הקשר הזה כבר במאנדיי" (סיווג ליד חדש, דור, מעקב אירועים באתר, חיפוש
// כרטיס כפול) עברו כל פעם מחדש על כל הלוח - עשרות קריאות לכל בדיקה. במקום זה: תמונת מצב אחת של כל
// אנשי הקשר בלוח, נשמרת באתר (admin_kv) ומתרעננת לכל היותר פעם בשעה. כשהמכסה נגמרת - ממשיכים
// לעבוד מהתמונה האחרונה (גם אם ישנה) במקום להיכשל.

const KV_KEY = 'monday-contacts-cache';
const TTL_MS = 60 * 60_000;

const SUBSCRIBER_GROUP_NAME = 'קבוצת סוחרים';
const UPDATES_GROUP_NAME = 'קבוצת עדכונים';
const TRIAL_GROUP_NAME = 'בעדכונים ובימי ניסיון';
const LEAD_GROUP_NAME = 'לידים חדשים';
const PUSH_ACTIVATED_COLUMN_TITLE = 'הוריד את האתר';

// [מזהה פריט, שם, מזהה קבוצה, נייד (9 ספרות), מייל, ערך עמודת "הוריד את האתר"]
export type CachedItem = [string, string, string, string, string, string];

export type MondayContactSnapshot = {
  fetchedAt: string;
  groups: { subscriber?: string; updates?: string; trial?: string; lead?: string };
  items: CachedItem[];
};

let memo: MondayContactSnapshot | null = null;

function phone9(raw: string | null | undefined) {
  return (raw || '').replace(/\D/g, '').slice(-9);
}

async function monday(query: string, variables: Record<string, unknown>) {
  const token = process.env.MONDAY_API_TOKEN;
  if (!token) throw new Error('MONDAY_API_TOKEN חסר');
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || json.errors) throw new Error(`Monday API error (${res.status}): ${JSON.stringify(json?.errors || json).slice(0, 300)}`);
  return json.data;
}

async function fetchSnapshot(): Promise<MondayContactSnapshot> {
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!boardId) throw new Error('MONDAY_BOARD_ID חסר');
  const schema = await monday(`query ($b: ID!) { boards (ids: [$b]) { columns { id title type } groups { id title } } }`, { b: boardId });
  const board = schema?.boards?.[0];
  const columns: { id: string; title: string; type: string }[] = board?.columns || [];
  const groupList: { id: string; title: string }[] = board?.groups || [];
  const gid = (t: string) => groupList.find((g) => g.title === t)?.id;
  const phoneCol = columns.find((c) => c.type === 'phone')?.id;
  const emailCol = columns.find((c) => c.type === 'email')?.id;
  const pushCol = columns.find((c) => c.title === PUSH_ACTIVATED_COLUMN_TITLE)?.id;
  const colIds = [phoneCol, emailCol, pushCol].filter(Boolean) as string[];

  type Raw = { id: string; name: string; group: { id: string } | null; column_values: { id: string; text: string | null }[] };
  const items: CachedItem[] = [];
  const push = (list: Raw[]) => {
    for (const it of list) {
      const v = (id?: string) => (id ? it.column_values.find((c) => c.id === id)?.text || '' : '');
      items.push([String(it.id), it.name || '', it.group?.id || '', phone9(v(phoneCol)), v(emailCol).trim().toLowerCase(), v(pushCol)]);
    }
  };
  const fields = `cursor items { id name group { id } column_values (ids: $cols) { id text } }`;
  const first = await monday(`query ($b: ID!, $cols: [String!]) { boards (ids: [$b]) { items_page (limit: 500) { ${fields} } } }`, { b: boardId, cols: colIds });
  let page = first?.boards?.[0]?.items_page;
  push(page?.items || []);
  while (page?.cursor) {
    const nx = await monday(`query ($c: String!, $cols: [String!]) { next_items_page (limit: 500, cursor: $c) { ${fields} } }`, { c: page.cursor, cols: colIds });
    page = nx?.next_items_page;
    push(page?.items || []);
  }

  return {
    fetchedAt: new Date().toISOString(),
    groups: { subscriber: gid(SUBSCRIBER_GROUP_NAME), updates: gid(UPDATES_GROUP_NAME), trial: gid(TRIAL_GROUP_NAME), lead: gid(LEAD_GROUP_NAME) },
    items,
  };
}

async function readStored(): Promise<MondayContactSnapshot | null> {
  const { data } = await supabaseAdmin.from('admin_kv').select('value').eq('key', KV_KEY).maybeSingle();
  if (!data?.value) return null;
  try { return JSON.parse(data.value) as MondayContactSnapshot; } catch { return null; }
}

async function store(s: MondayContactSnapshot) {
  memo = s;
  await supabaseAdmin.from('admin_kv').upsert({ key: KV_KEY, value: JSON.stringify(s), updated_at: new Date().toISOString() }).then(() => {}, () => {});
}

const fresh = (s: MondayContactSnapshot | null) => !!s && Date.now() - new Date(s.fetchedAt).getTime() < TTL_MS;

// תמונת המצב: מהזיכרון, מהאתר, ורק אם עברה שעה - ממאנדיי. אם מאנדיי נכשל (מכסה) - התמונה האחרונה שיש
export async function getMondayContacts(): Promise<MondayContactSnapshot | null> {
  if (fresh(memo)) return memo;
  const stored = await readStored().catch(() => null);
  if (fresh(stored)) { memo = stored; return stored; }
  try {
    const s = await fetchSnapshot();
    await store(s);
    return s;
  } catch (e) {
    console.error('מאנדיי: רענון תמונת אנשי הקשר נכשל - ממשיכים מהתמונה האחרונה', e);
    return stored || memo;
  }
}

export function findCachedContact(s: MondayContactSnapshot, phone: string | null | undefined, email: string | null | undefined, groupIds?: (string | undefined)[]): CachedItem | null {
  const p = phone ? phone9(phone) : '';
  const e = (email || '').trim().toLowerCase();
  if (p.length !== 9 && !e) return null;
  const allowed = groupIds ? new Set(groupIds.filter(Boolean) as string[]) : null;
  return s.items.find((it) => (!allowed || allowed.has(it[2])) && ((p.length === 9 && it[3] === p) || (!!e && it[4] === e))) || null;
}

// אחרי שנוצר כרטיס חדש - מוסיפים אותו לתמונה מיד, כדי שהרשמה חוזרת באותה שעה לא תפתח כרטיס כפול
export async function addToMondayContacts(item: { id: string; name: string; groupId: string; phone: string; email?: string | null }) {
  const s = memo || (await readStored().catch(() => null));
  if (!s) return;
  s.items.push([String(item.id), item.name, item.groupId, phone9(item.phone), (item.email || '').trim().toLowerCase(), '']);
  await store(s);
}
