/* eslint-disable @typescript-eslint/no-explicit-any */
import { isQuietNow } from '@/lib/quietHours';
import { supabaseAdmin } from '@/lib/instantLogin';
import { entitlementOrFilter } from '@/lib/entitlement';
import { normalizePhone, normalizeEmail } from '@/lib/webPush';
import { optoutToken } from '@/lib/deadlineCampaign';
import { campaignBudgetLeft } from '@/lib/emailSeries';

// מייל "הקבוצה נסגרה - ממשיכים באתר + ערוץ חדש" (שירן 15.12.2026, הטקסט שלה מלוח המודעות).
// נמענים - שירן אישרה: מנויים פעילים באתר + במאנדיי: קבוצת סוחרים, קבוצת עדכונים, בווטאפ אבל לא מנוי,
// לידים חדשים, נרשם וביטל, לידים לא רלוונטים.
// אסור בהחלט (שירן 15.12, "קריטי"): נרשמים לקורסים, לידים כפולים, נרשם ביטל וביקש הסר, הסר - מדברים עסקאות,
// וכל כרטיס בסטטוס "הסר". מי שמופיע/ה באחת מהן (לפי מייל או נייד) - בחוץ, גם אם יש לו/ה כרטיס בקבוצה מותרת.
// בנוסף בחוץ: מי שהסיר/ה עצמו/ה מהמיילים ואנשי קשר חסומים.
// נשלח במנות יומיות (cron 17:30) לפי המכסה של שירות הדיוור, כדי לא לחסום את מיילי הכניסה לאתר.
// עותק אחד לשירן בתחילת המנה הראשונה. כל שליחה נרשמת ב-email_campaign_sends - אף אחד לא מקבל פעמיים.

export const CAMPAIGN_ID = 'group-closed-1512';
const SITE = 'https://www.shirandimor.com';
const CHANNEL = 'https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21';
const BOARD = '1815901970';
const SHIRAN = 'shiran@shirandimor.com';
const MAX_PER_DAY = 100;
export const SUBJECT = 'עדכון קטן - ממשיכים כרגיל באתר עם ערוץ חדש 🥰';

const ALLOWED: Record<string, string> = {
  new_group95562: 'קבוצת סוחרים',
  group_mkt2qgws: 'קבוצת עדכונים',
  group_mm97ev9a: 'בווטאפ אבל לא מנוי',
  group_mkyp6tm7: 'לידים חדשים',
  group_mknpf333: 'נרשם וביטל',
  group_mkp6khf3: 'לידים לא רלוונטים',
};
const FORBIDDEN = ['group_mkpd3pd3', 'group_mkp5k90f', 'group_mm0w4x7', 'group_mkp6ahax'];
const ORDER = ['מנוי באתר', 'קבוצת סוחרים', 'קבוצת עדכונים', 'בווטאפ אבל לא מנוי', 'לידים חדשים', 'נרשם וביטל', 'לידים לא רלוונטים'];

type Item = { id: string; group: string; email: string; phone: string; status: string };
type Recipient = { email: string; itemId: string; group: string };

async function monday(query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: process.env.MONDAY_API_TOKEN || '', 'API-Version': '2024-10' },
    body: JSON.stringify({ query, variables }),
  });
  const j = await res.json();
  if (j.errors) throw new Error(`monday: ${JSON.stringify(j.errors).slice(0, 200)}`);
  return j;
}

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e) && !/@no-email\./.test(e);

