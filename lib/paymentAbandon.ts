import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToAdmins } from '@/lib/webPush';
import { isPhoneBlocked } from '@/lib/blockedContacts';

// התראה לשירן על "נטישה בתשלום": מישהו/י לחץ/ה "המשך לתשלום" בדף ה-₪1 ועבר/ה ל-Grow, ואחרי
// שעה עדיין לא שילם/ה. ביקשה שירן 29.11 אחרי ששני לידים מטופס הפייסבוק הגיעו ל-Grow ולא שילמו -
// כדי לפנות אליהם בזמן שזה עוד חם (היא שולחת בעצמה, שום דבר לא יוצא מהוואטסאפ שלה אוטומטית).
// מי שהגיע/ה מטופס הלידים בפייסבוק (src=fb_form) עובר/ת ישר ל-Grow בלי למלא שוב שם ונייד, אז
// מזהים אותו/ה לפי הליד האחרון שנכנס למאנדיי מטופס בדקות שלפני הלחיצה.

function digits9(raw: string | null | undefined) {
  return (raw || '').replace(/\D/g, '').slice(-9);
}

export async function recordPaymentAttempt(phone: string | null | undefined, name: string | null | undefined, source: string | null | undefined) {
  await supabaseAdmin.from('payment_attempts').insert({
    phone_normalized: digits9(phone) || null,
    name: (name || '').trim().slice(0, 80) || null,
    source: (source || '').trim().slice(0, 100) || 'direct',
  });
}

// שילם/ה? לפי טלפון, או לפי שם זהה של מנוי/ה שהצטרף/ה אחרי הלחיצה על התשלום
// (מי שהקליד/ה טלפון עם טעות בדף ה-₪1 ושילם/ה עם הנכון - אביב ונטורה, 1.12.2026)
async function isPaid(phone9: string, name?: string | null, since?: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from('profiles').select('phone, full_name, trial_price_used, subscription_status, subscription_started_at');
  const nn = (v: string | null | undefined) => (v || '').replace(/\s+/g, ' ').trim();
  const target = nn(name);
  return (data || []).some((p) => {
    const paid = p.trial_price_used || p.subscription_status === 'active';
    if (!paid) return false;
    if (digits9(p.phone) === phone9) return true;
    return target.length >= 4 && nn(p.full_name) === target && !!since && !!p.subscription_started_at && p.subscription_started_at >= since;
  });
}

async function notifiedRecently(phone9: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from('payment_attempts').select('id').eq('phone_normalized', phone9).eq('outcome', 'notified')
    .gte('resolved_at', new Date(Date.now() - 24 * 3600_000).toISOString()).limit(1);
  return !!data?.length;
}

async function monday(query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: process.env.MONDAY_API_TOKEN || '' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json?.errors) throw new Error(JSON.stringify(json.errors));
  return json;
}

const ABANDON_COLUMN_TITLE = 'התחיל תשלום ולא שילם';

