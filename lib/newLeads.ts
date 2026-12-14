// "לידים חדשים" בלוח הבקרה (שירן 6.12): כל ליד בקבוצת "לידים חדשים" במאנדיי מופיע בלוח עם הודעת ווטסאפ
// מוכנה. לחיצה פותחת את הצ'אט שלו (wa.me) עם ההודעה - שירן שולחת בעצמה. שום דבר לא מחובר לווטסאפ.
// למה: בניתוח ההרשמות של נובמבר-דצמבר רוב מי ששילם החליט ב-1-3 הימים הראשונים. ליד שמתקרר קשה להזיז
// (שירן), לכן הסדרה צפופה, וכל הודעה מבקשת דבר אחד:
//   1. מיד: שיענו (שאלה לפי התשובה בטופס) + הקבוצה החינמית    2. אחרי יום: התראות בחינם (/alerts)
//   3. אחרי עוד יומיים: ₪1 עם תאריך הסיום                       4. אחרי עוד 3 ימים: התיק השקוף (/portfolio)
//   5+. כל 5 ימים: "עדיין רלוונטי?" עם אפשרות לבקש שאפסיק
// הליד נשאר בסדרה כל עוד הוא בקבוצת "לידים חדשים" ולא סומן "ענה לי" (הלוח לא קורא ווטסאפ - שירן מסמנת).
// הלוח אף פעם לא מעביר קבוצות; ה"✓ נשלח" מעדכן סטטוס + "שלחתי ווטסאפ" במאנדיי ואת new_lead_touches.
// לעולם לא: "הסר" או קבוצות ההסר, מנויים, לידים כפולים, כרטיסי ניסיון, חסומים.
import { supabaseAdmin } from '@/lib/instantLogin';

export const NEW_LEADS_GROUP = 'group_mkyp6tm7';
const REMOVE_GROUPS = ['group_mkp6ahax', 'group_mm0w4x7'];
const STATUS_COL = 'status';
const SENT_COL = 'date_mm0c2z84';
const KNOW_COL = 'text_mm8pe3y3';
const CAMPAIGN_COL = 'text_mm078gyr';

// שירן 6.12: "כל עוד הוא לא ענה ולא העברתי את הליד לקבוצה אחרת" - הליד נשאר ברשימה ומקבל עוד הודעות.
// הלוח אף פעם לא מעביר קבוצה במאנדיי; רק הסטטוס ו"שלחתי ווטסאפ" מתעדכנים, והליד חוזר לרשימה כשמגיע
// זמן ההודעה הבאה. שלבים לפי הסטטוס: ראשונה ← המשך (אחרי יומיים) ← תזכורת (אחרי 3 ימים) ← פעם בשבוע.
export const STATUS_FIRST_SENT = 'נשלח ברוכים הבאים';
export const STATUS_FOLLOWUP_SENT = 'יצרתי קשר פעם 2';
export const STATUS_MANY_SENT = 'לא ענה כמה פעמים';
const DONE_STATUSES = new Set(['הסר', 'ליד כפול', 'רשום- שילם', 'היה מנוי בעבר', '1 ש"ח לחודש הראשון']);
const HOUR = 3600 * 1000;
// כמה לחכות אחרי ההודעה ה-N עד הבאה (בשעות). אחרי 20 שעות ולא 24 - כדי שאפשר יהיה לשלוח בבוקר שאחרי
const WAIT_AFTER_TOUCH = [0, 20, 44, 68, 116];
// 1-5 = הסדרה הרגילה; 6 = "נתקעת בתשלום?" (קופץ מיד כשהליד התחיל לשלם ולא סיים, בכל שלב);
// 9 = "להחליט": 8 הודעות בלי תשובה (בערך חודש) - מפסיקים לכתוב, ושירן מחליטה אם להעביר לקבוצת עדכונים
export type Step = 1 | 2 | 3 | 4 | 5 | 6 | 9;
const PAY_COL = 'date_mm9jt3k7';
const UPDATES_GROUP = 'group_mkt2qgws';
const NOT_RELEVANT_GROUP = 'group_mkp6khf3'; // לידים לא רלוונטים
// "בווטאפ אבל לא מנוי": מי ששירן העבירה לשם אחרי שנכנס לקבוצה. את ההתראות הוא כבר רואה בקבוצה (משימת ה-50),
// אז בפרטי הוא מקבל רק את הודעת ה-₪1 (שלב 3) - הודעה אישית נקראת הרבה יותר מהודעה בקבוצה - ואת "נתקעת
// בתשלום?" אם צריך. רק מי שכבר התחיל את הסדרה בלוח; 120+ הוותיקים בקבוצה לא נכנסים לכאן.
const WA_GROUP_MEMBERS = 'group_mm97ev9a';
const MAX_TOUCHES = 8;