export async function groupClosedRecipients() {
  const items: Item[] = [];
  let cursor: string | null = null;
  let first = true;
  do {
    const j: any = first
      ? await monday(`query ($b: [ID!]) { boards(ids: $b) { items_page(limit: 500) { cursor items { id group { id } column_values(ids: ["contact_email","contact_phone","status"]) { id text } } } } }`, { b: [BOARD] })
      : await monday(`query ($c: String!) { next_items_page(limit: 500, cursor: $c) { cursor items { id group { id } column_values(ids: ["contact_email","contact_phone","status"]) { id text } } } }`, { c: cursor });
    const page: any = first ? j.data?.boards?.[0]?.items_page : j.data?.next_items_page;
    if (!page) throw new Error('monday: לא הצלחתי לקרוא את הלוח');
    for (const it of page.items) {
      const v = (id: string) => (it.column_values.find((c: { id: string; text: string | null }) => c.id === id)?.text || '').trim();
      items.push({ id: it.id, group: it.group.id, email: normalizeEmail(v('contact_email')), phone: normalizePhone(v('contact_phone')), status: v('status') });
    }
    cursor = page.cursor || null;
    first = false;
  } while (cursor);
  if (items.length < 1000) throw new Error(`monday: נקראו רק ${items.length} כרטיסים - עוצרים ליתר ביטחון`);

  const banned = items.filter((i) => FORBIDDEN.includes(i.group) || /הסר/.test(i.status));
  const banEmails = new Set(banned.map((i) => i.email).filter(Boolean));
  const banPhones = new Set(banned.map((i) => i.phone).filter(Boolean));

  const [{ data: subs }, { data: blocked }, { data: optouts }, { data: sent }] = await Promise.all([
    supabaseAdmin.from('profiles').select('email, phone').or(entitlementOrFilter()),
    supabaseAdmin.from('blocked_contacts').select('phone_normalized'),
    supabaseAdmin.from('email_optouts').select('email'),
    supabaseAdmin.from('email_campaign_sends').select('email').eq('campaign', CAMPAIGN_ID),
  ]);
  const blockedPhones = new Set((blocked || []).map((b) => normalizePhone(b.phone_normalized)).filter(Boolean));
  const optedOut = new Set((optouts || []).map((o) => normalizeEmail(o.email)));
  const already = new Set((sent || []).map((s) => normalizeEmail(s.email)));

  const out = new Map<string, Recipient>();
  const consider = (email: string, phone: string, itemId: string, group: string) => {
    if (!email || !validEmail(email)) return;
    if (banEmails.has(email) || (phone && banPhones.has(phone))) return;
    if (phone && blockedPhones.has(phone)) return;
    if (optedOut.has(email) || out.has(email)) return;
    out.set(email, { email, itemId, group });
  };
  for (const s of subs || []) consider(normalizeEmail(s.email), normalizePhone(s.phone), '', 'מנוי באתר');
  for (const it of items) if (ALLOWED[it.group]) consider(it.email, it.phone, it.id, ALLOWED[it.group]);

  const all = [...out.values()].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
  const perGroup: Record<string, number> = {};
  for (const r of all) perGroup[r.group] = (perGroup[r.group] || 0) + 1;
  return { total: all.length, perGroup, sentBefore: already.size, pending: all.filter((r) => !already.has(r.email)) };
}

