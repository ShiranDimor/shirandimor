import { isQuietNow } from '@/lib/quietHours';
import { supabaseAdmin } from '@/lib/instantLogin';
import { entitlementOrFilter } from '@/lib/entitlement';
import { normalizePhone, normalizeEmail } from '@/lib/webPush';
import { optoutToken } from '@/lib/deadlineCampaign';

// מייל חד-פעמי "חוזרים / מצטרפים" (שירן 2.12.2026) - רק לשלוש קבוצות במאנדיי: "קבוצת עדכונים",
// "נרשם וביטל", "לידים לא רלוונטים". אף אחד מחוץ לקבוצות האלה לא מקבל אותו.
// תוכן: חודש ראשון ב-₪1 + לינק לקבוצת הווטסאפ (לינק בלבד - שום חיבור לווטסאפ).
// סינון: בלי מייל תקין, סטטוס "הסר", מנוי/ה פעיל/ה, איש קשר חסום, מי שהסיר/ה עצמו/ה מהמיילים,
// מי שכבר ניצל/ה גם את החזרה ב-₪1 (winback_trial_used_at) וכפילויות. כל שליחה נרשמת ב-winback_email_sends
// (לא שולחים פעמיים), ובמאנדיי מסומן "שלחתי ווטסאפ" = תאריך השליחה (שירן ביקשה).
// תאימות לחוק הספאם: "פרסומת" בתחילת הנושא, פרטי השולחת, לינק הסרה + List-Unsubscribe בלחיצה אחת.

const SITE = 'https://www.shirandimor.com';
const BOARD = '1815901970';
const GROUPS: Record<string, string> = { group_mkt2qgws: 'קבוצת עדכונים', group_mknpf333: 'נרשם וביטל', group_mkp6khf3: 'לידים לא רלוונטים' };
const WA_DATE_COL = 'date_mm0c2z84';
// קבוצות "הסר" - אף אחד מהן לא מקבל מייל, גם אם אותו אדם מופיע בעוד כרטיס בקבוצה אחרת (לפי מייל או נייד)
const REMOVE_GROUPS = ['group_mkp6ahax', 'group_mm0w4x7'];
export const WINBACK_SUBJECT = 'פרסומת | הדלת פתוחה: חודש ראשון ב-₪1';

type Recipient = { email: string; first: string; itemId: string; group: string; fixedFrom?: string };

// שגיאות כתיב נפוצות בדומיין - מתקנים (שירן ביקשה 2.12: "תתקן ל-gmail ותוסיף אותם")
function fixDomain(e: string) {
  return e
    .replace(/@(gmai|gmal|gimal|gamil|gmil|gmial|gnail|gmali|gmaill)\.(com|co\.il)$/, '@gmail.com')
    .replace(/@gmail\.co$/, '@gmail.com')
    .replace(/@(walal|wala|wallla)\.(com|co\.il)$/, '@walla.$2');
}

async function monday(query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: process.env.MONDAY_API_TOKEN || '', 'API-Version': '2024-10' },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

