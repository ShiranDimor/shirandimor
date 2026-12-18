import { isQuietNow } from '@/lib/quietHours';
import { supabaseAdmin } from '@/lib/instantLogin';
import { freeAlertHtml } from '@/lib/freeAlerts';

// 4 מיילים אוטומטיים למי שנרשם לעדכונים בחינם במייל (שירן אישרה 16.12.2026).
// כל מייל יוצא פעם אחת לכל נרשם, לפי מספר הימים מאז ההרשמה (2, 4, 7, 10). לא רשימת תפוצה.
// לא נשלח: למי שהסיר את עצמו, למנויים פעילים, ולמי שבקבוצות ה"הסר"/האסורות במאנדיי (לפי מייל).
// רץ פעם ביום (מ-group-message-tasks, ב-10:00 שעון ישראל). אין כאן שום קשר לווטסאפ חוץ מלינק לערוץ.

const SITE = 'https://www.shirandimor.com';
const CHANNEL = 'https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21';
const BOARD = '1815901970';
const FORBIDDEN = ['group_mkp6ahax', 'group_mm0w4x7', 'group_mkpd3pd3', 'group_mkp5k90f'];
const FROM = 'שירן דימור - מסחר אחראי במניות <noreply@shirandimor.com>';
const MAX_PER_RUN = 60; // לא לגזול את מכסת המיילים היומית

type Step = { id: string; day: number; subject: string; title: string; lines: string[]; showOffer: boolean };

const btn = (href: string, label: string) => `<a href="${href}" style="display:inline-block;background:#E0186A;color:#fff;text-decoration:none;font-weight:700;font-size:16px;padding:13px 26px;border-radius:999px;">${label} ←</a>`;

const STEPS: Step[] = [
  {
    id: 'n2', day: 2, subject: 'איך מתחילים כשלא יודעים כלום', title: 'איך מתחילים כשלא יודעים כלום', showOffer: false,
    lines: [
      'הכי הרבה שואלים אותי אם זה מתאים גם למי שלא יודע כלום על שוק ההון.',
      '<b>כן.</b> כל מי שסוחר היום התחיל בדיוק משם. בשביל זה בניתי את מסלול הסוחר שלי - 10 תחנות קצרות, מה זו מניה ועד העסקה הראשונה.',
      'התחנה הבאה שלך לוקחת כמה דקות:',
      btn(`${SITE}/path?src=nurture_n2`, 'להמשיך במסלול'),
    ],
  },
  {
    id: 'n4', day: 4, subject: '3 הפחדים של מי שמתחיל', title: '3 הפחדים של מי שמתחיל', showOffer: false,
    lines: [
      '<b>"אין לי זמן."</b> רוב העסקאות שלי הן סווינג - מחזיקים ימים ושבועות. כמה דקות כל כמה ימים, לא מול מסכים כל היום.',
      '<b>"אין לי מספיק כסף."</b> מתחילים קטן. מה שחשוב הוא לא כמה כסף יש, אלא כמה מסכנים בכל עסקה.',
      '<b>"מפחיד אותי להפסיד."</b> גם אני מפסידה. לכן קובעים את ההפסד לפני שנכנסים - ושם שמים סטופ.',
      'ככה זה נראה אצלי בפועל, כולל העסקאות שהפסידו:',
      btn(`${SITE}/portfolio?src=nurture_n4`, 'לתיק שלי'),
      `ועוד משהו קטן: את ההודעה כשאני נכנסת לעסקה אפשר לקבל גם כהתראה בטלפון, ברגע שזה קורה. בחינם: <a href="${SITE}/alerts?src=nurture_n4" style="color:#E0186A;font-weight:700;">להפעלת התראה לנייד</a>`,
    ],
  },
  {
    id: 'n7', day: 7, subject: 'מפגש פתוח: שואלים אותי הכול', title: 'מפגש פתוח - שואלים אותי הכול', showOffer: false,
    lines: [
      'במפגשים הפתוחים אני פותחת גרפים אמיתיים ומראה איך אני בוחרת עסקה - מהסורק ועד הכניסה.',
      'אפשר לשאול הכול, גם שאלות של מתחילים. בחינם, אונליין (בגוגל מיט, הקישור באתר).',
      btn(`${SITE}/lives?src=nurture_n7`, 'למפגש הקרוב'),
      `ויש לי גם ערוץ ווטסאפ עם עדכון קצר מהשוק כל בוקר: <a href="${CHANNEL}" style="color:#E0186A;font-weight:700;">להצטרפות לערוץ</a> (ובערוץ לוחצים על הפעמון 🔔 - ההתראות שם כבויות כברירת מחדל)`,
    ],
  },
  {
    id: 'n10', day: 10, subject: 'לראות את העסקאות מבפנים', title: 'לראות את העסקאות מבפנים', showOffer: true,
    lines: [
      'בחינם יודעים שנפתחה עסקה, ורואים את התוצאה כשהיא נסגרת.',
      'במנוי רואים את העסקה ברגע שהיא נפתחת: המניה, הכניסה, הסטופ, היעד - וההסבר למה נכנסתי. ויש לייבים, ספריית שיעורים וליווי ממני.',
      'לא מתאים? מבטלים בהודעה אחת לפני החיוב הבא.',
    ],
  },
];

