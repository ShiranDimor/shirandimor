import { isQuietNow } from '@/lib/quietHours';
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToAdmins, normalizeEmail } from '@/lib/webPush';
import { optoutToken } from '@/lib/deadlineCampaign';
import { winbackRecipients, runWinbackEmail } from '@/lib/winbackEmail';

// סוכן קמפייני המייל (שירן 2.12.2026). רץ כל בוקר 10:07 (pg_cron → /api/cron/email-campaigns):
// 1. משלים את מייל "הדלת פתוחה" למי שנשאר מהרשימה ששירן אישרה (אם המכסה נגמרה ביום השליחה).
// 2. סדרת מיילים פעמיים בשבוע (שני וחמישי) לאותן שלוש קבוצות ובאותם סינונים. כל מייל יוצא רק אם
//    שירן אישרה אותו בעמוד /admin/email-campaign (email_series_approvals). לא מאושר = לא יוצא.
// 3. תמיד משאיר 10 מיילים מהמכסה היומית של שירות הדיוור לשאר המיילים של האתר (כניסה, ברוכים הבאים).
// 4. מעדכן את שירן בהתראה (רק כשנשלח משהו או כשמשהו מחכה לאישור שלה), ומסמן במאנדיי "שלחתי ווטסאפ".
// בלי ווטסאפ בשום צורה - רק לינק לקבוצה בתוך המייל.

const SITE = 'https://www.shirandimor.com';
const BOARD = '1815901970';
const WA_DATE_COL = 'date_mm0c2z84';
const WA_GROUP_URL = 'https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21';
// המכסה היומית שנצפתה ב-2.12.2026 (נחסם אחרי ~205 מיילים). שומרים 10 לשאר האתר + מרווח ביטחון.
export const DAILY_QUOTA = Number(process.env.EMAIL_DAILY_QUOTA || 200);
// 7.12: עם 10 בלבד הקמפיין גמר את כל המכסה ונחסמו מיילי הכניסה לאתר - משאירים 40 למיילים של האתר
export const RESERVE = 40;
const OTHER_SITE_EMAILS_BUFFER = 10;

export type SeriesStep = { id: string; sendOn: string; subject: string; preheader: string; blocks: string[]; cta: string; waLine?: string };

const p = (t: string) => `<p style="font-size:15px;color:#F2EFF1;line-height:1.75;margin:0 0 14px;">${t}</p>`;
const ul = (items: string[]) => `<ul style="margin:0 0 14px;padding:0 18px 0 0;">${items.map((t) => `<li style="font-size:15px;color:#F2EFF1;line-height:1.7;margin:0 0 6px;">${t}</li>`).join('')}</ul>`;

