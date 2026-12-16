// "פנייה אישית" בלוח הבקרה (שירן 7.12: "תבנה מה שצריך כדי שנגיע ליעד"): כל יום רשימה של ~15 אנשים
// שכבר מכירים את שירן - קבוצת הווטסאפ בלי מנוי, מי שהיה מנוי וביטל, קבוצת עדכונים - עם הודעה אישית מוכנה
// וכפתור wa.me. שירן שולחת בעצמה; שום דבר לא מחובר לווטסאפ. למה: בנובמבר 7 מתוך 15 ההצטרפויות ב-₪1
// היו אנשים ותיקים שקיבלו פנייה אישית. המטרה: ₪1 עד 31.12, ולמי שעוד לא - התראות בחינם (משימת ה-50).
// הודעה אחת לכל אדם; מ-27.12 תזכורת "ימים אחרונים" אחת למי שלא ענה. הלוח לא מעביר קבוצות.
// לעולם לא: קבוצות ההסר / סטטוס הסר, חסומים, מנויים פעילים, מי שכבר ניצל את ה-₪1 פעמיים, כרטיסי ניסיון,
// ומי ששירן כתבה לו ב-14 הימים האחרונים ("שלחתי ווטסאפ" במאנדיי או הודעה מהלידים החדשים).
import { supabaseAdmin } from '@/lib/instantLogin';

// שירן 15.12 ("קריטי"): אף אחד מ-4 הקבוצות האלה לא נכנס לשום רשימה - גם אם יש לו כרטיס בקבוצה מותרת
const REMOVE_GROUPS = ['group_mkp6ahax', 'group_mm0w4x7', 'group_mkpd3pd3', 'group_mkp5k90f'];
const SENT_COL = 'date_mm0c2z84';
const STATUS_COL = 'status';

export type Segment = 'wa' | 'back' | 'updates' | 'invited';
// סדר עדיפות: הכי חמים קודם
const SEGMENTS: { seg: Segment; group: string }[] = [
  { seg: 'wa', group: 'group_mm97ev9a' }, // בווטאפ אבל לא מנוי
  { seg: 'back', group: 'group_mknpf333' }, // נרשם וביטל
  { seg: 'updates', group: 'group_mkt2qgws' }, // קבוצת עדכונים
  { seg: 'invited', group: 'group_mm9b367q' }, // נמצאים בעדכונים ונשלחה הזמנה לקבוצה שוב
];
export const DAILY = 20; // שירן 16.12: 20 ביום (פוש של שבועיים עד 31.12)
const OFFER_END = new Date('2026-12-31T22:00:00Z'); // סוף 31.12 שעון ישראל
const LAST_DAYS_FROM = new Date('2026-12-26T22:00:00Z'); // מ-27.12: תזכורת אחרונה
const DAY = 24 * 3600 * 1000;

export type WarmPerson = {
  id: string;
  name: string;
  firstName: string;
  phone: string; // 9725XXXXXXXX
  segment: Segment;
  kind: 'first' | 'last_days';
  onPush: boolean;
  why: string; // למה הוא חם - מוצג כתגית
  score: number;
  wasMember: boolean; // היה מנוי (לפי האתר, שם הכרטיס או קבוצת "נרשם וביטל")
  cancelledAt: string | null; // מתי עזב, לפי האתר
  lastContact: string | null; // מתי שירן כתבה לו לאחרונה ("שלחתי ווטסאפ" במאנדיי) - מי שכתבה לו לאחרונה מופיע בסוף
};

type MondayItem = { id: string; name: string; created_at?: string; group: { id: string }; column_values: { id: string; text: string | null }[] };

async function monday<T>(query: string, variables: Record<string, unknown>): Promise<T | null> {
  const token = process.env.MONDAY_API_TOKEN;
  if (!token) return null;
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token, 'API-Version': '2024-10' },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  if (!json || json.errors) throw new Error('monday: ' + JSON.stringify(json?.errors || 'no response').slice(0, 300));
  return json.data as T;
}

