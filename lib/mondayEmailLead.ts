// 16.12: מי שנרשם/ה לעדכונים במייל בלבד (בלי נייד) - נכנס/ת גם למאנדיי, לקבוצת "לידים חדשים",
// כדי שכל הלידים מהאתר ומהקמפיין יהיו במקום אחד. אם המייל כבר קיים בכרטיס כלשהו בלוח (כולל קבוצות
// הסר / מנויים) - לא נפתח כרטיס חדש. לא שולחים כלום לאף אחד מכאן, רק כרטיס.
// 17.12: בדיקת כפילות בחיפוש ממוקד לפי מייל (במקום לסרוק את כל הלוח - זה שרף את המכסה היומית),
// סטטוס "הפעיל התראות ללא מנוי" במקום ברירת המחדל "לא", ואם מאנדיי נופל - נשמר ב-lead_backlog ועולה אח"כ.
import { supabaseAdmin } from '@/lib/instantLogin';

const BOARD = '1815901970';
const LEAD_GROUP = 'group_mkyp6tm7';
const EMAIL_COL = 'contact_email';
const CAMPAIGN_COL = 'text_mm078gyr';
const STATUS_LABEL = 'הפעיל התראות ללא מנוי';

async function monday(token: string, query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`Monday API error (${res.status}): ${JSON.stringify(json.errors || json)}`);
  return json.data;
}

export async function addEmailLeadToMonday(emailRaw: string, name: string | undefined, source: string | undefined, opts: { fromBacklog?: boolean } = {}) {
  const token = process.env.MONDAY_API_TOKEN;
  const boardId = process.env.MONDAY_BOARD_ID || BOARD;
  if (!token) return { ok: false, reason: 'no_config' };
  const email = emailRaw.trim().toLowerCase();
  if (!email) return { ok: false, reason: 'no_email' };
  const label = `התראות במייל${source ? ` | ${source}` : ''}`;

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d: any = await monday(token, `query ($b: ID!, $v: [String]!) { items_page_by_column_values (board_id: $b, limit: 5, columns: [{column_id: "${EMAIL_COL}", column_values: $v}]) { items { id } } }`, { b: boardId, v: [email] });
    const existing = d?.items_page_by_column_values?.items?.[0]?.id as string | undefined;
    if (existing) return { ok: true, existing };

    const cols: Record<string, unknown> = { [EMAIL_COL]: { email, text: email }, [CAMPAIGN_COL]: label, status: { label: STATUS_LABEL } };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const created: any = await monday(token, `mutation ($b: ID!, $g: String, $n: String!, $v: JSON) { create_item (board_id: $b, group_id: $g, item_name: $n, column_values: $v) { id } }`, { b: boardId, g: LEAD_GROUP, n: name || email, v: JSON.stringify(cols) });
    const id = created?.create_item?.id as string | undefined;
    if (id) await monday(token, `mutation ($i: ID!, $body: String!) { create_update (item_id: $i, body: $body) { id } }`, { i: id, body: `אימייל: ${email}\nמקור: ${label}\nנרשם/ה לעדכונים במייל בלבד - אין נייד` }).catch(() => {});
    return { ok: Boolean(id), created: id };
  } catch (e) {
    // לא הולך לאיבוד: נשמר באתר ועולה למאנדיי בריצה השעתית כשהמכסה מתחדשת
    if (!opts.fromBacklog) {
      await supabaseAdmin.from('lead_backlog').insert({ name: name || email, phone: null, email, source: label, error: String(e instanceof Error ? e.message : e).slice(0, 500) }).then(() => {}, () => {});
    }
    return { ok: false, reason: 'monday_error' };
  }
}