async function forbiddenEmails(): Promise<Set<string>> {
  const out = new Set<string>();
  const token = process.env.MONDAY_API_TOKEN || '';
  for (const g of FORBIDDEN) {
    let cursor: string | null = null;
    for (let i = 0; i < 20; i++) {
      const q = cursor
        ? { query: 'query ($c: String!) { next_items_page (limit: 500, cursor: $c) { cursor items { column_values (ids: ["contact_email"]) { text } } } }', variables: { c: cursor } }
        : { query: 'query ($b: [ID!], $g: [String!]) { boards (ids: $b) { groups (ids: $g) { items_page (limit: 500) { cursor items { column_values (ids: ["contact_email"]) { text } } } } } }', variables: { b: [BOARD], g: [g] } };
      const r = await fetch('https://api.monday.com/v2', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: token }, body: JSON.stringify(q) });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const j: any = await r.json();
      if (!r.ok || j.errors) throw new Error('Monday: לא הצלחתי לבדוק את קבוצות ההסר - לא שולחים');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const page: any = cursor ? j.data?.next_items_page : j.data?.boards?.[0]?.groups?.[0]?.items_page;
      for (const it of page?.items || []) { const e = String(it.column_values?.[0]?.text || '').trim().toLowerCase(); if (e) out.add(e); }
      cursor = page?.cursor || null;
      if (!cursor) break;
    }
  }
  return out;
}

export async function runFreeEmailNurture() {
  if (isQuietNow()) return { sent: 0 }; // 18.12: שעות שקטות - ממשיך בחלון הבא
  const { data: list } = await supabaseAdmin.from('free_alert_emails').select('email, token, name, created_at').is('unsubscribed_at', null).limit(2000);
  const { data: members } = await supabaseAdmin.from('profiles').select('email').eq('subscription_status', 'active');
  const memberSet = new Set((members || []).map((m: { email: string | null }) => (m.email || '').toLowerCase()).filter(Boolean));
  const banned = await forbiddenEmails(); // אם מאנדיי לא עונה - זורק, ולא נשלח כלום
  const key = process.env.RESEND_API_KEY;
  if (!key) return { sent: 0, note: 'אין מפתח מיילים' };
  let sent = 0;
  for (const r of (list || []) as { email: string; token: string; name: string | null; created_at: string }[]) {
    if (sent >= MAX_PER_RUN) break;
    const email = r.email.toLowerCase();
    if (memberSet.has(email) || banned.has(email)) continue;
    const days = Math.floor((Date.now() - new Date(r.created_at).getTime()) / 864e5);
    // המייל האחרון שהגיע זמנו ועוד לא נשלח (לא שולחים מיילים ישנים שהוחמצו - רק העדכני)
    const due = [...STEPS].reverse().find((s) => days >= s.day && days < s.day + 3);
    if (!due) continue;
    const { error } = await supabaseAdmin.from('free_alert_email_sends').insert({ kind: 'nurture', ref: due.id, email: r.email });
    if (error) continue; // כבר נשלח
    const first = (r.name || '').trim().split(/\s+/)[0];
    const html = freeAlertHtml({ token: r.token, showOffer: due.showOffer, title: `${first ? `${first}, ` : ''}${due.title}`, lines: due.lines });
    const text = `${due.title}\n\n${due.lines.map((l) => l.replace(/<[^>]+>/g, '')).join('\n\n')}`;
    const res = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ from: FROM, to: r.email, subject: due.subject, html, text }) }).catch(() => null);
    if (res?.ok) sent++;
    else await supabaseAdmin.from('free_alert_email_sends').update({ ok: false }).eq('kind', 'nurture').eq('ref', due.id).eq('email', r.email);
  }
  await supabaseAdmin.from('agent_runs').insert({ agent_key: 'email_campaigns', status: 'ok', summary: `רצף הנרשמים במייל: נשלחו היום ${sent}`, needs_shiran: false }).then(() => {}, () => {});
  return { sent };
}