const d9 = (raw: string | null | undefined) => (raw || '').replace(/\D/g, '').slice(-9);
const col = (it: MondayItem, id: string) => (it.column_values.find((c) => c.id === id)?.text || '').trim();

async function items(boardId: string, groups: string[]): Promise<MondayItem[]> {
  const data = await monday<{ boards: { groups: { id: string; items_page: { items: Omit<MondayItem, 'group'>[] } }[] }[] }>(
    `query ($board: [ID!], $groups: [String!]) {
      boards (ids: $board) { groups (ids: $groups) { id items_page (limit: 500) { items { id name created_at column_values (ids: ["contact_phone","status","date_mm0c2z84","date_mm9jt3k7"]) { id text } } } } }
    }`,
    { board: [boardId], groups },
  );
  const out: MondayItem[] = [];
  for (const g of data?.boards?.[0]?.groups || []) for (const it of g.items_page.items) out.push({ ...it, group: { id: g.id } });
  return out;
}

export type Skipped = Record<string, number>;
export async function listWarm(): Promise<{ people: WarmPerson[]; sentToday: number; poolLeft: number; offerOver: boolean; total: number; skipped: Skipped; skippedNames: Record<string, string[]>; skippedIds: Record<string, string[]> }> {
  const boardId = process.env.MONDAY_BOARD_ID;
  const now = Date.now();
  if (!boardId || now > OFFER_END.getTime()) return { people: [], sentToday: 0, poolLeft: 0, offerOver: now > OFFER_END.getTime(), total: 0, skipped: {}, skippedNames: {}, skippedIds: {} };

  const [all, removed, profilesRes, pushRes, blockedRes, touchesRes, warmRes] = await Promise.all([
    items(boardId, SEGMENTS.map((s) => s.group)),
    items(boardId, REMOVE_GROUPS),
    supabaseAdmin.from('profiles').select('phone, role, subscription_status, winback_trial_used_at, subscription_started_at, subscription_cancelled_at, monthly_price'),
    supabaseAdmin.from('push_subscriptions').select('phone').is('invalid_at', null).not('phone', 'is', null),
    supabaseAdmin.from('blocked_contacts').select('phone_normalized'),
    supabaseAdmin.from('new_lead_touches').select('monday_item_id, last_sent_at'),
    supabaseAdmin.from('warm_outreach').select('monday_item_id, sent_at, followup_at, replied_at'),
  ]);

  const blocked = new Map<string, string>();
  for (const it of removed) { const p = d9(col(it, 'contact_phone')); if (p) blocked.set(p, 'גם בקבוצת הסר'); }
  for (const b of blockedRes.data || []) { const p = d9((b as { phone_normalized: string | null }).phone_normalized); if (p && !blocked.has(p)) blocked.set(p, 'חסום'); }
  // מי שהיה מנוי בפועל באתר (שירן 8.12: יוסי ביטל ב-20.11 וקיבל הודעה של "יש לך מקום בקבוצה") -
  // לפי האתר, לא רק לפי שם הכרטיס/קבוצה במאנדיי
  const formerMembers = new Map<string, string>();
  for (const p of profilesRes.data || []) {
    const r = p as { phone: string | null; role: string; subscription_status: string | null; winback_trial_used_at: string | null; subscription_started_at: string | null; subscription_cancelled_at: string | null; monthly_price: number | null };
    const ph = d9(r.phone);
    if (!ph) continue;
    if (r.subscription_started_at && !['active', 'trial', 'cancelling'].includes(r.subscription_status || '')) formerMembers.set(ph, r.subscription_cancelled_at || r.subscription_started_at);
    // מנוי פעיל/אדמין - לא פונים; מי שכבר חזר ב-₪1 פעם שנייה - ההצעה לא תקפה לו
    if (blocked.has(ph)) continue;
    if (r.role === 'admin' || ['active', 'trial', 'cancelling'].includes(r.subscription_status || '')) blocked.set(ph, 'מנוי פעיל באתר');
    else if (r.winback_trial_used_at) blocked.set(ph, 'כבר חזר ב-₪1 פעם שנייה');
  }
  const onPush = new Set<string>();
  for (const r of pushRes.data || []) { const p = d9((r as { phone: string | null }).phone); if (p) onPush.add(p); }
  const recentTouch = new Set<string>();
  for (const t of touchesRes.data || []) {
    const r = t as { monday_item_id: string; last_sent_at: string | null };
    if (r.last_sent_at && now - new Date(r.last_sent_at).getTime() < 14 * DAY) recentTouch.add(String(r.monday_item_id));
  }
  const warm = new Map((warmRes.data || []).map((w) => [String(w.monday_item_id), w as { sent_at: string | null; followup_at: string | null; replied_at: string | null }]));

  const todayIL = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  let sentToday = 0;
  for (const w of warm.values()) {
    for (const t of [w.sent_at, w.followup_at]) if (t && new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) === todayIL) sentToday++;
  }

  const segOf = new Map(SEGMENTS.map((s) => [s.group, s.seg]));
  const order: Segment[] = SEGMENTS.map((s) => s.seg);
  const seen = new Set<string>();
  const people: WarmPerson[] = [];
  const skipped: Skipped = {};
  const skippedNames: Record<string, string[]> = {};
  const skippedIds: Record<string, string[]> = {};
  const skip = (why: string, it: MondayItem) => { skipped[why] = (skipped[why] || 0) + 1; (skippedNames[why] ||= []).push(it.name); (skippedIds[why] ||= []).push(it.id); };
  for (const it of all) {
    const p9 = d9(col(it, 'contact_phone'));
    if (!/^5\d{8}$/.test(p9) || /(\d)\1{6}$/.test(p9)) { skip('אין מספר נייד תקין במאנדיי', it); continue; }
    if (/ניסיון|בדיקה|test/i.test(it.name)) { skip('כרטיס ניסיון', it); continue; }
    if (blocked.has(p9)) { skip(blocked.get(p9)!, it); continue; }
    if (seen.has(p9)) { skip('אותו מספר מופיע פעמיים', it); continue; }
    seen.add(p9);
    if (col(it, STATUS_COL) === 'הסר') { skip('מסומן הסר', it); continue; }
    const sentCol = col(it, SENT_COL);
    const w = warm.get(it.id);
    if (w?.replied_at) { skip('ענה כבר / סומן', it); continue; }
    let kind: WarmPerson['kind'];
    if (!w?.sent_at) {
      kind = 'first';
    } else if (!w.followup_at && now >= LAST_DAYS_FROM.getTime() && now - new Date(w.sent_at).getTime() >= 5 * DAY) {
      kind = 'last_days';
    } else { skip('כבר קיבל את ההודעה', it); continue; }
    const name = it.name.replace(/\(.*?\)/g, '').replace(/\|.*$/, '').trim();
    const segment = segOf.get(it.group.id) || 'updates';
    // מי הכי חם (שירן 7.12: "מי שהכי חם והכי נכון להתחיל איתם"): התחיל לשלם > מקבל התראות > היה מנוי > בקבוצת
    // הווטסאפ > הגיע לאחרונה. מי שקיבל הודעה ב-14 הימים האחרונים - בסוף התור (לא יוצא).
    const pay = col(it, 'date_mm9jt3k7');
    const ageDays = it.created_at ? (now - new Date(it.created_at).getTime()) / DAY : 999;
    const cancelledAt = formerMembers.get(p9) || null;
    const wasMember = segment === 'back' || !!cancelledAt || /מנוי וביטל|נרשם וביטל|נרשם פעם/.test(it.name);
    const reasons: [number, string][] = [];
    if (pay) reasons.push([100, 'התחיל לשלם ולא סיים']);
    // ניקוד לפי הסדר של שירן (7.12). עד 13.12 "היה מנוי" (25) קיבל פחות מ"בווטסאפ + הגיע החודש" (40), אז
    // הוותיקים שעזבו נדחקו לסוף התור - למרות שמ-8 הודעות לחוזרים נרשם אחד ועוד אחד ענה, ומ-30 בקבוצת הווטסאפ אף אחד
    if (onPush.has(p9)) reasons.push([50, 'מקבל התראות']);
    if (wasMember) reasons.push([45, cancelledAt ? `היה מנוי, עזב ב-${new Date(cancelledAt).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' })}` : 'היה מנוי']);
    if (segment === 'wa') reasons.push([20, 'בקבוצת הווטסאפ']);
    if (ageDays <= 30) reasons.push([20, 'הגיע בחודש האחרון']);
    else if (ageDays <= 90) reasons.push([10, 'הגיע ב-3 החודשים האחרונים']);
    if (segment === 'invited') reasons.push([5, 'קיבל הזמנה לקבוצה']);
    let score = reasons.reduce((a, r) => a + r[0], 0);
    const contactedRecently = recentTouch.has(it.id) || (sentCol && now - new Date(sentCol).getTime() < 14 * DAY);
    if (contactedRecently) score -= 1000;
    const why = reasons.sort((a, b) => b[0] - a[0]).slice(0, 2).map((r) => r[1]).join(' · ');
    people.push({ id: it.id, name, firstName: name.split(/\s+/)[0] || '', phone: '972' + p9, segment, kind, onPush: onPush.has(p9), why, score, lastContact: sentCol || null, wasMember, cancelledAt });
  }
  // קודם תזכורות "ימים אחרונים", ואז לפי חום הקבוצה
  // שירן 7.12: "כולם צריכים להופיע". מי שקיבל הודעה ב-14 הימים האחרונים לא יוצא - רק עובר לסוף התור
  people.sort((a, b) => (a.kind !== b.kind ? (a.kind === 'last_days' ? -1 : 1) : b.score - a.score || order.indexOf(a.segment) - order.indexOf(b.segment)));
  return { people, sentToday, poolLeft: people.length, offerOver: false, total: all.length, skipped, skippedNames, skippedIds };
}