export type LeadKind = 'has_portfolio' | 'starting' | 'improving' | 'abandoned_payment' | 'generic';
export type NewLead = {
  id: string;
  name: string;
  firstName: string;
  phone: string; // 9725XXXXXXXX
  createdAt: string;
  status: string;
  answer: string;
  campaign: string;
  step: Step; // איזו הודעה עכשיו (1 = ראשונה, 5 = שבועית)
  touches: number; // כמה כבר נשלחו
  kind: LeadKind;
  lastTouch: string | null;
  onPush?: boolean; // הפעיל התראות באתר
  startedPay?: boolean; // התחיל תשלום ולא סיים
};

type MondayItem = { id: string; name: string; created_at: string; updated_at: string; group?: { id: string }; column_values: { id: string; text: string | null }[] };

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

function digits9(raw: string | null | undefined) {
  return (raw || '').replace(/\D/g, '').slice(-9);
}

function col(it: MondayItem, id: string) {
  return (it.column_values.find((c) => c.id === id)?.text || '').trim();
}

function kindOf(answer: string, campaign: string, status: string): LeadKind {
  if (/התחיל תשלום|בדרך לתשלום/.test(campaign) || status === 'התחיל תשלום ולא שילם') return 'abandoned_payment';
  if (/יש לי תיק, אבל|לא באמת יודע/.test(answer)) return 'has_portfolio';
  if (/כבר משקיע|כבר_משקיע|ורוצה להשתפר|מנהל\/ת אותו באופן עצמאי/.test(answer)) return 'improving';
  // טפסי ה-₪1 (שאלת "כמה ניסיון יש לך במסחר?") - נוספו לסנכרון עם טופס ה-A/B של 9.12
  if (/סוחר פעיל|סוחר\/ת פעיל|קצת ניסיון|ניסיתי לבד/.test(answer)) return 'improving';
  if (/אין לי תיק|מתחיל\/ה מאפס|מאפס|איך מתחילים|בלי ניסיון|אפס/.test(answer)) return 'starting';
  return 'generic';
}

async function groupItems(boardId: string, groups: string[], cols: string[]): Promise<MondayItem[]> {
  const data = await monday<{ boards: { groups: { id: string; items_page: { items: MondayItem[] } }[] }[] }>(
    `query ($board: [ID!], $groups: [String!], $cols: [String!]) {
      boards (ids: $board) { groups (ids: $groups) { id items_page (limit: 500) { items { id name created_at updated_at column_values (ids: $cols) { id text } } } } }
    }`,
    { board: [boardId], groups, cols },
  );
  const out: MondayItem[] = [];
  for (const g of data?.boards?.[0]?.groups || []) for (const it of g.items_page.items) out.push({ ...it, group: { id: g.id } });
  return out;
}

// כמה לידים מהקבוצה כבר מקבלים התראות באתר (מוצג בראש העמוד) - מתעדכן בכל קריאה ל-listNewLeads
export let onPushCount = 0;
export let onPushNames: string[] = [];
// לידים מקבוצת "לידים חדשים" שהפעילו התראות - עוד לא בקבוצת הווטסאפ (מי שנכנס, שירן מעבירה ל"בווטאפ אבל לא מנוי")
export let onPushLeads: { id: string; name: string; phone: string }[] = [];

// מצב "קבוצה בלבד" (שירן 13.12.2026): ווטסאפ הגביל אותה על פניות פרטיות לזרים, אז הלוח מפסיק להציע הודעות
// פרטיות. הלוח
// רק מראה את כל הלידים הפתוחים בקבוצת "לידים חדשים" עם מה שידוע עליהם, כדי שהיא תסמן מי הצטרף / מי כתב לה.
export const GROUP_ONLY_MODE = true;