// הסדרה: 6 מיילים עד 31.12 (סוף ההטבה). כל אחד מזווית אחרת. הטקסטים לאישור של שירן.
export const SERIES: SeriesStep[] = [
  {
    id: 's1', sendOn: '2026-12-07',
    subject: 'פרסומת | העסקה שאף אחד לא מראה לך',
    preheader: 'גם הפסד יכול להיות עסקה טובה. ככה זה נראה אצלי.',
    blocks: [
      p('ברשתות רואים רק את הרווחים. צילומי מסך ירוקים, "עוד יום של 3%".'),
      p('אצלי בקהילה רואים גם את העסקאות שנסגרו בסטופ. ולא בגלל שאני אוהבת להפסיד, אלא כי שם נמצא כל הסוד: <b>הפסד קטן ומתוכנן מראש הוא חלק מהמקצוע</b>.'),
      p('לפני כל עסקה אני יודעת שלושה דברים: איפה אני נכנסת, איפה אני יוצאת אם טעיתי, וכמה זה יעלה לי. אם זה יותר ממה שקבעתי, אני לא נכנסת. נקודה.'),
      p('את זה רואים בזמן אמת, עסקה אחרי עסקה. וזה מה שהופך מסחר מהימור לעבודה.'),
    ],
    cta: 'לראות את זה מבפנים ב-₪1',
  },
  {
    id: 's2', sendOn: '2026-12-10',
    subject: 'פרסומת | עסקה אחת, מההתחלה ועד הסוף',
    preheader: 'מה בדיוק מקבלים לנייד כשאני פותחת עסקה.',
    blocks: [
      p('רציתי להראות לך איך נראית עסקה אחת בקהילה, מהרגע הראשון:'),
      ul([
        '<b>הכניסה:</b> מגיעה לך התראה לנייד עם המניה, מחיר הכניסה, הסטופ והיעד. וגם למה בחרתי בה.',
        '<b>בדרך:</b> כשקורה משהו (מוכרת חצי, מזיזה סטופ) מגיע עדכון. בלי לנחש.',
        '<b>הסגירה:</b> ברווח או בסטופ, את זה רואים באותה שקיפות.',
        '<b>התיק המלא:</b> כל העסקאות שלי נשמרות באתר, עם התוצאות. אפשר לבדוק הכול.',
      ]),
      p('אף אחד לא חייב להיכנס לעסקאות שלי. אבל לראות את התהליך מקרוב, שוב ושוב, זה הדבר שהכי מלמד.'),
    ],
    cta: 'להתחיל לקבל את ההתראות ב-₪1',
  },
  {
    id: 's3', sendOn: '2026-12-14',
    subject: 'פרסומת | מה באמת קורה בלייב',
    preheader: 'גרפים פתוחים, שאלות, ובלי תסריט.',
    blocks: [
      p('הרבה שואלים אותי מה קורה בלייבים של הקהילה. אז ככה:'),
      p('אני פותחת את הגרפים ומראה מה אני רואה בשוק, איפה הרמות החשובות, ואיזה מניות אני בודקת. בלי תסריט ובלי מצגות.'),
      p('ובאמצע, שואלים אותי הכול: על עסקה שלי, על מניה שאתם מחזיקים, על ניהול סיכונים, על מה שלא הבנתם. אין שאלה טיפשית.'),
      p('ומי שלא יכול להיות בזמן אמת, ההקלטות עולות לספריית השיעורים באתר.'),
    ],
    cta: 'להצטרף ללייב הבא ב-₪1',
  },
  {
    id: 's4', sendOn: '2026-12-17',
    subject: 'פרסומת | 3 שאלות ששואלים אותי לפני שמצטרפים',
    preheader: 'כמה זמן זה לוקח, כמה כסף צריך, ואם זה מתאים למתחילים.',
    blocks: [
      p('<b>"אין לי זמן לשבת מול המסך כל היום."</b><br/>לא צריך. רוב העסקאות שלי הן סווינג, לימים ושבועות. ההתראה מגיעה לנייד, ואת השאר עושים כשנוח.'),
      p('<b>"אני מתחיל לגמרי, זה בשבילי?"</b><br/>כן. ספריית השיעורים מתחילה מהבסיס, ובלייבים אפשר לשאול הכול. הרבה בקהילה התחילו מאפס.'),
      p('<b>"כמה כסף צריך כדי להתחיל?"</b><br/>פחות ממה שחושבים. מה שחשוב הוא לא הגודל של החשבון, אלא כמה מסכנים בכל עסקה. לשם כך יש באזור האישי מחשבון גודל פוזיציה.'),
      p('ועוד שאלה שלא שואלים מספיק: <b>"מה אם זה לא בשבילי?"</b> אז מבטלים בהודעה אחת לפני החיוב הבא. זה הכול.'),
    ],
    cta: 'לנסות חודש ב-₪1',
  },
  {
    id: 's5', sendOn: '2026-12-21',
    subject: 'פרסומת | החשבון הפשוט שמציל חשבונות',
    preheader: 'כמה מניות לקנות? זו השאלה הכי חשובה במסחר.',
    blocks: [
      p('רוב האנשים שואלים "מה לקנות". השאלה החשובה יותר היא <b>"כמה"</b>.'),
      p('הנה החשבון שאני עושה לפני כל עסקה: מחליטה כמה אני מוכנה להפסיד אם טעיתי, למשל 200$. מחלקת במרחק בין הכניסה לסטופ. וזו כמות המניות. לא יותר.'),
      p('ככה הפסד אחד אף פעם לא מוחק חודש של עבודה. וזה בדיוק מה שמפריד בין מי שנשאר בשוק לבין מי שיוצא ממנו.'),
      p('בקהילה יש מחשבון שעושה את זה בשבילך, ובכל עסקה שלי רואים את הסטופ מראש. ככה לומדים לחשוב כמו סוחר.'),
    ],
    cta: 'להצטרף ולהתחיל לעבוד נכון ב-₪1',
  },
  {
    // 18.12: ₪1 נשאר הצעת כניסה קבועה - המייל של 24.12 כבר לא "שבוע אחרון". מזהה חדש (s6b) = צריך אישור מחדש של שירן
    id: 's6b', sendOn: '2026-12-24',
    subject: 'פרסומת | מה הייתי עושה אחרת ב-2027',
    preheader: 'שאלה אחת לפני שהשנה נגמרת.',
    blocks: [
      p('לפני שהשנה נגמרת, שאלה אחת: מה היית רוצה לעשות אחרת במסחר ב-2027?'),
      p('אצלי התשובה תמיד מתחילה באותו מקום: לדעת מראש כמה אני מוכנה להפסיד בכל עסקה, ולהיצמד לזה. גם כשקשה.'),
      p('בקהילה "מדברים עסקאות" רואים את זה קורה בזמן אמת: כל עסקה שלי עם כניסה, סטופ והסבר, לייבים של מסחר חי וספריית שיעורים. החודש הראשון ב-₪1, ומבטלים בהודעה אחת לפני החיוב הבא.'),
    ],
    cta: 'להתחיל את 2027 מבפנים ב-₪1',
    waLine: 'וכדי לא לפספס אף עדכון, אפשר להצטרף גם לערוץ הווטסאפ שלי:',
  },
];