export async function markWarm(itemId: string, action: 'sent' | 'replied' | 'remove', segment: string, name: string, kind: string): Promise<void> {
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!boardId) throw new Error('no board');
  const nowIso = new Date().toISOString();
  if (action === 'remove') {
    await monday(`mutation ($board: ID!, $item: ID!, $vals: JSON!) { change_multiple_column_values (board_id: $board, item_id: $item, column_values: $vals) { id } }`,
      { board: boardId, item: itemId, vals: JSON.stringify({ [STATUS_COL]: { label: 'הסר' } }) });
    await supabaseAdmin.from('warm_outreach').upsert({ monday_item_id: itemId, segment, name, replied_at: nowIso, updated_at: nowIso });
    return;
  }
  if (action === 'replied') {
    await supabaseAdmin.from('warm_outreach').upsert({ monday_item_id: itemId, segment, name, replied_at: nowIso, updated_at: nowIso });
    await monday(`mutation ($item: ID!, $body: String!) { create_update (item_id: $item, body: $body) { id } }`,
      { item: itemId, body: 'ענה/ענתה לפנייה האישית (₪1 עד 31.12) - סומן מלוח הבקרה' });
    return;
  }
  const { data: row } = await supabaseAdmin.from('warm_outreach').select('sent_at').eq('monday_item_id', itemId).maybeSingle();
  const patch = kind === 'last_days' && row?.sent_at ? { followup_at: nowIso } : { sent_at: nowIso };
  await supabaseAdmin.from('warm_outreach').upsert({ monday_item_id: itemId, segment, name, ...patch, updated_at: nowIso });
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  await monday(`mutation ($board: ID!, $item: ID!, $vals: JSON!) { change_multiple_column_values (board_id: $board, item_id: $item, column_values: $vals) { id } }`,
    { board: boardId, item: itemId, vals: JSON.stringify({ [SENT_COL]: { date: today } }) });
}
