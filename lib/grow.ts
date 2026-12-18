import { lookupJoinSource, JOIN_SOURCE_COLUMN_TITLE, DIRECT_LABEL } from '@/lib/joinSource';
const LEAD_GROUP_NAME = 'לידים חדשים';
const SUBSCRIBER_GROUP_NAME = 'קבוצת סוחרים';
const MONTHLY_COST_COLUMN_TITLE = 'עלות חודשית ששילם';
const REGISTRATION_DATE_COLUMN_TITLE = 'תאריך הרשמה';
const BENEFIT_COLUMN_TITLE = 'נרשם בזכות הטבה';
const BENEFIT_LABEL = 'חודש ראשון ב-1 ש"ח';
// המחיר הסמלי של החודש הראשון (אימות כרטיס) במסלול הנוכחי - לא 200 ש"ח (50% הנחה) כמו
// במודל הישן. ההבחנה הזו קובעת מה מסומן במאנדיי כ"הטבת חודש ראשון" ומה מסמן trial_price_used
export const FIRST_MONTH_PRICE = 1;

export type GrowPayment = {
  phone: string | null;
  email: string | null;
  fullName: string | null;
  amount: number | null;
  transactionId: string | null;
  webhookKey: string | null;
};

function normalizePhone(raw: string) {
  const digits = raw.replace(/\D/g, '');
  return digits.slice(-9);
}

function firstString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }
  return null;
}

// Grow לא חושף תיעוד ציבורי מלא לשדות ה-webhook - השמות למטה מבוססים על התיעוד החלקי שכן נמצא
// (webhookKey, paymentSum, fullName, payerPhone/payerEmail וכו') ולכן בודקים כמה חלופות סבירות
// לכל שדה. כדאי לבדוק בלוגים של הקריאה האמיתית הראשונה מ-Grow שהשדות אכן נתפסים נכון, ולעדכן כאן
// אם צריך.
export function parseGrowPayload(raw: Record<string, unknown>): GrowPayment {
  const phone = firstString(raw, ['phone', 'payerPhone', 'cellphone', 'tel', 'client_phone']);
  const email = firstString(raw, ['email', 'payerEmail', 'mail', 'client_email']);
  const fullName = firstString(raw, ['fullName', 'full_name', 'name', 'payerName', 'client_name']);
  const amountRaw = firstString(raw, ['paymentSum', 'sum', 'amount', 'price', 'total', 'payment_sum']);
  const transactionId = firstString(raw, ['transactionCode', 'transactionId', 'asmachta', 'paymentCode', 'transaction_id']);
  const webhookKey = firstString(raw, ['webhookKey', 'webhook_key', 'secret', 'key']);

  return {
    phone,
    email,
    fullName,
    amount: amountRaw ? Number(amountRaw) : null,
    transactionId,
    webhookKey,
  };
}

// Monday.com מחזיר HTTP 200 גם כששאילתה/מוטציה נכשלת (למשל תווית שלא קיימת בעמודת סטטוס) -
// השגיאה מגיעה בתוך data.errors, לא כסטטוס HTTP. בלי הבדיקה הזו, קריאה שנכשלה בפועל (ולכן אף
// עמודה לא התעדכנה) נראית כמו הצלחה ל-.catch() שאחריה - וזה בדיוק מה שקרה בפועל (מוקי, אסף) -
// התג הזיז קבוצה אבל עדכון העמודות נכשל בשקט כי התווית "נרשם בזכות הטבה" לא הייתה מוכרת עדיין
async function mondayRequest(token: string, query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json?.errors) throw new Error(`Monday API error: ${JSON.stringify(json.errors)}`);
  return json;
}

async function getGrowBoardSchema(token: string, boardId: string) {
  const data = await mondayRequest(
    token,
    `query ($boardId: ID!) {
      boards (ids: [$boardId]) { columns { id title type } groups { id title } }
    }`,
    { boardId }
  );
  const board = data?.data?.boards?.[0];
  const columns: { id: string; title: string; type: string }[] = board?.columns || [];
  const groups: { id: string; title: string }[] = board?.groups || [];

  return {
    leadGroupId: groups.find((g) => g.title === LEAD_GROUP_NAME)?.id,
    subscriberGroupId: groups.find((g) => g.title === SUBSCRIBER_GROUP_NAME)?.id,
    phoneColumnId: columns.find((c) => c.type === 'phone')?.id,
    emailColumnId: columns.find((c) => c.type === 'email')?.id,
    monthlyCostColumnId: columns.find((c) => c.title === MONTHLY_COST_COLUMN_TITLE)?.id,
    regDateColumnId: columns.find((c) => c.title === REGISTRATION_DATE_COLUMN_TITLE && c.type === 'date')?.id,
    benefitColumnId: columns.find((c) => c.title === BENEFIT_COLUMN_TITLE)?.id,
    joinSourceColumnId: columns.find((c) => c.title === JOIN_SOURCE_COLUMN_TITLE)?.id,
  };
}