export async function listNewLeads(): Promise<NewLead[]> {
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!boardId) return [];
  const [items, removed, members] = await Promise.all([
    groupItems(boardId, [NEW_LEADS_GROUP, WA_GROUP_MEMBERS], ['contact_phone', STATUS_COL, SENT_COL, KNOW_COL, CAMPAIGN_COL, PAY_COL]),
    groupItems(boardId, REMOVE_GROUPS, ['contact_phone', STATUS_COL]),
    supabaseAdmin.from('profiles').select('phone, role, subscription_status').or('role.eq.admin,subscription_status.in.(active,trial,cancelling)'),
  ]);
  const blocked = new Set<string>();
  for (const it of removed) { const p = digits9(col(it, 'contact_phone')); if (p) blocked.add(p); }
  for (const p of members.data || []) { const d = digits9(p.phone as string | null); if (d) blocked.add(d); }
  const { data: blockedContacts } = await supabaseAdmin.from('blocked_contacts').select('phone_normalized');
  for (const b of blockedContacts || []) { const d = digits9((b as { phone_normalized: string | null }).phone_normalized); if (d) blocked.add(d); }

  // מי שהפעיל התראות באתר (מינוי פעיל, לא פג) כבר מקבל לבד את רצף ההתראות ללידים ואת ההתראה על כל עסקה -
  // לא שולחים לו גם בפרטי (שירן 6.12: "ברגע שמישהו מפעיל התראות לא צריך לשלוח לו יותר בפרטי")
  const { data: pushRows } = await supabaseAdmin.from('push_subscriptions').select('phone').is('invalid_at', null).not('phone', 'is', null);
  const onPush = new Set<string>();
  for (const r of pushRows || []) { const d = digits9((r as { phone: string | null }).phone); if (d) onPush.add(d); }
  onPushCount = 0;
  onPushNames = [];
  onPushLeads = [];

  const { data: touchRows } = await supabaseAdmin.from('new_lead_touches').select('monday_item_id, touches, last_sent_at, replied_at, pay_help_at');
  const touchMap = new Map((touchRows || []).map((r) => [String(r.monday_item_id), r as { touches: number; last_sent_at: string | null; replied_at: string | null; pay_help_at: string | null }]));

  const now = Date.now();
  const seen = new Set<string>();
  const leads: NewLead[] = [];
  for (const it of items) {
    const p9 = digits9(col(it, 'contact_phone'));
    if (!/^5\d{8}$/.test(p9)) continue; // רק נייד ישראלי תקין
    if (/(\d)\1{6}$/.test(p9) || /ניסיון|בדיקה|test/i.test(it.name)) continue; // כרטיסי ניסיון
    if (blocked.has(p9) || seen.has(p9)) continue;
    // השורה הירוקה בעמוד מדברת על קבוצת "לידים חדשים" בלבד - מי שבקבוצת "בווטאפ אבל לא מנוי" ומקבל התראות פשוט מדולג בשקט
    if (onPush.has(p9) && it.group?.id === WA_GROUP_MEMBERS) { seen.add(p9); continue; }
    if (onPush.has(p9) && !GROUP_ONLY_MODE) {
      const nm = it.name.replace(/\(.*?\)/g, '').trim();
      onPushCount++; onPushNames.push(nm); onPushLeads.push({ id: it.id, name: nm, phone: '0' + p9 });
      seen.add(p9); continue;
    }
    const status = col(it, STATUS_COL);
    if (DONE_STATUSES.has(status)) continue;
    const t = touchMap.get(it.id);
    const inWaGroup = it.group?.id === WA_GROUP_MEMBERS;
    if (inWaGroup && !t) continue; // ותיקים בקבוצת הווטסאפ - לא בסדרה
    if (t?.replied_at) continue; // ענה - שירן ממשיכה איתו בשיחה רגילה
    const sent = col(it, SENT_COL);
    const sentDate = /^\d{4}-\d{2}-\d{2}/.test(sent) ? sent.slice(0, 10) : null;
    // כמה הודעות כבר יצאו: מהטבלה שלנו; לפני שהלוח קיים - לפי הסטטוס במאנדיי
    let touches = t?.touches ?? 0;
    if (!t) {
      if (status === STATUS_MANY_SENT) touches = 3;
      else if (status === STATUS_FOLLOWUP_SENT) touches = 2;
      else if (status === STATUS_FIRST_SENT || sentDate) touches = 1;
    }
    let lastTouch: string | null = touches > 0 ? (t?.last_sent_at || sentDate || it.updated_at) : null;
    const payCol = col(it, PAY_COL);
    const payDate = /^\d{4}-\d{2}-\d{2}/.test(payCol) ? payCol.slice(0, 10) : null;
    let step: Step;
    if (GROUP_ONLY_MODE) {
      if (inWaGroup) continue; // כבר בקבוצה
      seen.add(p9);
      const answer0 = col(it, KNOW_COL).replace(/_/g, ' ');
      const campaign0 = col(it, CAMPAIGN_COL);
      const name0 = it.name.replace(/\(.*?\)/g, '').trim();
      if (onPush.has(p9)) { onPushCount++; onPushNames.push(name0); }
      leads.push({
        id: it.id, name: name0, firstName: name0.split(/\s+/)[0] || '', phone: '972' + p9, createdAt: it.created_at,
        status, answer: answer0, campaign: campaign0, step: 1, touches, kind: kindOf(answer0, campaign0, status), lastTouch,
        onPush: onPush.has(p9), startedPay: !!payDate,
      });
      continue;
    }
    if (payDate && !t?.pay_help_at && (!lastTouch || payDate >= lastTouch.slice(0, 10))) {
      // התחיל תשלום ולא סיים אחרי ההודעה האחרונה - הכי חם שיש: עוזרים לו לסיים, מיד, בלי לחכות לתור
      step = 6;
    } else if (inWaGroup) {
      if (touches >= 3) continue; // כבר קיבל את הודעת ה-₪1 בפרטי - מכאן הקבוצה עושה את העבודה
      if (lastTouch && now - new Date(lastTouch).getTime() < WAIT_AFTER_TOUCH[1] * HOUR) continue;
      step = 2; // הודעת ה-₪1 (שירן 9.12: הסדר החדש)
    } else if (touches >= MAX_TOUCHES) {
      step = 9;
    } else {
      if (touches > 0 && lastTouch) {
        const wait = WAIT_AFTER_TOUCH[Math.min(touches, WAIT_AFTER_TOUCH.length - 1)] * HOUR;
        if (now - new Date(lastTouch).getTime() < wait) continue; // עוד מוקדם להודעה הבאה
      }
      step = Math.min(touches + 1, 5) as Step;
      // ליד שהגיע מ"התחיל תשלום ולא שילם" ועוד לא קיבל כלום - ההודעה הראשונה שלו היא עזרה בתשלום
      if (touches === 0 && (payDate || kindOf(col(it, KNOW_COL), col(it, CAMPAIGN_COL), status) === 'abandoned_payment')) step = 6;
    }
    seen.add(p9);
    const answer = col(it, KNOW_COL).replace(/_/g, ' ');
    const campaign = col(it, CAMPAIGN_COL);
    const name = it.name.replace(/\(.*?\)/g, '').trim();
    leads.push({
      id: it.id, name, firstName: name.split(/\s+/)[0] || '', phone: '972' + p9, createdAt: it.created_at,
      status, answer, campaign, step, touches, kind: kindOf(answer, campaign, status), lastTouch,
    });
  }
  if (GROUP_ONLY_MODE) { leads.sort((a, b) => b.createdAt.localeCompare(a.createdAt)); return leads; }
  // ההודעה הראשונה קודם (הכי חשוב לתפוס בשעות הראשונות), ובתוך כל שלב - החדשים קודם
  leads.sort((a, b) => (a.step === b.step ? b.createdAt.localeCompare(a.createdAt) : a.step - b.step));
  return leads;
}