function html(email: string) {
  const unsub = `${SITE}/api/email-optout?e=${encodeURIComponent(email)}&t=${optoutToken(email)}`;
  const p = (t: string) => `<p style="font-size:15px;color:#F2EFF1;line-height:1.75;margin:0 0 14px;">${t}</p>`;
  const btn = (href: string, label: string, bg: string, fg: string) =>
    `<a href="${href}" style="display:block;text-align:center;background:${bg};color:${fg};text-decoration:none;font-weight:700;font-size:16px;padding:14px;border-radius:10px;margin:4px 0 20px;">${label}</a>`;
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${SUBJECT}</title></head><body style="margin:0;padding:0;">
  <div dir="rtl" style="font-family: Arial, Helvetica, sans-serif; background:#121013; padding:24px 12px;">
    <div style="max-width:600px;margin:0 auto;background:#211F23;border-radius:14px;overflow:hidden;border:1px solid #332E35;">
      <div style="background:#17151A;padding:22px;text-align:center;">
        <img src="${SITE}/shiran-photo.jpg" width="56" height="56" alt="שירן דימור" style="width:56px;height:56px;border-radius:50%;object-fit:cover;border:2px solid #FF2D78;margin-bottom:10px;" />
        <div style="color:#fff;font-size:18px;font-weight:700;">מסחר <span style="color:#FF2D78;">אחראי</span> במניות</div>
      </div>
      <div style="padding:24px;">
        ${p('היי חברים,')}
        ${p('ווטסאפ שוב החליטה לעשות לי בעיות וסגרה לי את הקבוצה.<br/>מבחינתנו הכול ממשיך כרגיל באתר (ושוב מזכירה לא לשכוח לאשר עדכונים בזמן אמת דרך הפעמון 🔔)')}
        ${btn(SITE, 'לאתר 👈', 'linear-gradient(90deg,#FF2D78,#FFB648)', '#1A181C')}
        ${p('בנוסף, פתחתי לנו ערוץ חדש - מוזמנים להצטרף 👇')}
        ${btn(CHANNEL, 'להצטרפות לערוץ הווטסאפ', '#25D366', '#0B2E17')}
        ${p('נ.ב. מכירים מישהו במטא או בווטסאפ שיעזור לי לפתור את כאב הראש הזה אחת ולתמיד? מבטיחה לו ליווי לחצי שנה במתנה ☺️')}
        ${p('יאללה, מתראים באתר ובערוץ<br/>שבוע נפלא ושקט לכולנו<br/>שירן')}
        <p style="font-size:12px;color:#8A8389;line-height:1.6;margin:22px 0 0;">קיבלת את המייל כי היית בקשר איתי דרך האתר או הקהילה "מדברים עסקאות".<br/>שירן דימור, מסחר אחראי במניות · shirandimor.com · shiran@shirandimor.com<br/><a href="${unsub}" style="color:#8A8389;">להסרה מרשימת התפוצה בלחיצה אחת</a></p>
      </div>
    </div>
  </div></body></html>`;
}

function text(email: string) {
  return [
    'היי חברים,',
    'ווטסאפ שוב החליטה לעשות לי בעיות וסגרה לי את הקבוצה.\nמבחינתנו הכול ממשיך כרגיל באתר (ושוב מזכירה לא לשכוח לאשר עדכונים בזמן אמת דרך הפעמון 🔔)',
    `לאתר: ${SITE}`,
    `בנוסף, פתחתי לנו ערוץ חדש - מוזמנים להצטרף: ${CHANNEL}`,
    'נ.ב. מכירים מישהו במטא או בווטסאפ שיעזור לי לפתור את כאב הראש הזה אחת ולתמיד? מבטיחה לו ליווי לחצי שנה במתנה ☺️',
    'יאללה, מתראים באתר ובערוץ\nשבוע נפלא ושקט לכולנו\nשירן',
    `---\nשירן דימור, מסחר אחראי במניות · shiran@shirandimor.com\nלהסרה: ${SITE}/api/email-optout?e=${encodeURIComponent(email)}&t=${optoutToken(email)}`,
  ].join('\n\n');
}

async function sendBatch(apiKey: string, list: Recipient[], subjectPrefix = '') {
  const res = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(list.map((r) => {
      const unsub = `${SITE}/api/email-optout?e=${encodeURIComponent(r.email)}&t=${optoutToken(r.email)}`;
      return {
        from: 'שירן דימור - מסחר אחראי במניות <noreply@shirandimor.com>',
        reply_to: SHIRAN,
        to: r.email,
        subject: subjectPrefix + SUBJECT,
        html: html(r.email),
        text: text(r.email),
        headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      };
    })),
  });
  return res.ok ? '' : `${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`;
}

export async function runGroupClosedEmail(opts: { dryRun?: boolean } = {}) {
  const { total, perGroup, sentBefore, pending } = await groupClosedRecipients();
  if (!opts.dryRun && isQuietNow()) return { dryRun: false, total, perGroup, sentBefore, pending: pending.length, sent: 0 };
  if (opts.dryRun || pending.length === 0) return { dryRun: !!opts.dryRun, total, perGroup, sentBefore, pending: pending.length, sent: 0 };
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('RESEND_API_KEY חסר');
  let budget = Math.min(MAX_PER_DAY, await campaignBudgetLeft());
  const log: string[] = [];
  // עותק לשירן - פעם אחת, במנה הראשונה
  if (sentBefore === 0 && budget > 0) {
    const err = await sendBatch(apiKey, [{ email: SHIRAN, itemId: '', group: 'עותק' }], '[העתק לשירן] ');
    if (err) log.push(`עותק לשירן נכשל: ${err}`); else budget -= 1;
  }
  const list = pending.filter((r) => r.email !== SHIRAN).slice(0, budget);
  let sent = 0;
  for (let i = 0; i < list.length; i += 50) {
    const batch = list.slice(i, i + 50);
    const err = await sendBatch(apiKey, batch);
    if (err) { log.push(`שירות הדיוור: ${err}`); break; }
    sent += batch.length;
    await supabaseAdmin.from('email_campaign_sends').insert(batch.map((r) => ({ campaign: CAMPAIGN_ID, email: r.email, monday_item_id: r.itemId || null })));
  }
  const left = pending.length - sent;
  await supabaseAdmin.from('agent_runs').insert({
    agent_key: 'email_campaigns', status: log.length ? 'warn' : 'ok', needs_shiran: false,
    summary: `מייל "הקבוצה נסגרה": נשלח היום ל-${sent}, נשארו ${left} למנות הבאות${log.length ? ` · ${log.join(' · ')}` : ''}`,
  }).then(() => {}, () => {});
  return { total, perGroup, sentBefore, sent, left, log };
}