// ביקשה שירן 29.11: מי שהתחיל תשלום ולא שילם צריך להופיע ב"לידים חדשים" עם סטטוס "התחיל תשלום ולא שילם"
// (שינוי סטטוס על כרטיס בקבוצה אחרת לא נראה לה). אבל אם כבר יש לו כרטיס ב"לידים חדשים" - למשל הכרטיס
// "דף ₪1 - בדרך לתשלום" שנפתח דקות קודם כשמילא שם ונייד - מעדכנים את הכרטיס הזה ולא פותחים כפול
// (אורי גור 29.11 קיבל שני כרטיסים). כרטיס חדש נפתח רק אם אין לו כרטיס ב"לידים חדשים".
const NEW_LEADS_GROUP = 'לידים חדשים';
async function markInMonday(phone9: string, name: string | null, source: string | null, at: Date) {
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!process.env.MONDAY_API_TOKEN || !boardId) return;
  const schema = await monday(`query ($b: ID!) { boards(ids: [$b]) { columns { id title type } groups { id title } } }`, { b: boardId });
  const board = schema?.data?.boards?.[0];
  const cols: { id: string; title: string; type: string }[] = board?.columns || [];
  const phoneCol = cols.find((c) => c.type === 'phone')?.id;
  const dateCol = cols.find((c) => c.title === ABANDON_COLUMN_TITLE)?.id;
  const campaignCol = cols.find((c) => c.title === 'campaign_name')?.id;
  const statusCol = cols.find((c) => c.title === 'סטטוס טיפול')?.id || 'status';
  const leadGroup = (board?.groups || []).find((g: { title: string }) => g.title === NEW_LEADS_GROUP)?.id;
  if (!phoneCol) return;
  const hits: { id: string; name: string; group: string; created: string }[] = [];
  let cursor: string | null = null;
  do {
    const page: any = await monday(
      `query ($b: ID!, $c: String, $cols: [String!]) { boards(ids: [$b]) { items_page(limit: 200, cursor: $c) { cursor items { id name created_at group { title } column_values(ids: $cols) { text } } } } }`,
      { b: boardId, c: cursor, cols: [phoneCol] }
    );
    const ip = page?.data?.boards?.[0]?.items_page;
    for (const it of ip?.items || []) {
      if (digits9(it.column_values?.[0]?.text) === phone9) hits.push({ id: it.id, name: it.name, group: it.group?.title || '', created: it.created_at || '' });
    }
    cursor = ip?.cursor || null;
  } while (cursor);
  hits.sort((a, b) => b.created.localeCompare(a.created));
  const inNewLeads = hits.find((h) => h.group === NEW_LEADS_GROUP);
  const other = hits.find((h) => h.group !== NEW_LEADS_GROUP);
  const cv: Record<string, unknown> = { [statusCol]: { label: ABANDON_COLUMN_TITLE } };
  if (dateCol) cv[dateCol] = { date: at.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) };
  const note = `💳 נכנס לתשלום ב-Grow (${at.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}${source ? `, מקור: ${source}` : ''}) ואחרי שעה עדיין לא שילם. כדאי לפנות.`;
  if (inNewLeads) {
    await monday(
      `mutation ($b: ID!, $i: ID!, $cv: JSON!) { change_multiple_column_values(board_id: $b, item_id: $i, column_values: $cv, create_labels_if_missing: true) { id } }`,
      { b: boardId, i: inNewLeads.id, cv: JSON.stringify(cv) }
    );
    await monday(`mutation ($i: ID!, $body: String!) { create_update(item_id: $i, body: $body) { id } }`, { i: inNewLeads.id, body: note }).catch(() => {});
    return;
  }
  // שירן 10.12 (קובי טוביה: כרטיס ב"בווטסאפ אבל לא מנוי" + כרטיס חדש ב"לידים חדשים"): לא פותחים כפול.
  // יש לו כבר כרטיס בקבוצה אחרת - מעבירים את אותו כרטיס ל"לידים חדשים" ומעדכנים בו את הסטטוס,
  // כך שכל ההיסטוריה שלו נשארת בכרטיס אחד. חריג: קבוצות "הסר" - לא נוגעים ולא פונים
  if (other && !/הסר/.test(other.group) && leadGroup) {
    await monday(`mutation ($i: ID!, $g: String!) { move_item_to_group(item_id: $i, group_id: $g) { id } }`, { i: other.id, g: leadGroup });
    await monday(
      `mutation ($b: ID!, $i: ID!, $cv: JSON!) { change_multiple_column_values(board_id: $b, item_id: $i, column_values: $cv, create_labels_if_missing: true) { id } }`,
      { b: boardId, i: other.id, cv: JSON.stringify(cv) }
    );
    await monday(`mutation ($i: ID!, $body: String!) { create_update(item_id: $i, body: $body) { id } }`, { i: other.id, body: `${note}\nהכרטיס הועבר מ"${other.group}" ל"לידים חדשים".` }).catch(() => {});
    return;
  }
  if (other && /הסר/.test(other.group)) return;
  cv[phoneCol] = { phone: `972${phone9}`, countryShortName: 'IL' };
  if (campaignCol) cv[campaignCol] = `דף ₪1 - התחיל תשלום ולא שילם${source ? ` (${source})` : ''}`;
  const created = await monday(
    `mutation ($b: ID!, $g: String, $n: String!, $cv: JSON) { create_item(board_id: $b, group_id: $g, item_name: $n, column_values: $cv, create_labels_if_missing: true) { id } }`,
    { b: boardId, g: leadGroup || null, n: name || other?.name || `0${phone9}`, cv: JSON.stringify(cv) }
  );
  const itemId = created?.data?.create_item?.id;
  if (itemId) await monday(`mutation ($i: ID!, $body: String!) { create_update(item_id: $i, body: $body) { id } }`, { i: itemId, body: note + (other ? `\nכבר יש לו כרטיס במאנדיי: "${other.name}" בקבוצה "${other.group}".` : '') });
  if (other) {
    await monday(`mutation ($i: ID!, $body: String!) { create_update(item_id: $i, body: $body) { id } }`, { i: other.id, body: `💳 התחיל תשלום ולא שילם - נפתח ליד חדש ב"לידים חדשים".` }).catch(() => {});
  }
}