// מחפש פריט קיים בכל הלוח (לא רק בקבוצה אחת) לפי טלפון או מייל מנורמלים - כדי לעדכן מנוי/ליד
// קיים במקום ליצור כפילות
async function findItemIdByContact(
  token: string,
  boardId: string,
  phoneColumnId: string | undefined,
  emailColumnId: string | undefined,
  phone: string | null,
  email: string | null,
  fullName?: string | null
): Promise<string | null> {
  const columnIds = [phoneColumnId, emailColumnId].filter(Boolean) as string[];
  if (columnIds.length === 0) return null;

  const targetPhone = phone ? normalizePhone(phone) : null;
  const targetEmail = email ? email.trim().toLowerCase() : null;
  const phoneIndex = columnIds.indexOf(phoneColumnId || '');
  const emailIndex = columnIds.indexOf(emailColumnId || '');

  // גיבוי: ליד שנפתח ב-3 הימים האחרונים בדיוק באותו שם. קורה כשמישהו/י הקליד/ה טלפון עם טעות
  // בדף ה-₪1 ושילם/ה ב-Grow עם הטלפון הנכון - אחרת נפתח כרטיס כפול (אביב ונטורה, 1.12.2026)
  const normName = (v: string | null | undefined) => (v || '').replace(/\s+/g, ' ').trim();
  const targetName = normName(fullName);
  const nameSince = new Date(Date.now() - 3 * 86400000).toISOString();
  let nameHit: string | null = null;
  let cursor: string | null = null;

  do {
    const itemsData: any = await mondayRequest(
      token,
      `query ($boardId: ID!, $cursor: String, $columnIds: [String!]) {
        boards (ids: [$boardId]) {
          items_page (limit: 100, cursor: $cursor) {
            cursor
            items { id name created_at column_values (ids: $columnIds) { text } }
          }
        }
      }`,
      { boardId, cursor, columnIds }
    );

    const page = itemsData?.data?.boards?.[0]?.items_page;
    const items: { id: string; name: string; created_at: string | null; column_values: { text: string | null }[] }[] = page?.items || [];
    if (!nameHit && targetName.length >= 4) {
      const byName = items.find((it) => normName(it.name) === targetName && (it.created_at || '') >= nameSince);
      if (byName) nameHit = byName.id;
    }

    const found = items.find((item) => {
      const phoneText = phoneIndex >= 0 ? item.column_values?.[phoneIndex]?.text : null;
      const emailText = emailIndex >= 0 ? item.column_values?.[emailIndex]?.text : null;
      return (
        (!!targetPhone && !!phoneText && normalizePhone(phoneText) === targetPhone) ||
        (!!targetEmail && !!emailText && emailText.trim().toLowerCase() === targetEmail)
      );
    });
    if (found) return found.id;

    cursor = page?.cursor || null;
  } while (cursor);

  return nameHit;
}