export function seriesHtml(step: SeriesStep, email: string, first: string) {
  const join = `${SITE}/subscribe?src=series_${step.id}`;
  const unsub = `${SITE}/api/email-optout?e=${encodeURIComponent(email)}&t=${optoutToken(email)}`;
  const waLine = step.waLine || 'וכדי לא לפספס אף עדכון, שווה להצטרף גם לערוץ הווטסאפ שלי:';
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${step.subject}</title></head><body style="margin:0;padding:0;">
  <div style="display:none;max-height:0;overflow:hidden;">${step.preheader}</div>
  <div dir="rtl" style="font-family: Arial, Helvetica, sans-serif; background:#121013; padding:24px 12px;">
    <div style="max-width:600px;margin:0 auto;background:#211F23;border-radius:14px;overflow:hidden;border:1px solid #332E35;">
      <div style="background:#17151A;padding:22px;text-align:center;">
        <img src="${SITE}/shiran-photo.jpg" width="56" height="56" alt="שירן דימור" style="width:56px;height:56px;border-radius:50%;object-fit:cover;border:2px solid #FF2D78;margin-bottom:10px;" />
        <div style="color:#fff;font-size:18px;font-weight:700;">מסחר <span style="color:#FF2D78;">אחראי</span> במניות</div>
      </div>
      <div style="padding:24px;">
        ${p(`היי${first ? ` ${first}` : ''},`)}
        ${step.blocks.join('\n        ')}
        <a href="${join}" style="display:block;text-align:center;background:linear-gradient(90deg,#FF2D78,#FFB648);background-color:#FF2D78;color:#1A181C;text-decoration:none;font-weight:700;font-size:16px;padding:14px;border-radius:10px;margin:20px 0 8px;">${step.cta} ←</a>
        <p style="font-size:12.5px;color:#B8B1B6;line-height:1.6;margin:0 0 18px;text-align:center;">אחרי החודש הראשון ₪400 לחודש, ומבטלים בהודעה אחת לפני החיוב הבא.</p>
        ${p(waLine)}
        <a href="${WA_GROUP_URL}" style="display:block;text-align:center;background:#25D366;color:#0B2E17;text-decoration:none;font-weight:700;font-size:15px;padding:12px;border-radius:10px;margin:0 0 6px;">להצטרף לערוץ הווטסאפ ←</a>
        <p style="font-size:12.5px;color:#B8B1B6;line-height:1.6;margin:0 0 18px;text-align:center;">🔔 בערוץ ההתראות כבויות כברירת מחדל - לוחצים שם על הפעמון כדי לקבל כל עדכון.</p>
        ${p('שירן')}
        <p style="font-size:12px;color:#8A8389;line-height:1.6;margin:22px 0 0;">זו לא המלצה להשקעה. קיבלת את המייל כי היית בקשר איתי דרך האתר או הקהילה "מדברים עסקאות".<br/>שירן דימור, מסחר אחראי במניות · shirandimor.com · shiran@shirandimor.com<br/><a href="${unsub}" style="color:#8A8389;">להסרה מרשימת התפוצה בלחיצה אחת</a></p>
      </div>
    </div>
  </div></body></html>`;
}

function seriesText(step: SeriesStep, email: string, first: string) {
  const strip = (h: string) => h.replace(/<br\/?>/g, '\n').replace(/<li[^>]*>/g, '• ').replace(/<\/li>/g, '\n').replace(/<[^>]+>/g, '').trim();
  return [
    `היי${first ? ` ${first}` : ''},`,
    ...step.blocks.map(strip),
    `${step.cta}: ${SITE}/subscribe?src=series_${step.id}`,
    'אחרי החודש הראשון ₪400 לחודש, ומבטלים בהודעה אחת לפני החיוב הבא.',
    `ערוץ הווטסאפ: ${WA_GROUP_URL}`,
    'שירן',
    `---\nזו לא המלצה להשקעה. שירן דימור, מסחר אחראי במניות · shiran@shirandimor.com\nלהסרה: ${SITE}/api/email-optout?e=${encodeURIComponent(email)}&t=${optoutToken(email)}`,
  ].join('\n\n');
}

async function monday(query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: process.env.MONDAY_API_TOKEN || '', 'API-Version': '2024-10' },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

const ilDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

// כמה מיילים של קמפיינים יצאו היום (המכסה של שירות הדיוור מתאפסת בחצות UTC)
async function campaignSentToday() {
  const since = new Date(); since.setUTCHours(0, 0, 0, 0);
  const [a, b] = await Promise.all([
    supabaseAdmin.from('winback_email_sends').select('email', { count: 'exact', head: true }).gte('sent_at', since.toISOString()),
    supabaseAdmin.from('email_campaign_sends').select('email', { count: 'exact', head: true }).gte('sent_at', since.toISOString()),
  ]);
  return (a.count || 0) + (b.count || 0);
}

export async function campaignBudgetLeft() {
  return Math.max(0, DAILY_QUOTA - RESERVE - OTHER_SITE_EMAILS_BUFFER - (await campaignSentToday()));
}

export async function sendSeriesStep(step: SeriesStep, opts: { limit?: number; onlyEmail?: string } = {}) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('RESEND_API_KEY חסר');
  let list: { email: string; first: string; itemId: string }[];
  if (opts.onlyEmail) list = [{ email: normalizeEmail(opts.onlyEmail), first: 'שירן', itemId: '' }];
  else {
    const { recipients } = await winbackRecipients({ ignoreWinbackSent: true });
    const { data: sent } = await supabaseAdmin.from('email_campaign_sends').select('email').eq('campaign', step.id);
    const done = new Set((sent || []).map((s) => normalizeEmail(s.email)));
    list = recipients.filter((r) => !done.has(r.email));
  }
  const remainingBefore = list.length;
  if (opts.limit !== undefined) list = list.slice(0, opts.limit);
  let sentCount = 0; let lastError = '';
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
          subject: opts.onlyEmail ? `[בדיקה] ${step.subject}` : step.subject,
          html: seriesHtml(step, r.email, r.first),
          text: seriesText(step, r.email, r.first),
          headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        };
      })),
    });
    if (!res.ok) { lastError = `${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`; break; }
    sentCount += batch.length;
    if (opts.onlyEmail) continue;
    await supabaseAdmin.from('email_campaign_sends').insert(batch.map((r) => ({ campaign: step.id, email: r.email, monday_item_id: r.itemId })));
    const today = ilDate();
    for (const r of batch) {
      await monday(`mutation ($b: ID!, $i: ID!, $v: JSON!) { change_multiple_column_values(board_id: $b, item_id: $i, column_values: $v) { id } }`,
        { b: BOARD, i: r.itemId, v: JSON.stringify({ [WA_DATE_COL]: { date: today } }) }).catch(() => {});
    }
  }
  return { step: step.id, sent: sentCount, remaining: remainingBefore - sentCount, lastError };
}

export async function seriesStatus() {
  const [{ data: appr }, { data: sends }] = await Promise.all([
    supabaseAdmin.from('email_series_approvals').select('step_id, approved_at'),
    supabaseAdmin.from('email_campaign_sends').select('campaign'),
  ]);
  const approved = new Map((appr || []).map((a) => [a.step_id, a.approved_at]));
  const counts: Record<string, number> = {};
  for (const s of sends || []) counts[s.campaign] = (counts[s.campaign] || 0) + 1;
  return SERIES.map((s) => ({ ...s, approvedAt: approved.get(s.id) || null, sentCount: counts[s.id] || 0 }));
}

// הריצה היומית של הסוכן
export async function runEmailCampaignsDaily() {
  const today = ilDate();
  if (isQuietNow()) return { today, log: ['שעות שקטות - לא שולחים בשבת'], budgetLeft: 0 };
  // שירן 8.12: הקמפיין לא הביא תוצאות (330 מיילים, 0 לחיצות על ההרשמה, 10 הסרות) ושרף את מכסת המיילים
  // היומית - כך שמיילי הכניסה לאתר נחסמו. מושהה עד שהיא תחליט אחרת (admin_kv email_campaigns_paused).
  const { data: paused } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'email_campaigns_paused').maybeSingle();
  if (paused?.value) {
    await supabaseAdmin.from('agent_runs').insert({ agent_key: 'email_campaigns', status: 'ok', summary: 'מושהה לבקשת שירן (8.12) - לא נשלחו מיילים', needs_shiran: false }).then(() => {}, () => {});
    return { today, log: ['מושהה'], budgetLeft: 0 };
  }
  const log: string[] = [];
  let budget = await campaignBudgetLeft();

  // 1. השלמת "הדלת פתוחה" לרשימה המאושרת
  if (budget > 0) {
    const r = await runWinbackEmail({ dryRun: false, approvedOnly: true, limit: budget }) as { sent?: number; lastError?: string };
    if (r.sent) { log.push(`"הדלת פתוחה": נשלח לעוד ${r.sent}`); budget -= r.sent; }
    if (r.lastError) log.push(`⚠️ שירות הדיוור: ${r.lastError.slice(0, 80)}`);
  }
  const { count: winbackLeft } = await supabaseAdmin.from('winback_email_approved').select('email', { count: 'exact', head: true });
  const { count: winbackSent } = await supabaseAdmin.from('winback_email_sends').select('email', { count: 'exact', head: true });
  const winbackRemaining = Math.max(0, (winbackLeft || 0) - (winbackSent || 0));
  if (winbackRemaining) log.push(`"הדלת פתוחה": נשארו ${winbackRemaining}, ימשיך מחר`);

  // 2. הסדרה - רק מיילים שאושרו, שהגיע התאריך שלהם, ועד 31.12
  const status = await seriesStatus();
  const waiting = status.filter((s) => !s.approvedAt && s.sendOn <= addDays(today, 3));
  if (today <= '2026-12-31') {
    // 16.12: המכסה היומית לא מספיקה כדי להשלים כל מייל לכל הרשימה לפני הבא בתור. מייל ישן שכבר
    // הגיע אחריו מייל חדש (שאושר והגיע התאריך שלו) לא ממשיך - שולחים רק את העדכני, כדי שהמייל של
    // "שבוע אחרון ל-₪1" (24.12) יגיע בזמן ולא אחרי 31.12
    const due = status.filter((x) => x.approvedAt && x.sendOn <= today);
    const latestDue = due.length ? due[due.length - 1].sendOn : null;
    for (const s of due.filter((x) => x.sendOn === latestDue)) {
      if (budget <= 0) break;
      const r = await sendSeriesStep(s, { limit: budget });
      if (r.sent) { log.push(`"${s.subject.replace('פרסומת | ', '')}": נשלח ל-${r.sent}${r.remaining ? `, נשארו ${r.remaining} למחר` : ''}`); budget -= r.sent; }
      if (r.lastError) { log.push(`⚠️ שירות הדיוור: ${r.lastError.slice(0, 80)}`); break; }
    }
  }
  if (waiting.length) log.push(`מחכה לאישור שלך: ${waiting.map((w) => `"${w.subject.replace('פרסומת | ', '')}" (${w.sendOn.slice(8)}.${w.sendOn.slice(5, 7)})`).join(', ')}`);

  // התראה רק כשצריך אותה: מייל מחכה לאישור, או תקלה (השאר - בלוח, agent_runs)
  if (waiting.length || log.some((l) => l.startsWith('⚠️'))) {
    await sendPushToAdmins({ title: '✉️ מיילים: עדכון יומי', body: log.join(' · ').slice(0, 220), url: '/admin/email-campaign' }, 'announcement').catch(() => {});
  }
  await supabaseAdmin.from('agent_runs').insert({ agent_key: 'email_campaigns', status: log.some((l) => l.startsWith('⚠️')) ? 'warn' : 'ok', summary: log.join(' · ') || 'אין מה לשלוח היום', needs_shiran: waiting.length > 0 }).then(() => {}, () => {});
  return { today, log, budgetLeft: budget };
}

function addDays(d: string, n: number) {
  const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10);
}