function firstName(raw: string) {
  const clean = raw.replace(/\(.*?\)/g, ' ').replace(/[^֐-׿a-zA-Z' -]/g, ' ').trim();
  const f = clean.split(/\s+/)[0] || '';
  return f.length >= 2 && f.length <= 14 ? f : '';
}

// ignoreWinbackSent: לסדרת המיילים - רשימת הבסיס (אותן קבוצות ואותם סינונים) בלי קשר למי שקיבל את מייל 'הדלת פתוחה'
export async function winbackRecipients(opts: { ignoreWinbackSent?: boolean } = {}) {
  const items: { id: string; name: string; group: string; email: string; phone: string; status: string }[] = [];
  for (const gid of [...Object.keys(GROUPS), ...REMOVE_GROUPS]) {
    let cursor: string | null = null;
    let first = true;
    do {
      const data: any = first
        ? await monday(`query ($b: [ID!], $g: [String]) { boards(ids: $b) { groups(ids: $g) { items_page(limit: 500) { cursor items { id name column_values(ids: ["contact_email","contact_phone","status"]) { id text } } } } } }`, { b: [BOARD], g: [gid] })
        : await monday(`query ($c: String!) { next_items_page(limit: 500, cursor: $c) { cursor items { id name column_values(ids: ["contact_email","contact_phone","status"]) { id text } } } }`, { c: cursor });
      const page = first ? data?.data?.boards?.[0]?.groups?.[0]?.items_page : data?.data?.next_items_page;
      if (!page) throw new Error(`מאנדיי לא זמין כרגע (כנראה המכסה היומית) - מתחדש בלילה, אין צורך לעשות כלום (${GROUPS[gid] || gid})`);
      for (const it of page.items || []) {
        const v = (k: string) => (it.column_values || []).find((c: { id: string }) => c.id === k)?.text || '';
        items.push({ id: it.id, name: it.name, group: GROUPS[gid] || 'REMOVE', email: v('contact_email'), phone: v('contact_phone'), status: v('status') });
      }
      cursor = page.cursor || null;
      first = false;
    } while (cursor);
  }

  const [{ data: subs }, { data: blocked }, { data: optouts }, { data: winbackUsed }, { data: sent }] = await Promise.all([
    supabaseAdmin.from('profiles').select('email, phone').or(entitlementOrFilter()),
    supabaseAdmin.from('blocked_contacts').select('phone_normalized'),
    supabaseAdmin.from('email_optouts').select('email'),
    supabaseAdmin.from('profiles').select('email, phone').not('winback_trial_used_at', 'is', null),
    supabaseAdmin.from('winback_email_sends').select('email'),
  ]);
  const subEmails = new Set((subs || []).map((s) => normalizeEmail(s.email)));
  const subPhones = new Set((subs || []).map((s) => normalizePhone(s.phone)).filter(Boolean));
  const blockedPhones = new Set((blocked || []).map((b) => normalizePhone(b.phone_normalized)).filter(Boolean));
  const optedOut = new Set((optouts || []).map((o) => normalizeEmail(o.email)));
  const usedEmails = new Set((winbackUsed || []).map((p) => normalizeEmail(p.email)));
  const usedPhones = new Set((winbackUsed || []).map((p) => normalizePhone(p.phone)).filter(Boolean));
  const alreadySent = new Set((sent || []).map((s) => normalizeEmail(s.email)));

  const removeEmails = new Set(items.filter((i) => i.group === 'REMOVE' || /הסר/.test(i.status)).map((i) => normalizeEmail(i.email)).filter(Boolean));
  const removePhones = new Set(items.filter((i) => i.group === 'REMOVE' || /הסר/.test(i.status)).map((i) => normalizePhone(i.phone)).filter(Boolean));
  const removedList: { name: string; email: string; group: string; why: string }[] = [];
  const skipped: Record<string, number> = { noEmail: 0, removeStatus: 0, activeSubscriber: 0, blocked: 0, optedOut: 0, usedBothTrials: 0, duplicate: 0, alreadySent: 0 };
  const out = new Map<string, Recipient>();
  const perGroup: Record<string, number> = {};
  for (const it of items) {
    if (it.group === 'REMOVE') continue;
    const raw = normalizeEmail(it.email);
    const e = fixDomain(raw);
    const ph = normalizePhone(it.phone);
    if (!e || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e) || /@no-email\./.test(e)) { skipped.noEmail++; continue; }
    // סטטוס "הסר" על הכרטיס עצמו - תמיד בחוץ. מופיע/ה גם בקבוצת "הסר" אחרת - בחוץ, חוץ ממי שנמצא/ת
    // בקבוצת עדכונים: שם זה אומר שפנה/תה אלינו שוב מאז (שירן 2.12.2026), אז מותר
    const inRemove = removeEmails.has(e) || removeEmails.has(raw) || (ph && removePhones.has(ph));
    if (/הסר/.test(it.status) || (inRemove && it.group !== 'קבוצת עדכונים')) {
      skipped.removeStatus++;
      removedList.push({ name: it.name, email: e, group: it.group, why: /הסר/.test(it.status) ? 'סטטוס "הסר" על הכרטיס' : 'מופיע גם בקבוצת "הסר"' });
      continue;
    }
    if (subEmails.has(e) || (ph && subPhones.has(ph))) { skipped.activeSubscriber++; continue; }
    if (ph && blockedPhones.has(ph)) { skipped.blocked++; continue; }
    if (optedOut.has(e)) { skipped.optedOut++; continue; }
    if (usedEmails.has(e) || (ph && usedPhones.has(ph))) { skipped.usedBothTrials++; continue; }
    if (!opts.ignoreWinbackSent && alreadySent.has(e)) { skipped.alreadySent++; continue; }
    if (out.has(e)) { skipped.duplicate++; continue; }
    out.set(e, { email: e, first: firstName(it.name), itemId: it.id, group: it.group, ...(raw !== e ? { fixedFrom: raw } : {}) });
    perGroup[it.group] = (perGroup[it.group] || 0) + 1;
  }
  return { totalInGroups: items.filter((i) => i.group !== 'REMOVE').length, recipients: [...out.values()], perGroup, skipped, removedList };
}

// קבוצת הווטסאפ ששירן נתנה (2.12.2026). לינק בלבד בתוך המייל - שום חיבור לווטסאפ
const WA_GROUP_URL = 'https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21';
let waOverride = '';
function waLink() {
  return WA_GROUP_URL || process.env.WHATSAPP_GROUP_INVITE_URL || waOverride; // 18.12: הקבוצה נסגרה - תמיד הערוץ, גם אם נשאר משתנה סביבה ישן
}

export function winbackHtml(email: string, first: string) {
  const join = `${SITE}/subscribe?src=winback_email`;
  const wa = waLink();
  const unsub = `${SITE}/api/email-optout?e=${encodeURIComponent(email)}&t=${optoutToken(email)}`;
  const p = (t: string) => `<p style="font-size:15px;color:#F2EFF1;line-height:1.75;margin:0 0 14px;">${t}</p>`;
  const li = (t: string) => `<li style="font-size:15px;color:#F2EFF1;line-height:1.7;margin:0 0 6px;">${t}</li>`;
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${WINBACK_SUBJECT}</title></head><body style="margin:0;padding:0;">
  <div dir="rtl" style="font-family: Arial, Helvetica, sans-serif; background:#121013; padding:24px 12px;">
    <div style="max-width:600px;margin:0 auto;background:#211F23;border-radius:14px;overflow:hidden;border:1px solid #332E35;">
      <div style="background:#17151A;padding:22px;text-align:center;">
        <img src="${SITE}/shiran-photo.jpg" width="56" height="56" alt="שירן דימור" style="width:56px;height:56px;border-radius:50%;object-fit:cover;border:2px solid #FF2D78;margin-bottom:10px;" />
        <div style="color:#fff;font-size:18px;font-weight:700;">מסחר <span style="color:#FF2D78;">אחראי</span> במניות</div>
      </div>
      <div style="padding:24px;">
        ${p(`היי${first ? ` ${first}` : ''},`)}
        ${p('אולי היית איתנו בקהילה בעבר, אולי השארת פרטים ועקבת מהצד. בכל מקרה, רציתי שזה יגיע אליך ישר ממני.')}
        ${p('עד סוף דצמבר פתחתי את הקהילה "מדברים עסקאות" עם <b>חודש ראשון ב-₪1</b>. גם למי שכבר היה איתנו.')}
        ${p('<b>מה מקבלים מהיום הראשון:</b>')}
        <ul style="margin:0 0 14px;padding:0 18px 0 0;">
          ${li('התראה לנייד על כל עסקה שאני פותחת: כניסה, סטופ, יעד, ומה ההיגיון')}
          ${li('לייבים של מסחר חי, שבהם אפשר לשאול אותי הכול')}
          ${li('ספריית שיעורים, מהבסיס ועד ניהול פוזיציה')}
          ${li('מחשבון גודל פוזיציה, כדי שכל עסקה תסכן בדיוק את מה שהחלטת')}
        </ul>
        ${p('אני לא מבטיחה שכל עסקה מרוויחה. אני מראה גם את ההפסדים, ואיך מנהלים אותם. זה מה שבאמת מלמד לסחור.')}
        <a href="${join}" style="display:block;text-align:center;background:linear-gradient(90deg,#FF2D78,#FFB648);color:#1A181C;text-decoration:none;font-weight:700;font-size:16px;padding:14px;border-radius:10px;margin:20px 0 8px;">אני רוצה להצטרף ב-₪1 ←</a>
        <p style="font-size:12.5px;color:#B8B1B6;line-height:1.6;margin:0 0 18px;text-align:center;">אחרי החודש הראשון ₪400 לחודש, ומבטלים בהודעה אחת לפני החיוב הבא.</p>
        ${wa ? `${p('וכדי לא לפספס אף עדכון, שווה להצטרף גם לערוץ הווטסאפ שלי:')}
        <a href="${wa}" style="display:block;text-align:center;background:#25D366;color:#0B2E17;text-decoration:none;font-weight:700;font-size:15px;padding:12px;border-radius:10px;margin:0 0 18px;">להצטרף לערוץ הווטסאפ ←</a>` : ''}
        ${p('מחכה לראות אותך בפנים,<br/>שירן')}
        <p style="font-size:12px;color:#8A8389;line-height:1.6;margin:22px 0 0;">זו לא המלצה להשקעה. קיבלת את המייל כי היית בקשר איתי דרך האתר או הקהילה "מדברים עסקאות".<br/>שירן דימור, מסחר אחראי במניות · shirandimor.com · shiran@shirandimor.com<br/><a href="${unsub}" style="color:#8A8389;">להסרה מרשימת התפוצה בלחיצה אחת</a></p>
      </div>
    </div>
  </div></body></html>`;
}

function winbackText(email: string, first: string) {
  const wa = waLink();
  return [
    `היי${first ? ` ${first}` : ''},`,
    'אולי היית איתנו בקהילה בעבר, אולי השארת פרטים ועקבת מהצד. בכל מקרה, רציתי שזה יגיע אליך ישר ממני.',
    'עד סוף דצמבר פתחתי את הקהילה "מדברים עסקאות" עם חודש ראשון ב-₪1. גם למי שכבר היה איתנו.',
    'מה מקבלים מהיום הראשון: התראה לנייד על כל עסקה שאני פותחת (כניסה, סטופ, יעד והיגיון), לייבים של מסחר חי, ספריית שיעורים ומחשבון גודל פוזיציה.',
    'אני לא מבטיחה שכל עסקה מרוויחה. אני מראה גם את ההפסדים, ואיך מנהלים אותם.',
    `להצטרף ב-₪1: ${SITE}/subscribe?src=winback_email`,
    'אחרי החודש הראשון ₪400 לחודש, ומבטלים בהודעה אחת לפני החיוב הבא.',
    wa ? `וכדי לא לפספס אף עדכון, ערוץ הווטסאפ שלי: ${wa}` : '',
    'מחכה לראות אותך בפנים,\nשירן',
    `---\nזו לא המלצה להשקעה. שירן דימור, מסחר אחראי במניות · shiran@shirandimor.com\nלהסרה: ${SITE}/api/email-optout?e=${encodeURIComponent(email)}&t=${optoutToken(email)}`,
  ].filter(Boolean).join('\n\n');
}

export async function runWinbackEmail(opts: { dryRun: boolean; limit?: number; onlyEmail?: string; list?: boolean; approvedOnly?: boolean }) {
  const { totalInGroups, recipients, perGroup, skipped, removedList } = await winbackRecipients();
  if (opts.list) return { dryRun: true, toSend: recipients.length, perGroup, removedList, fixed: recipients.filter((r) => r.fixedFrom).map((r) => `${r.fixedFrom} → ${r.email}`), recipients: recipients.map((r) => ({ email: r.email, first: r.first, group: r.group })) };
  if (!opts.dryRun && isQuietNow()) return { dryRun: false, sent: 0, failed: 0, lastError: 'שעות שקטות', perGroup, skipped };
  if (opts.dryRun) return { dryRun: true, totalInGroups, toSend: recipients.length, perGroup, skipped, waLinkSet: !!waLink(), sample: recipients.slice(0, 5).map((r) => `${r.first || '-'} · ${r.group}`) };
  // מייל בדיקה לשירן בלבד: אם עוד אין לינק אמיתי לקבוצה - כפתור עם לינק זמני, כדי שתראה איך זה נראה
  if (opts.onlyEmail && !waLink()) waOverride = 'https://chat.whatsapp.com/';
  if (!waLink()) throw new Error('חסר לינק לקבוצת הווטסאפ (WHATSAPP_GROUP_INVITE_URL)');
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('RESEND_API_KEY חסר');
  let list = recipients;
  // המשך שליחה ביום אחר (מכסה יומית) - רק למי שהיה ברשימה ששירן אישרה (winback_email_approved)
  if (opts.approvedOnly) {
    const { data: appr } = await supabaseAdmin.from('winback_email_approved').select('email');
    const ok = new Set((appr || []).map((a) => normalizeEmail(a.email)));
    list = list.filter((r) => ok.has(r.email));
  }
  if (opts.onlyEmail) list = [{ email: normalizeEmail(opts.onlyEmail), first: 'שירן', itemId: '', group: 'בדיקה' }];
  if (opts.limit) list = list.slice(0, opts.limit);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  let sentCount = 0;
  const failed: string[] = [];
  let lastError = '';
  for (let i = 0; i < list.length; i += 50) {
    const batch = list.slice(i, i + 50);
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(batch.map((r) => {
        const unsub = `${SITE}/api/email-optout?e=${encodeURIComponent(r.email)}&t=${optoutToken(r.email)}`;
        return {
          from: 'שירן דימור - מסחר אחראי במניות <noreply@shirandimor.com>',
          reply_to: 'shiran@shirandimor.com',
          to: r.email,
          subject: opts.onlyEmail ? `[בדיקה] ${WINBACK_SUBJECT}` : WINBACK_SUBJECT,
          html: winbackHtml(r.email, r.first),
          text: winbackText(r.email, r.first),
          headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        };
      })),
    });
    if (!res.ok) { failed.push(...list.slice(i).map((r) => r.email)); lastError = `${res.status} ${(await res.text().catch(() => '')).slice(0, 300)}`; break; }
    sentCount += batch.length;
    if (opts.onlyEmail) continue;
    await supabaseAdmin.from('winback_email_sends').insert(batch.map((r) => ({ email: r.email, monday_item_id: r.itemId, monday_group: r.group })));
    // שירן ביקשה: לכל מי שקיבל/ה את המייל - לסמן במאנדיי "שלחתי ווטסאפ" = תאריך השליחה
    for (const r of batch) {
      // + תיקון שגיאת הכתיב במייל גם במאנדיי (gmal → gmail וכו')
      const cv: Record<string, unknown> = { [WA_DATE_COL]: { date: today } };
      if (r.fixedFrom) cv.contact_email = { email: r.email, text: r.email };
      await monday(`mutation ($b: ID!, $i: ID!, $v: JSON!) { change_multiple_column_values(board_id: $b, item_id: $i, column_values: $v) { id } }`,
        { b: BOARD, i: r.itemId, v: JSON.stringify(cv) }).catch(() => {});
    }
  }
  return { dryRun: false, sent: sentCount, failed, lastError, perGroup, skipped };
}
