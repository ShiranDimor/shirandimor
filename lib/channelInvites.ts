// הזמנות לערוץ הווטסאפ (שירן 16.12.2026): "אני רוצה לשלוח הזמנה לערוץ... במנות של 30... שזה יעודכן במאנדיי".
// ווטסאפ: שירן שולחת את ההזמנות בעצמה מהטלפון - כאן רק הרשימה, החלוקה למנות, והסימון "שלחתי" שמתעדכן
// במאנדיי (עמודת התאריך "הוזמן לערוץ"). שום חיבור לווטסאפ.
// מי ברשימה: 6 הקבוצות המותרות במאנדיי. בחוץ: 4 הקבוצות האסורות (גם אם אותו נייד מופיע בקבוצה מותרת),
// סטטוס "הסר", אנשי קשר חסומים, והניידים של שירן. הסדר: לפי האלף-בית, כמו אנשי הקשר בטלפון.
import { supabaseAdmin } from '@/lib/instantLogin';

const BOARD = process.env.MONDAY_BOARD_ID || '1815901970';
export const INVITE_COL = 'date_mma3a5t2';
const ALLOWED: { id: string; name: string }[] = [
  { id: 'group_mm97ev9a', name: 'בווטאפ אבל לא מנוי' },
  { id: 'group_mkt2qgws', name: 'קבוצת עדכונים' },
  { id: 'new_group95562', name: 'קבוצת סוחרים' },
  { id: 'group_mkyp6tm7', name: 'לידים חדשים' },
  { id: 'group_mknpf333', name: 'נרשם וביטל' },
  { id: 'group_mkp6khf3', name: 'לידים לא רלוונטים' },
];
const FORBIDDEN = ['group_mkp6ahax', 'group_mm0w4x7', 'group_mkpd3pd3', 'group_mkp5k90f'];
const SHIRAN = new Set(['529115377', '547167419']);
const PER_BATCH = 30;

async function monday<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: process.env.MONDAY_API_TOKEN || '' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`Monday: ${JSON.stringify(json.errors || json).slice(0, 300)}`);
  return json.data as T;
}

type Item = { id: string; name: string; created_at: string; column_values: { id: string; text: string | null }[] };

async function groupItems(group: string): Promise<Item[]> {
  const out: Item[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const first: any = await monday(`query ($b: [ID!], $g: [String!]) { boards (ids: $b) { groups (ids: $g) { items_page (limit: 500) { cursor items { id name created_at column_values (ids: ["contact_phone","status"]) { id text } } } } } }`, { b: [BOARD], g: [group] });
  let page = first?.boards?.[0]?.groups?.[0]?.items_page;
  while (page) {
    out.push(...(page.items || []));
    if (!page.cursor) break;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nx: any = await monday(`query ($c: String!) { next_items_page (limit: 500, cursor: $c) { cursor items { id name created_at column_values (ids: ["contact_phone","status"]) { id text } } } }`, { c: page.cursor });
    page = nx?.next_items_page;
  }
  return out;
}

const d9 = (s: string | null | undefined) => (s || '').replace(/\D/g, '').slice(-9);
const col = (it: Item, id: string) => it.column_values.find((c) => c.id === id)?.text || '';

// מוסיף לטבלה אנשי קשר חדשים מהקבוצות המותרות (בסוף התור, כדי שהמנות הקיימות לא יזוזו)
export async function syncInvites() {
  const blocked = new Set<string>(SHIRAN);
  for (const g of FORBIDDEN) for (const it of await groupItems(g)) { const p = d9(col(it, 'contact_phone')); if (p) blocked.add(p); }
  const { data: bc } = await supabaseAdmin.from('blocked_contacts').select('phone_normalized');
  for (const b of bc || []) { const p = d9((b as { phone_normalized: string | null }).phone_normalized); if (p) blocked.add(p); }

  const existing: { phone: string; pos: number; monday_item_id: string | null }[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data: page } = await supabaseAdmin.from('channel_invites').select('phone, pos, monday_item_id').order('pos').range(from, from + 999);
    if (!page?.length) break;
    existing.push(...(page as typeof existing));
    if (page.length < 1000) break;
  }
  const have = new Map((existing || []).map((r: { phone: string; pos: number; monday_item_id: string | null }) => [d9(r.phone), r]));
  let pos = Math.max(0, ...(existing || []).map((r: { pos: number }) => r.pos));
  const add: { batch: number; pos: number; name: string; phone: string; monday_group: string; monday_item_id: string }[] = [];
  const fillIds: { phone: string; id: string }[] = [];
  const seen = new Set<string>();
  // שירן 16.12: "שיסודר לפי הסדר של אנשי הקשר בטלפון" - לפי האלף-בית של השם (כמו ברשימת אנשי הקשר וברשימת
  // ההזמנה בווטסאפ). אם אותו נייד בכמה קבוצות - נשמרת הקבוצה החמה יותר (הסדר של ALLOWED)
  const fresh: { name: string; phone: string; group: string; id: string }[] = [];
  for (const g of ALLOWED) {
    for (const it of await groupItems(g.id)) {
      const p = d9(col(it, 'contact_phone'));
      if (!/^5\d{8}$/.test(p) || blocked.has(p) || seen.has(p)) continue;
      if (/הסר/.test(col(it, 'status'))) continue;
      seen.add(p);
      const ex = have.get(p);
      if (ex) { if (!ex.monday_item_id) fillIds.push({ phone: ex.phone as string, id: it.id }); continue; }
      fresh.push({ name: it.name.replace(/\s+/g, ' ').trim(), phone: '0' + p, group: g.name, id: it.id });
    }
  }
  fresh.sort((a, b) => a.name.localeCompare(b.name, 'he'));
  for (const f of fresh) {
    pos += 1;
    add.push({ batch: Math.ceil(pos / PER_BATCH), pos, name: f.name, phone: f.phone, monday_group: f.group, monday_item_id: f.id });
  }
  if (add.length) await supabaseAdmin.from('channel_invites').insert(add);
  for (const f of fillIds) await supabaseAdmin.from('channel_invites').update({ monday_item_id: f.id }).eq('phone', f.phone);
  return { added: add.length, total: pos };
}

