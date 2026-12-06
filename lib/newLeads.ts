// "לידים חדשים" בלוח הבקרה (שירן 6.12): כל ליד בקבוצת "לידים חדשים" במאנדיי מופיע בלוח עם הודעת ווטסאפ
// מוכנה לפי מה שענה בטופס. לחיצה פותחת את הצ'אט שלו (wa.me) עם ההודעה - שירן שולחת בעצמה. שום דבר לא
// מחובר לווטסאפ. "✓ נשלח" מעדכן במאנדיי את הסטטוס ואת "שלחתי ווטסאפ" כדי שהליד יירד מהרשימה.
// למה: בניתוח ההרשמות של נובמבר-דצמבר רוב מי ששילם החליט ב-1-3 הימים הראשונים אחרי שהשאיר פרטים.
// שלבים: "ראשונה" (עוד לא קיבל הודעה) ← "המשך" (קיבל לפני 48 שעות ועוד לא שילם) ← יורד מהרשימה.
// לעולם לא: מי שמסומן "הסר" או נמצא בקבוצות ההסר, מנויים פעילים, לידים כפולים, כרטיסי ניסיון.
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
const DAY = 24 * 3600 * 1000;
const WAIT_AFTER: Record<string, number> = { [STATUS_FIRST_SENT]: 2 * DAY, [STATUS_FOLLOWUP_SENT]: 3 * DAY, [STATUS_MANY_SENT]: 7 * DAY };
type Stage = 'first' | 'followup' | 'reminder' | 'weekly';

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
  stage: Stage;
  touches: number;
  kind: LeadKind;
  lastTouch: string | null;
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
  if (/אין לי תיק|מתחיל\/ה מאפס|מאפס|איך מתחילים/.test(answer)) return 'starting';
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

export async function listNewLeads(): Promise<NewLead[]> {
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!boardId) return [];
  const [items, removed, members] = await Promise.all([
    groupItems(boardId, [NEW_LEADS_GROUP], ['contact_phone', STATUS_COL, SENT_COL, KNOW_COL, CAMPAIGN_COL]),
    groupItems(boardId, REMOVE_GROUPS, ['contact_phone', STATUS_COL]),
    supabaseAdmin.from('profiles').select('phone, role, subscription_status').or('role.eq.admin,subscription_status.in.(active,trial,cancelling)'),
  ]);
  const blocked = new Set<string>();
  for (const it of removed) { const p = digits9(col(it, 'contact_phone')); if (p) blocked.add(p); }
  for (const p of members.data || []) { const d = digits9(p.phone as string | null); if (d) blocked.add(d); }
  const { data: blockedContacts } = await supabaseAdmin.from('blocked_contacts').select('phone_normalized');
  for (const b of blockedContacts || []) { const d = digits9((b as { phone_normalized: string | null }).phone_normalized); if (d) blocked.add(d); }

  const now = Date.now();
  const seen = new Set<string>();
  const leads: NewLead[] = [];
  for (const it of items) {
    const p9 = digits9(col(it, 'contact_phone'));
    if (!/^5\d{8}$/.test(p9)) continue; // רק נייד ישראלי תקין
    if (/(\d)\1{6}$/.test(p9) || /ניסיון|בדיקה|test/i.test(it.name)) continue; // כרטיסי ניסיון
    if (blocked.has(p9) || seen.has(p9)) continue;
    const status = col(it, STATUS_COL);
    if (DONE_STATUSES.has(status)) continue;
    const sent = col(it, SENT_COL);
    const sentDate = /^\d{4}-\d{2}-\d{2}/.test(sent) ? sent.slice(0, 10) : null;
    // כמה הודעות כבר יצאו - לפי הסטטוס; "שלחתי ווטסאפ" מלא בסטטוס אחר (למשל "התחיל תשלום ולא שילם") = אחת
    let touches = 0;
    if (status === STATUS_MANY_SENT) touches = 3;
    else if (status === STATUS_FOLLOWUP_SENT) touches = 2;
    else if (status === STATUS_FIRST_SENT || sentDate) touches = 1;
    let stage: Stage = 'first';
    let lastTouch: string | null = null;
    if (touches > 0) {
      lastTouch = sentDate || it.updated_at;
      const wait = WAIT_AFTER[status] ?? 2 * DAY;
      if (now - new Date(lastTouch).getTime() < wait) continue; // עוד מוקדם להודעה הבאה
      stage = touches === 1 ? 'followup' : touches === 2 ? 'reminder' : 'weekly';
    }
    seen.add(p9);
    const answer = col(it, KNOW_COL).replace(/_/g, ' ');
    const campaign = col(it, CAMPAIGN_COL);
    const name = it.name.replace(/\(.*?\)/g, '').trim();
    leads.push({
      id: it.id, name, firstName: name.split(/\s+/)[0] || '', phone: '972' + p9, createdAt: it.created_at,
      status, answer, campaign, stage, touches, kind: kindOf(answer, campaign, status), lastTouch,
    });
  }
  // חדשים קודם - הכי חשוב לתפוס בשעות הראשונות
  leads.sort((a, b) => (a.touches === b.touches ? b.createdAt.localeCompare(a.createdAt) : a.touches - b.touches));
  return leads;
}

export async function markLeadSent(itemId: string, stage: Stage | 'remove'): Promise<void> {
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!boardId) throw new Error('no board');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const label = stage === 'remove' ? 'הסר' : stage === 'first' ? STATUS_FIRST_SENT : stage === 'followup' ? STATUS_FOLLOWUP_SENT : STATUS_MANY_SENT;
  const values: Record<string, unknown> = stage === 'remove' ? { [STATUS_COL]: { label } } : { [STATUS_COL]: { label }, [SENT_COL]: { date: today } };
  await monday(
    `mutation ($board: ID!, $item: ID!, $vals: JSON!) { change_multiple_column_values (board_id: $board, item_id: $item, column_values: $vals) { id } }`,
    { board: boardId, item: itemId, vals: JSON.stringify(values) },
  );
}