// ליד מטופס פייסבוק שנכנס למאנדיי סביב הלחיצה (עד 30 דק' לפני, או עד 30 דק' אחרי - אם האינטגרציה
// של מטא→מאנדיי איטית). כמה מועמדים - לוקחים את הקרוב ביותר בזמן
async function matchFormLead(clickedAt: Date): Promise<{ name: string; phone: string } | null> {
  const token = process.env.MONDAY_API_TOKEN;
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!token || !boardId) return null;
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify({
      query: `query ($b: ID!) { boards(ids: [$b]) { items_page(limit: 25, query_params: {order_by: [{column_id: "__creation_log__", direction: desc}]}) { items { name created_at column_values(ids: ["contact_phone", "text_mm9f5fzk"]) { id text } } } } }`,
      variables: { b: boardId },
    }),
  });
  const json = await res.json().catch(() => null);
  const items: { name: string; created_at: string; column_values: { id: string; text: string | null }[] }[] = json?.data?.boards?.[0]?.items_page?.items || [];
  const t = clickedAt.getTime();
  const hit = items
    .filter((it) => {
      const c = new Date(it.created_at).getTime();
      const form = it.column_values.find((v) => v.id === 'text_mm9f5fzk')?.text;
      return !!form && c <= t + 30 * 60_000 && c >= t - 30 * 60_000;
    })
    .sort((x, y) => Math.abs(new Date(x.created_at).getTime() - t) - Math.abs(new Date(y.created_at).getTime() - t))[0];
  if (!hit) return null;
  return { name: hit.name, phone: hit.column_values.find((v) => v.id === 'contact_phone')?.text || '' };
}

export async function runPaymentAbandonCheck() {
  const now = Date.now();
  const { data: attempts } = await supabaseAdmin
    .from('payment_attempts')
    .select('id, phone_normalized, name, source, created_at')
    .is('resolved_at', null)
    .lte('created_at', new Date(now - 60 * 60_000).toISOString())
    .gte('created_at', new Date(now - 6 * 3600_000).toISOString());
  const results: Record<string, unknown>[] = [];
  const notifiedPhones = new Set<string>();
  for (const a of attempts || []) {
    let phone9 = a.phone_normalized as string | null;
    let name = a.name as string | null;
    if (!phone9) {
      const lead = await matchFormLead(new Date(a.created_at)).catch(() => null);
      if (lead) { phone9 = digits9(lead.phone); name = lead.name; }
    }
    let outcome = 'unknown';
    if (phone9 && (await isPhoneBlocked(phone9))) outcome = 'blocked';
    else if (phone9 && (await isPaid(phone9, name, a.created_at))) outcome = 'paid';
    else if (phone9 && (notifiedPhones.has(phone9) || (await notifiedRecently(phone9)))) outcome = 'duplicate';
    else if (!phone9) {
      // שירן 13.12: התראה על מישהו שאי אפשר לזהות לא עוזרת לה - לא שולחים; מופיע בצ'קליסט בבורד כ"לא מזוהה"
      outcome = 'unidentified';
    } else {
      const who = name || (a.source === 'fb_form' ? 'ליד מטופס הפייסבוק' : 'מישהו');
      const phoneLine = phone9 ? ` · 0${phone9}` : '';
      const from = a.source === 'fb_form' ? ' (מטופס הלידים בפייסבוק)' : '';
      await sendPushToAdmins(
        { title: `💳 ${who} התחיל תשלום ולא סיים`, body: `לחץ על "המשך לתשלום" לפני שעה${from} ולא השלים ב-Grow${phoneLine}.${' מופיע בצ\'קליסט בבורד ("התחילו תשלום ולא סיימו"), והכרטיס שלו ב"לידים חדשים" מסומן.'}`, url: '/admin' },
        'announcement',
        `abandon-${a.id}`
      );
      outcome = 'notified';
      if (phone9) {
        notifiedPhones.add(phone9);
        await markInMonday(phone9, name, a.source, new Date(a.created_at)).catch((e) => console.error('payment-abandon: סימון במאנדיי נכשל', e));
      }
    }
    await supabaseAdmin.from('payment_attempts').update({ resolved_at: new Date().toISOString(), outcome, phone_normalized: phone9, name }).eq('id', a.id);
    results.push({ id: a.id, outcome });
  }
  return results;
}