// "שלחתי את המנה" - מסמן בטבלה ובמאנדיי (תאריך היום בעמודה "הוזמן לערוץ")
export async function markBatch(batch: number, undo = false) {
  const now = new Date();
  const { data: rows } = await supabaseAdmin.from('channel_invites').select('id, monday_item_id').eq('batch', batch);
  await supabaseAdmin.from('channel_invites').update({ sent_at: undo ? null : now.toISOString() }).eq('batch', batch);
  const date = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  let synced = 0;
  for (const r of rows || []) {
    const id = (r as { monday_item_id: string | null }).monday_item_id;
    if (!id) continue;
    try {
      await monday(`mutation ($b: ID!, $i: ID!, $v: JSON!) { change_column_value (board_id: $b, item_id: $i, column_id: "${INVITE_COL}", value: $v) { id } }`, { b: BOARD, i: id, v: JSON.stringify(undo ? {} : { date }) });
      synced++;
    } catch (e) { console.error('channel invite monday', id, e); }
  }
  await supabaseAdmin.from('channel_invites').update({ monday_synced_at: undo ? null : now.toISOString() }).eq('batch', batch);
  return { count: rows?.length || 0, synced };
}

// סימון אדם אחד (שירן 16.12: "שלחתי ל-10 מתוך המנה") - גם בטבלה וגם במאנדיי
export async function markOne(pos: number, undo = false) {
  const now = new Date();
  const { data: r } = await supabaseAdmin.from('channel_invites').select('monday_item_id').eq('pos', pos).maybeSingle();
  await supabaseAdmin.from('channel_invites').update({ sent_at: undo ? null : now.toISOString() }).eq('pos', pos);
  const id = (r as { monday_item_id: string | null } | null)?.monday_item_id;
  if (id) {
    const date = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    // מסמנים "סונכרן" רק אם מאנדיי באמת קיבל (16.12: המכסה היומית נגמרה) - אחרת syncPendingInvites משלים אחר כך
    const ok = await monday(`mutation ($b: ID!, $i: ID!, $v: JSON!) { change_column_value (board_id: $b, item_id: $i, column_id: "${INVITE_COL}", value: $v) { id } }`, { b: BOARD, i: id, v: JSON.stringify(undo ? {} : { date }) }).then(() => true, (e) => { console.error('channel invite monday', id, e); return false; });
    if (ok || undo) await supabaseAdmin.from('channel_invites').update({ monday_synced_at: ok && !undo ? now.toISOString() : null }).eq('pos', pos);
  }
  return { ok: true };
}

// הזמנות שסומנו באתר אבל לא הגיעו למאנדיי - עד 20 בריצה (נקרא מהקרון השעתי)
export async function syncPendingInvites() {
  const { data: rows } = await supabaseAdmin.from('channel_invites').select('pos, monday_item_id, sent_at').not('sent_at', 'is', null).is('monday_synced_at', null).not('monday_item_id', 'is', null).limit(20);
  let done = 0;
  for (const r of (rows || []) as { pos: number; monday_item_id: string; sent_at: string }[]) {
    const date = new Date(r.sent_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    const ok = await monday(`mutation ($b: ID!, $i: ID!, $v: JSON!) { change_column_value (board_id: $b, item_id: $i, column_id: "${INVITE_COL}", value: $v) { id } }`, { b: BOARD, i: r.monday_item_id, v: JSON.stringify({ date }) }).then(() => true, () => false);
    if (!ok) break;
    await supabaseAdmin.from('channel_invites').update({ monday_synced_at: new Date().toISOString() }).eq('pos', r.pos);
    done++;
  }
  return { pending: (rows || []).length, done };
}
