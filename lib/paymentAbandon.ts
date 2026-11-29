import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToAdmins } from '@/lib/webPush';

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

async function isPaid(phone9: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from('profiles').select('phone, trial_price_used, subscription_status');
  return (data || []).some((p) => digits9(p.phone) === phone9 && (p.trial_price_used || p.subscription_status === 'active'));
}

async function notifiedRecently(phone9: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from('payment_attempts').select('id').eq('phone_normalized', phone9).eq('outcome', 'notified')
    .gte('resolved_at', new Date(Date.now() - 24 * 3600_000).toISOString()).limit(1);
  return !!data?.length;
}

// הליד האחרון מטופס פייסבוק שנכנס למאנדיי עד 20 דק' לפני הלחיצה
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
  const hit = items.find((it) => {
    const c = new Date(it.created_at).getTime();
    const form = it.column_values.find((v) => v.id === 'text_mm9f5fzk')?.text;
    return !!form && c <= t + 60_000 && c >= t - 20 * 60_000;
  });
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
    if (phone9 && (await isPaid(phone9))) outcome = 'paid';
    else if (phone9 && (notifiedPhones.has(phone9) || (await notifiedRecently(phone9)))) outcome = 'duplicate';
    else {
      const who = name || 'מישהו/י';
      const phoneLine = phone9 ? ` · 0${phone9}` : '';
      const from = a.source === 'fb_form' ? ' (מטופס הלידים בפייסבוק)' : '';
      await sendPushToAdmins(
        { title: `💳 ${who} התחיל/ה תשלום ולא סיים/ה`, body: `לחץ/ה על "המשך לתשלום" לפני שעה${from} ולא השלים/ה ב-Grow${phoneLine}. אולי שווה הודעה קצרה ממך.`, url: '/admin' },
        'announcement',
        `abandon-${a.id}`
      );
      outcome = 'notified';
      if (phone9) notifiedPhones.add(phone9);
    }
    await supabaseAdmin.from('payment_attempts').update({ resolved_at: new Date().toISOString(), outcome, phone_normalized: phone9, name }).eq('id', a.id);
    results.push({ id: a.id, outcome });
  }
  return results;
}