// שירן 14.12: "בטעות לחצתי לא רלוונטי ואין לי דרך לתקן" - מי שהוצא ל"לא רלוונטים" ב-7 הימים האחרונים, עם אפשרות להחזיר
export async function recentNotRelevant(): Promise<{ id: string; name: string; at: string }[]> {
  const data = await monday<{ boards: { groups: { items_page: { items: { id: string; name: string; updated_at: string }[] } }[] }[] }>(
    `query ($board: [ID!]) { boards (ids: $board) { groups (ids: ["${NOT_RELEVANT_GROUP}"]) { items_page (limit: 10, query_params: { order_by: [{ column_id: "__last_updated__", direction: desc }] }) { items { id name updated_at } } } } }`,
    { board: [process.env.MONDAY_BOARD_ID] },
  );
  const since = Date.now() - 7 * 864e5;
  return (data?.boards?.[0]?.groups?.[0]?.items_page?.items || [])
    .filter((i) => new Date(i.updated_at).getTime() > since)
    .map((i) => ({ id: i.id, name: i.name.replace(/\(.*?\)/g, '').trim(), at: i.updated_at }));
}

export async function markLeadSent(itemId: string, action: 'sent' | 'replied' | 'remove' | 'to_updates' | 'to_wa_group' | 'not_relevant' | 'restore', step?: number): Promise<void> {
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!boardId) throw new Error('no board');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const { data: row } = await supabaseAdmin.from('new_lead_touches').select('touches').eq('monday_item_id', itemId).maybeSingle();
  let values: Record<string, unknown>;
  if (action === 'to_updates') {
    // שירן לחצה בעצמה "להעביר לקבוצת עדכונים" - ההחלטה שלה, הלוח רק מבצע את הלחיצה
    await monday(`mutation ($item: ID!, $group: String!) { move_item_to_group (item_id: $item, group_id: $group) { id } }`, { item: itemId, group: UPDATES_GROUP });
    return;
  }
  if (action === 'not_relevant') {
    // שירן 13.12: מי שכבר לא רלוונטי עובר לקבוצת "לידים לא רלוונטים" במאנדיי
    await monday(`mutation ($item: ID!, $group: String!) { move_item_to_group (item_id: $item, group_id: $group) { id } }`, { item: itemId, group: NOT_RELEVANT_GROUP });
    return;
  }
  if (action === 'restore') {
    await monday(`mutation ($item: ID!, $group: String!) { move_item_to_group (item_id: $item, group_id: $group) { id } }`, { item: itemId, group: NEW_LEADS_GROUP });
    return;
  }
  if (action === 'to_wa_group') {
    // שירן הוסיפה בעצמה את הליד לקבוצת הווטסאפ ולחצה "הוספתי לקבוצה" - הלוח רק מעביר את הכרטיס במאנדיי
    await monday(`mutation ($item: ID!, $group: String!) { move_item_to_group (item_id: $item, group_id: $group) { id } }`, { item: itemId, group: WA_GROUP_MEMBERS });
    return;
  }
  if (action === 'remove') {
    values = { [STATUS_COL]: { label: 'הסר' } };
  } else if (action === 'replied') {
    await supabaseAdmin.from('new_lead_touches').upsert({ monday_item_id: itemId, touches: row?.touches ?? 0, replied_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    await monday(`mutation ($item: ID!, $body: String!) { create_update (item_id: $item, body: $body) { id } }`, { item: itemId, body: 'ענה/ענתה בווטסאפ - סומן מלוח הבקרה, יצא/ה מסדרת ההודעות האוטומטית' });
    return;
  } else {
    // לפני שהלוח קיים אין שורה בטבלה - ממשיכים מהסטטוס הקיים במאנדיי
    let prev = row?.touches;
    if (prev === undefined) {
      const d = await monday<{ items: { column_values: { id: string; text: string | null }[] }[] }>(
        `query ($ids: [ID!]) { items (ids: $ids) { column_values (ids: ["status", "date_mm0c2z84"]) { id text } } }`, { ids: [itemId] });
      const cv = d?.items?.[0]?.column_values || [];
      const st = cv.find((c) => c.id === 'status')?.text || '';
      const sd = cv.find((c) => c.id === 'date_mm0c2z84')?.text || '';
      prev = st === STATUS_MANY_SENT ? 3 : st === STATUS_FOLLOWUP_SENT ? 2 : st === STATUS_FIRST_SENT || /^\d{4}-/.test(sd) ? 1 : 0;
    }
    const touches = prev + 1;
    await supabaseAdmin.from('new_lead_touches').upsert({ monday_item_id: itemId, touches, last_sent_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...(step === 6 ? { pay_help_at: new Date().toISOString() } : {}) });
    const label = touches === 1 ? STATUS_FIRST_SENT : touches === 2 ? STATUS_FOLLOWUP_SENT : STATUS_MANY_SENT;
    values = { [STATUS_COL]: { label }, [SENT_COL]: { date: today } };
  }
  await monday(
    `mutation ($board: ID!, $item: ID!, $vals: JSON!) { change_multiple_column_values (board_id: $board, item_id: $item, column_values: $vals) { id } }`,
    { board: boardId, item: itemId, vals: JSON.stringify(values) },
  );
}