function todayDateValue(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function syncGrowPaymentToMonday(
  payment: GrowPayment
): Promise<{ ok: boolean; reason?: string; itemId?: string; created?: boolean }> {
  const token = process.env.MONDAY_API_TOKEN;
  const boardId = process.env.MONDAY_BOARD_ID;

  if (!token || !boardId) return { ok: false, reason: 'not_configured' };
  if (!payment.phone && !payment.email) return { ok: false, reason: 'no_contact' };

  try {
    const { subscriberGroupId, phoneColumnId, emailColumnId, monthlyCostColumnId, regDateColumnId, benefitColumnId, joinSourceColumnId } =
      await getGrowBoardSchema(token, boardId);

    const isFirstMonthPrice = payment.amount === FIRST_MONTH_PRICE;

    const columnValues: Record<string, unknown> = {};
    if (monthlyCostColumnId && payment.amount != null) columnValues[monthlyCostColumnId] = String(payment.amount);
    if (regDateColumnId) columnValues[regDateColumnId] = { date: todayDateValue() };
    if (benefitColumnId && isFirstMonthPrice) columnValues[benefitColumnId] = { label: BENEFIT_LABEL };
    // "מקור הצטרפות" - מאיפה הגיע/ה כשלחץ/ה על התשלום (ר' lib/joinSource.ts), רק בהצטרפות ב-₪1
    if (joinSourceColumnId && isFirstMonthPrice) columnValues[joinSourceColumnId] = await lookupJoinSource(payment.phone, payment.email);
    if (phoneColumnId && payment.phone) {
      columnValues[phoneColumnId] = { phone: payment.phone.startsWith('0') ? `972${payment.phone.slice(1)}` : payment.phone, countryShortName: 'IL' };
    }
    if (emailColumnId && payment.email) columnValues[emailColumnId] = { email: payment.email, text: payment.email };

    const noteLines = [
      'התקבל תשלום ב-Grow.',
      payment.amount != null ? `סכום: ${payment.amount} ש"ח${isFirstMonthPrice ? ' (חודש ראשון ב-1 ש"ח)' : ''}` : null,
      payment.transactionId ? `מזהה עסקה: ${payment.transactionId}` : null,
    ].filter(Boolean);

    const existingItemId = await findItemIdByContact(token, boardId, phoneColumnId, emailColumnId, payment.phone, payment.email, payment.fullName).catch(() => null);

    if (existingItemId) {
      let columnsFailed = false;

      // חיוב חוזר (או מעבר מ-₪1 ל-₪400, או החלפת כרטיס אשראי) של מי שכבר בקבוצת הסוחרים עם תאריך הרשמה -
      // לא דורסים את תאריך ההרשמה. אחרת הוא נראה כמו מצטרף חדש בלוח ובחישובי החודש הראשון
      // (קרה בפועל: פאבל קוזנצוב, הצטרף ב-18.11 ב-₪1, חיוב ₪400 ב-17.12 הפך אותו ל"מנוי חדש")
      if (regDateColumnId && columnValues[regDateColumnId]) {
        const cur = await mondayRequest(
          token,
          `query ($itemId: ID!, $col: [String!]) { items (ids: [$itemId]) { group { id } column_values (ids: $col) { text } } }`,
          { itemId: existingItemId, col: [regDateColumnId] }
        ).catch(() => null);
        const it = cur?.data?.items?.[0];
        const hasRegDate = !!it?.column_values?.[0]?.text;
        if (hasRegDate && subscriberGroupId && it?.group?.id === subscriberGroupId) delete columnValues[regDateColumnId];
      }

      // מי שהגיע/ה מטופס הלידים בפייסבוק עובר/ת ישר ל-Grow בלי למלא פרטים באתר, אז אין רשומת
      // מקור לפי נייד - במקרה כזה לוקחים את שם הטופס מהכרטיס הקיים במאנדיי (עמודת form_name)
      if (joinSourceColumnId && isFirstMonthPrice && columnValues[joinSourceColumnId] === DIRECT_LABEL) {
        const formCol = await mondayRequest(
          token,
          `query ($itemId: ID!) { items (ids: [$itemId]) { column_values { text column { title } } } }`,
          { itemId: existingItemId }
        ).catch(() => null);
        const cols: { text: string | null; column: { title: string } }[] = formCol?.data?.items?.[0]?.column_values || [];
        const form = cols.find((c) => c.column?.title === 'form_name')?.text;
        if (form) columnValues[joinSourceColumnId] = `טופס לידים בפייסבוק: ${form}`;
      }

      if (Object.keys(columnValues).length > 0) {
        await mondayRequest(
          token,
          // create_labels_if_missing - אם "חודש ראשון ב-1 ש״ח" עדיין לא קיימת כאופציה בעמודת
          // ההטבה, Monday ייצור אותה אוטומטית במקום לדחות את כל העדכון (כולל עלות ותאריך הרשמה)
          `mutation ($boardId: ID!, $itemId: ID!, $columnValues: JSON!) {
            change_multiple_column_values (board_id: $boardId, item_id: $itemId, column_values: $columnValues, create_labels_if_missing: true) { id }
          }`,
          { boardId, itemId: existingItemId, columnValues: JSON.stringify(columnValues) }
        ).catch((e) => {
          console.error('Grow→Monday.com: נכשל עדכון עמודות למנוי קיים', e);
          columnsFailed = true;
        });
      }

      if (subscriberGroupId) {
        await mondayRequest(
          token,
          `mutation ($itemId: ID!, $groupId: String!) { move_item_to_group (item_id: $itemId, group_id: $groupId) { id } }`,
          { itemId: existingItemId, groupId: subscriberGroupId }
        ).catch((e) => console.error('Grow→Monday.com: נכשל מעבר קבוצה למנוי קיים', e));
      }

      await mondayRequest(
        token,
        `mutation ($itemId: ID!, $body: String!) { create_update (item_id: $itemId, body: $body) { id } }`,
        { itemId: existingItemId, body: noteLines.join('\n') }
      ).catch((e) => console.error('Grow→Monday.com: נכשל הוספת עדכון למנוי קיים', e));

      if (columnsFailed) return { ok: false, reason: 'columns_update_failed', itemId: existingItemId, created: false };
      return { ok: true, itemId: existingItemId, created: false };
    }

    const createData: any = await mondayRequest(
      token,
      `mutation ($boardId: ID!, $groupId: String, $itemName: String!, $columnValues: JSON) {
        create_item (board_id: $boardId, group_id: $groupId, item_name: $itemName, column_values: $columnValues, create_labels_if_missing: true) { id }
      }`,
      {
        boardId,
        groupId: subscriberGroupId || null,
        itemName: payment.fullName || payment.email || payment.phone || 'מנוי חדש - Grow',
        columnValues: JSON.stringify(columnValues),
      }
    );

    const newItemId = createData?.data?.create_item?.id;
    if (newItemId) {
      await mondayRequest(
        token,
        `mutation ($itemId: ID!, $body: String!) { create_update (item_id: $itemId, body: $body) { id } }`,
        { itemId: newItemId, body: noteLines.join('\n') }
      ).catch((e) => console.error('Grow→Monday.com: נכשל הוספת עדכון למנוי חדש', e));
    }

    return { ok: true, itemId: newItemId, created: true };
  } catch (e) {
    console.error('שגיאה בסנכרון תשלום Grow ל-Monday.com', e);
    return { ok: false, reason: 'error' };
  }
}
