import { supabaseAdmin } from '@/lib/instantLogin';
import { draftAutomatedAnnouncement } from '@/lib/automationDraft';
import { sendPushToUsers } from '@/lib/webPush';
import { SEQUENCES } from '@/lib/sequences';

function israelDateLabel(d: Date): string {
  return d.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });
}

function israelTimeLabel(d: Date): string {
  return d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
}

// "תאריך מוזז" לשעון ישראל - כדי ש-getDay()/getHours() יחזירו את היום/השעה הנכונים בישראל, לא
// בשרת (ר' גם lib/automationDraft.ts)
function israelNow(): Date {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
}

// פתיחה לפי השעה - תמיד עם "חברים", לפי בקשת שירן. מתבססת על השעה הקבועה שבה האוטומציה הזו
// באמת רצה (ר' scheduledHour בכל תבנית, תואם ל-vercel.json), ולא על השעה הנוכחית בפועל - כדי
// שתצוגה מקדימה/בדיקה לעצמי שמופעלת ידנית בשעה אחרת עדיין תראה בדיוק את מה שבאמת ייצא בזמן האמיתי
function greetingForHour(hour: number): string {
  if (hour < 12) return 'בוקר טוב חברים 😊';
  if (hour < 17) return 'צהריים טובים חברים 😊';
  if (hour < 21) return 'ערב טוב חברים 😊';
  return 'לילה טוב חברים 😊';
}

// תוכנית סיום לכל אוטומציה: 'friday'/'sunday' - אוטומציה שתמיד רצה באותו יום קבוע; 'daily' -
// אוטומציה שרצה כל יום ויכולה להתרחש גם בשישי/ראשון בפועל (כמו תזכורות לייב), אז בודקים את היום
// האמיתי; 'generic' - אוטומציה שרצה בימים קבועים שלעולם אינם שישי/ראשון
type ClosingPlan = 'friday' | 'sunday' | 'daily' | 'generic';

function closingFor(plan: ClosingPlan, scheduledHour: number): string {
  const day = plan === 'daily' ? israelNow().getDay() : plan === 'friday' ? 5 : plan === 'sunday' ? 0 : -1;
  if (day === 5) return 'סופ"ש שקט 🙏🏾';
  if (day === 0) return 'שבוע ירוק ושקט לכולנו 🙏🏾';
  return scheduledHour < 18 ? 'יום שקט לכולנו 🙏🏾' : 'לילה שקט לכולנו 🙏🏾';
}

const GREETING_CLOSING_PLACEHOLDERS = { greeting: 'פתיחה לפי שעת היום (ממולא אוטומטית)', closing: 'סיום לפי יום/שעה (ממולא אוטומטית)' };

// כל אוטומציה (חוץ מסיכום השוק היומי שנכתב ע"י AI) מוגדרת כתבנית: כותרת+תוכן ברירת מחדל עם
// משתנים בסוגריים מסולסלים ({live_title} וכו'), שממולאים בזמן ריצה מהנתונים האמיתיים. בעמוד
// /admin/automations אפשר לערוך את התבנית (נשמר ב-automation_rules.title_template /
// content_template), לראות תצוגה מקדימה, ולשלוח בדיקה לעצמי - בדיוק כמו בלוח המודעות
type Vars = Record<string, string>;
type VarsResult = { vars: Vars } | { reason: string };

type AutomationTemplate = {
  title: string;
  content: string;
  placeholders: Record<string, string>; // שם משתנה -> הסבר בעברית לעמוד הניהול
  sample: Vars; // ערכים לדוגמה לתצוגה מקדימה, כשאין כרגע נתונים אמיתיים (למשל אין לייב מחר)
  getVars: () => Promise<VarsResult>;
  scheduledHour: number; // השעה (שעון ישראל) שבה ה-cron של האוטומציה הזו באמת רץ, לפי vercel.json
  closingPlan: ClosingPlan;
  // ימי השבוע (0=ראשון...6=שבת, שעון ישראל) שבהם ה-cron הזה אמור לרוץ לפי vercel.json, או
  // 'daily' לכל יום, או 'none' לאוטומציה שלא רצה לפי cron בכלל (מופעלת ישירות מאירוע, כמו
  // new-lesson-announcement שרצה מיד בפרסום שיעור) - ר' lib/automationHealthCheck.ts
  cronDays: number[] | 'daily' | 'none';
};

export function renderTemplate(template: string, vars: Vars): string {
  return template.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? vars[name] : match));
}

// --- 1. הודעה על שיעור חדש - יום אחרי שהוא עלה, לא מיד ------------------------------------
// האוטומציה האמיתית רצה מיידית בפרסום (ר' runNewLessonAnnouncementForLesson, נקראת ישירות
// מ-app/api/admin/lessons) - זה כאן משמש רק לתצוגה מקדימה/בדיקה/יצירה ידנית מעמוד הניהול,
// אז פשוט מראה את השיעור המפורסם האחרון (עד 7 ימים אחורה, כדי לא "לזייף" שיעור ישן כחדש)
async function newLessonVars(): Promise<VarsResult> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const { data: lessons } = await supabaseAdmin
    .from('lessons')
    .select('id, title')
    .eq('published', true)
    .gte('created_at', weekAgo.toISOString())
    .order('created_at', { ascending: false })
    .limit(1);

  if (!lessons || lessons.length === 0) return { reason: 'no_new_lessons' };

  return {
    vars: {
      headline: 'שיעור חדש',
      lesson_url: `https://www.shirandimor.com/lessons/${lessons[0].id}`,
      lessons: `*${lessons[0].title}*`,
      lessons_plain: lessons[0].title,
    },
  };
}

// --- 3. השבוע באתר (שירן 13.12: "להראות לכולם כמה ומה יש באתר") ---------------------------------
// יוצא בראשון לכולם (מנויים ולא-מנויים): מה יצא בשבוע שעבר (עדכוני עסקאות, עסקאות חדשות, שיעורים
// חדשים - רק מה שבאמת קרה, בלי הפסדים/רווחים) + הלייבים של השבוע
async function weeklyLivesVars(): Promise<VarsResult> {
  const now = new Date();
  const weekFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [{ data: lives }, tradeAlerts, newTrades, newLessons] = await Promise.all([
    supabaseAdmin.from('lives').select('title, scheduled_at').eq('published', true)
      .gte('scheduled_at', now.toISOString()).lte('scheduled_at', weekFromNow.toISOString()).order('scheduled_at', { ascending: true }),
    supabaseAdmin.from('notification_log').select('id', { count: 'exact', head: true }).eq('kind', 'trade').eq('audience', 'subscribers').gte('created_at', weekAgo),
    supabaseAdmin.from('trades').select('id', { count: 'exact', head: true }).gte('opened_at', weekAgo),
    supabaseAdmin.from('lessons').select('id', { count: 'exact', head: true }).eq('published', true).gte('created_at', weekAgo),
  ]);

  const lines: string[] = [];
  if ((tradeAlerts.count ?? 0) > 0) lines.push(`• ${tradeAlerts.count} עדכוני עסקאות שיצאו לטלפון בזמן אמת`);
  if ((newTrades.count ?? 0) > 0) lines.push(`• ${newTrades.count === 1 ? 'עסקה חדשה אחת נפתחה' : `${newTrades.count} עסקאות חדשות נפתחו`} בתיק`);
  if ((newLessons.count ?? 0) > 0) lines.push(`• ${newLessons.count === 1 ? 'שיעור חדש עלה' : `${newLessons.count} שיעורים חדשים עלו`} לספרייה`);

  if ((!lives || lives.length === 0) && lines.length === 0) return { reason: 'no_lives_this_week' };

  return {
    vars: {
      last_week: lines.length ? lines.join('\n') : '• שבוע שקט - בלי עסקאות חדשות',
      lives_list: lives && lives.length
        ? lives.map((l) => `*${israelDateLabel(new Date(l.scheduled_at))}, ${israelTimeLabel(new Date(l.scheduled_at))}* - ${l.title}`).join('\n')
        : 'השבוע אין לייב מתוכנן - נעדכן כשייקבע',
    },
  };
}

// --- 5/6/7. תזכורות לייב --------------------------------------------------------------------
async function getLiveOnDate(targetDate: Date) {
  const startOfDay = new Date(targetDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(targetDate);
  endOfDay.setHours(23, 59, 59, 999);

  const { data } = await supabaseAdmin
    .from('lives')
    .select('id, title, scheduled_at')
    .eq('published', true)
    .gte('scheduled_at', startOfDay.toISOString())
    .lte('scheduled_at', endOfDay.toISOString())
    .order('scheduled_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  return data;
}

function liveVars(live: { title: string; scheduled_at: string }): Vars {
  const scheduledAt = new Date(live.scheduled_at);
  return { live_title: live.title, date: israelDateLabel(scheduledAt), time: israelTimeLabel(scheduledAt) };
}

const LIVE_PLACEHOLDERS = { live_title: 'שם הלייב', date: 'תאריך הלייב (יום ותאריך)', time: 'שעת הלייב' };
const LIVE_SAMPLE = { live_title: 'ניתוח שוק שבועי', date: 'יום רביעי, 4.11', time: '16:30' };
const NO_VARS = async (): Promise<VarsResult> => ({ vars: {} });

export const AUTOMATION_TEMPLATES: Record<string, AutomationTemplate> = {
  'new-lesson-announcement': {
    title: '{headline} בספרייה: {lessons_plain}',
    content: `{greeting}

עלה {headline} לספריית השיעורים שלנו: {lessons}.

כנסו לצפות כשנוח לכם, הקצב שלכם:
{lesson_url}

{closing}`,
    placeholders: { headline: '"שיעור חדש" או "3 שיעורים חדשים"', lessons: 'שמות השיעורים (מודגשים)', lessons_plain: 'שמות השיעורים (טקסט רגיל)', lesson_url: 'קישור ישיר לשיעור עצמו', ...GREETING_CLOSING_PLACEHOLDERS },
    sample: { headline: 'שיעור חדש', lessons: '*איך לקבוע סטופ לוס*', lessons_plain: 'איך לקבוע סטופ לוס', lesson_url: 'https://www.shirandimor.com/lessons' },
    getVars: newLessonVars,
    scheduledHour: 9,
    closingPlan: 'daily',
    cronDays: 'none',
  },

  'weekly-lessons-reminder': {
    title: 'תזכורת: יש לכם ספריית שיעורים שלמה באתר',
    content: `{greeting}

תזכורת קצרה - יש לכם ספריית שיעורים מלאה באתר, שווה להיכנס אליה:

*איך מתחילים* - לבסיס לפני שצוללים פנימה
*מסחר תוך-יומי*
*מסחר סווינג*
*אסטרטגיות שונות*

ועוד הרבה. כנסו בזמן שנוח לכם:
https://www.shirandimor.com/lessons

{closing}`,
    placeholders: GREETING_CLOSING_PLACEHOLDERS,
    sample: {},
    getVars: NO_VARS,
    scheduledHour: 10,
    closingPlan: 'generic',
    cronDays: 'none', // הוסרה מ-vercel.json (שירן 7.12): כפולה להודעה על כל שיעור חדש
  },

  'weekly-lives-reminder': {
    title: 'השבוע באתר: מה היה ומה מחכה לנו',
    content: `{greeting}

מה יצא אצלנו בשבוע שעבר:
{last_week}

ומה מחכה השבוע:
{lives_list}

כדאי להכניס את הלייב ליומן מראש - בזימון יש גם את הלינק לכניסה:
https://www.shirandimor.com/lives

{closing}`,
    placeholders: { last_week: 'מה יצא בשבוע שעבר (עדכוני עסקאות, עסקאות חדשות, שיעורים חדשים)', lives_list: 'רשימת הלייבים של השבוע (שורה לכל לייב)', ...GREETING_CLOSING_PLACEHOLDERS },
    sample: { last_week: '• 5 עדכוני עסקאות שיצאו לטלפון בזמן אמת\n• 2 עסקאות חדשות נפתחו בתיק\n• שיעור חדש עלה לספרייה', lives_list: '*יום שני, 9.11, 16:30* - ניתוח שוק שבועי' },
    getVars: weeklyLivesVars,
    scheduledHour: 12,
    closingPlan: 'sunday',
    cronDays: [0], // "0 10 * * 0" ב-vercel.json - יום ראשון
  },

  // שחזור מדויק של ההודעה האמיתית ששירן כבר שלחה
  'trades-explanation': {
    title: 'עסקאות פתוחות בתיק המסחר שלי - עדיין רלוונטיות?',
    content: `{greeting}

רציתי להזכיר: עסקאות פתוחות בתיק המסחר שלי יכולות להיות *עדיין רלוונטיות*, כל עוד הן לא הגיעו לסטופ לוס ולא עברו את המחיר המקסימלי.

חשוב לדעת שהמחיר המקסימלי מתעדכן בכל עסקה פתוחה - בתיק המסחר שלי יש עמודה שמראה עד איזה מחיר עדיין אפשר להיכנס לעסקה.

אז כנסו לתיק המסחר שלי, תבדקו מה מתאים לכם, ותחליטו בעצמכם על מה אתם רוצים לעבוד. 📂

*ולא לשכוח את הכלל החשוב:*
חייבים לקבוע סיכון כספי לעסקה, ולחשב כמה מניות אפשר להיכנס לפי הסיכון הכספי שלכם.

הנוסחה פשוטה:
*סיכון כספי לעסקה ÷ גודל הסטופ לוס = כמות המניות שאפשר לקנות בעסקה* 🧮

קודם הסיכון, ורק אחריו הכניסה.

שירן

{closing}`,
    placeholders: GREETING_CLOSING_PLACEHOLDERS,
    sample: {},
    getVars: NO_VARS,
    scheduledHour: 13,
    closingPlan: 'generic',
    cronDays: [1], // "0 11 * * 1" ב-vercel.json - שני בלבד (שירן 7.12: פחות התראות, אנשים מכבים)
  },

  'live-tomorrow-reminder': {
    title: 'מחר יש לייב - {live_title}',
    content: `{greeting}

תזכורת - *מחר*, {date}, ב-*{time}* יש לנו לייב: {live_title}.

כבר עכשיו תיכנסו לעמוד הלייבים ותוסיפו את המפגש ליומן, כדי שלא תפספסו - כשתוסיפו את הזימון ליומן, תקבלו בתוכו גם את הלינק לכניסה ללייב עצמו:
https://www.shirandimor.com/lives

נתראה מחר 🤩

{closing}`,
    placeholders: { ...LIVE_PLACEHOLDERS, ...GREETING_CLOSING_PLACEHOLDERS },
    sample: LIVE_SAMPLE,
    getVars: async () => {
      const live = await getLiveOnDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
      return live ? { vars: liveVars(live) } : { reason: 'no_live_tomorrow' };
    },
    scheduledHour: 20,
    closingPlan: 'daily',
    cronDays: 'none', // הוסרה מ-vercel.json (שירן 7.12): מספיקות 'לייב היום' ו'מתחיל בקרוב'
  },

  'live-today-reminder': {
    title: 'היום יש לייב - {live_title}',
    content: `{greeting}

🔗 *לינק ללייב היום ב-{time}*

יש לנו לייב: {live_title} - נכנסים לאתר כדי לקבל את הלינק להצטרפות:
https://www.shirandimor.com/lives

נתראה בלייב 🤩

{closing}`,
    placeholders: { ...LIVE_PLACEHOLDERS, ...GREETING_CLOSING_PLACEHOLDERS },
    sample: LIVE_SAMPLE,
    getVars: async () => {
      const live = await getLiveOnDate(new Date());
      return live ? { vars: liveVars(live) } : { reason: 'no_live_today' };
    },
    scheduledHour: 13,
    closingPlan: 'daily',
    cronDays: 'daily', // "0 11 * * *" ב-vercel.json
  },

  // רץ כל 5 דקות (pg_cron) - יוצא כ-30 דקות לפני כל לייב
  'live-starting-soon-reminder': {
    title: 'עוד מעט מתחיל הלייב - {live_title}',
    content: `{greeting}

עוד מעט, *ב-{time}*, מתחיל הלייב: {live_title}.

הכניסה דרך האתר:
https://www.shirandimor.com/lives

מתחילים בזמן ⏰`,
    placeholders: { ...LIVE_PLACEHOLDERS, greeting: GREETING_CLOSING_PLACEHOLDERS.greeting },
    sample: LIVE_SAMPLE,
    getVars: async () => {
      const live = await getLiveOnDate(new Date());
      if (!live) return { reason: 'no_live_today' };
      const minutesUntil = (new Date(live.scheduled_at).getTime() - Date.now()) / (60 * 1000);
      // רץ כל 5 דקות דרך pg_cron (ר' app/api/cron/live-starting-soon) - יוצא כ-30 דק' לפני הלייב.
      // הקרון היומי של Vercel רץ "מתישהו בתוך השעה" (1.12 רץ ב-16:17 ללייב של 16:30) - לכן הוחלף
      if (minutesUntil < 0 || minutesUntil > 32) return { reason: 'not_starting_soon' };
      // הפתיחה לפי השעה האמיתית (יוצא חצי שעה לפני כל לייב - גם 16:00 וגם 19:30), לא לפי scheduledHour
      // קבוע - אחרת לייב של 20:00 נפתח ב"צהריים טובים" (קרה ב-3.12)
      return { vars: { ...liveVars(live), greeting: greetingForHour(israelNow().getHours()) } };
    },
    scheduledHour: 16,
    closingPlan: 'daily',
    cronDays: 'daily', // pg_cron כל 5 דקות (live-starting-soon-5min), לא vercel.json
  },

  // 'weekly-trading-plan-reminder' הוסרה (שירן 7.12): תזכורת קבועה לכולם = רעש. תוכנית המסחר זמינה בעמוד
  // הבית של המנוי, באזור האישי ודרך דור. נמצאת בהיסטוריית git אם צריך להחזיר (ממוקדת למי שעוד לא בנה).

  // "מסלול הסוחר שלי" (/path, שירן 3.12) - שתי אוטומציות באותו מבנה כמו כל השאר: הודעת השקה
  // חד-פעמית (מופעלת ידנית בלבד מ-/admin/automations - "ליצור טיוטה עכשיו"), ותזכורת כל שבועיים
  // ברביעי. התזכורת לא יוצאת לפני שהודעת ההשקה פורסמה בפועל, כדי שהתזכורת לא תקדים את ההשקה
  'path-launch-announcement': {
    title: 'מסלול הסוחר שלי עלה לאתר 🎯',
    content: `{greeting}

יש לי חדשות שאני ממש מתרגשת לשתף 🎯

העליתי לאתר את *מסלול הסוחר שלי* - כל הדרך שלי במסחר, מסודרת סוף סוף במקום אחד, ב-10 תחנות קצרות.

מה מחכה לכם שם?
*איפה ומתי* - איך אני מוצאת את הנקודה שבה אני נכנסת לעסקה, ולמה אני מחכה לה
*ניהול סיכון* - איך אני קובעת כמות מניות, סטופ ויעד עוד לפני שאני נכנסת
*הראש* - מה עושים אחרי רצף הפסדים, ולמה דווקא אחרי רווח צריך להיזהר
*סגנונות מסחר* - סווינג, תוך-יומי וטווח ארוך, ומה מתאים למי
ועד שורט סקוויז, חוזים עתידיים ומדד הפחד

גם אם אתם סוחרים כבר שנים - שווה לכם לעבור על זה. ככה תבינו בדיוק מה עובר לי בראש בכל התראה שאני שולחת. מכירים כבר את החומר? עונים על השאלות ועוברים תחנה תוך דקות.

ובונוס: מילון לכל מונח ששומעים בלייבים ובהתראות.

מתחילים כאן 👇
https://www.shirandimor.com/path

{closing}`,
    placeholders: GREETING_CLOSING_PLACEHOLDERS,
    sample: {},
    getVars: NO_VARS,
    scheduledHour: 10,
    closingPlan: 'generic',
    cronDays: 'none', // חד-פעמית - רק ידנית
  },

  'path-reminder': {
    title: 'כבר הצצתם במסלול הסוחר שלי?',
    content: `{greeting}

תזכורת קטנה - באתר מחכה לכם *מסלול הסוחר שלי*: 10 תחנות קצרות על איך אני בוחרת עסקאות, מנהלת סיכון ויוצאת מהן.

מי שכבר התחיל - ממשיכים מאיפה שעצרתם. מי שעוד לא - התחנה הראשונה לוקחת כמה דקות.

https://www.shirandimor.com/path

{closing}`,
    placeholders: GREETING_CLOSING_PLACEHOLDERS,
    sample: {},
    getVars: async (): Promise<VarsResult> => {
      const { data: launch } = await supabaseAdmin.from('announcements').select('id').eq('source_automation_key', 'path-launch-announcement').eq('published', true).limit(1).maybeSingle();
      if (!launch) return { reason: 'path_not_launched' };
      // כל שבועיים - רק בשבועות זוגיים (מספר שבוע מאז 1.1.1970, לפי שעון ישראל)
      const week = Math.floor(israelNow().getTime() / (7 * 864e5));
      if (week % 2 !== 0) return { reason: 'path_off_week' };
      return { vars: {} };
    },
    scheduledHour: 10,
    closingPlan: 'generic',
    cronDays: [3], // "0 8 * * 3" ב-vercel.json - רביעי (ובפועל כל שבועיים, ר' getVars)
  },

  // רצפי קליטה/טיפוח (lib/sequences.ts, lib/sequenceEngine.ts) - נרשמים כאן כדי שאפשר יהיה
  // לערוך את הנוסח של כל צעד/הודעה בעמוד /admin/automations בדיוק כמו כל אוטומציה אחרת. בלי
  // {greeting}/{closing} - אלה הודעות אישיות לאדם אחד, לא הודעות קבוצה לפי שעה קבועה.
  // cronDays:'none' כי זה לא רץ לפי cron יומי קבוע - lib/sequenceEngine.ts בודק כל יום למי
  // מגיע הצעד הבא, ושולח בפועל ישירות (לא דרך טיוטה בלוח המודעות - ר' lib/sequenceEngine.ts)
  ...Object.fromEntries(
    Object.values(SEQUENCES).flatMap((seq) =>
      seq.steps.map((step) => [
        step.key,
        {
          title: step.title,
          content: step.content,
          placeholders: {},
          sample: {},
          getVars: NO_VARS,
          scheduledHour: 9,
          closingPlan: 'generic' as ClosingPlan,
          cronDays: 'none' as const,
        },
      ])
    )
  ),
};

// התבנית בפועל - הגרסה הערוכה מהעמוד אם קיימת, אחרת ברירת המחדל מהקוד
export async function getEffectiveTemplate(key: string) {
  const def = AUTOMATION_TEMPLATES[key];
  if (!def) return null;
  const { data: rule } = await supabaseAdmin.from('automation_rules').select('title_template, content_template').eq('key', key).maybeSingle();
  return {
    title: rule?.title_template || def.title,
    content: rule?.content_template || def.content,
    customized: Boolean(rule?.title_template || rule?.content_template),
  };
}

// בונה את ההודעה המלאה. useSampleIfMissing - לתצוגה מקדימה/בדיקה לעצמי כשאין כרגע נתונים
// אמיתיים (למשל אין לייב מחר), כדי שעדיין אפשר יהיה לראות איך ההודעה תיראה
export async function buildAutomationMessage(key: string, useSampleIfMissing: boolean) {
  const def = AUTOMATION_TEMPLATES[key];
  const tpl = await getEffectiveTemplate(key);
  if (!def || !tpl) return { error: 'unknown_automation' as const };

  const result = await def.getVars();
  if ('reason' in result && !useSampleIfMissing) return { error: result.reason };

  // greeting/closing ממולאים תמיד אוטומטית, גם בתבנית ערוכה - לפי השעה הקבועה שבה האוטומציה
  // הזו באמת רצה (לא השעה הנוכחית בפועל), כדי שתצוגה מקדימה/בדיקה לעצמי בשעה אחרת עדיין תציג
  // בדיוק את מה שבאמת ייצא בזמן האמיתי
  const vars = { greeting: greetingForHour(def.scheduledHour), closing: closingFor(def.closingPlan, def.scheduledHour), ...('vars' in result ? result.vars : def.sample) };
  return {
    title: renderTemplate(tpl.title, vars),
    content: renderTemplate(tpl.content, vars),
    usedSample: 'reason' in result,
    reason: 'reason' in result ? result.reason : undefined,
  };
}

async function runTemplated(key: string) {
  const msg = await buildAutomationMessage(key, false);
  if ('error' in msg) return { drafted: false, reason: msg.error };
  return draftAutomatedAnnouncement(key, msg.title, msg.content);
}

// גרסה מיידית - נקראת ישירות מפרסום שיעור חדש (app/api/admin/lessons), במקום לחכות ל-24-48
// שעות דרך ה-cron. משתמשת באותו נוסח ערוך (אם יש) ובאותה פונקציית draftAutomatedAnnouncement
// (בדיקת שבת/כבוי + טיוטה + התראה למנהלות) - רק greeting/closing לפי השעה האמיתית של הפרסום,
// לא לפי שעה קבועה, כי זה קורה באמת עכשיו ולא לפי לוח זמנים
export async function runNewLessonAnnouncementForLesson(lessonId: string) {
  const { data: lesson } = await supabaseAdmin.from('lessons').select('title').eq('id', lessonId).maybeSingle();
  if (!lesson) return { drafted: false, reason: 'lesson_not_found' };

  const tpl = await getEffectiveTemplate('new-lesson-announcement');
  if (!tpl) return { drafted: false, reason: 'unknown_automation' };

  const hour = israelNow().getHours();
  const vars = {
    greeting: greetingForHour(hour),
    closing: closingFor('daily', hour),
    headline: 'שיעור חדש',
    lesson_url: `https://www.shirandimor.com/lessons/${lessonId}`,
    lessons: `*${lesson.title}*`,
    lessons_plain: lesson.title,
  };

  return draftAutomatedAnnouncement('new-lesson-announcement', renderTemplate(tpl.title, vars), renderTemplate(tpl.content, vars));
}
export const runWeeklyLessonsReminder = () => runTemplated('weekly-lessons-reminder');
export const runWeeklyLivesReminder = () => runTemplated('weekly-lives-reminder');
export const runTradesExplanation = () => runTemplated('trades-explanation');
export const runLiveTomorrowReminder = () => runTemplated('live-tomorrow-reminder');
export const runLiveTodayReminder = () => runTemplated('live-today-reminder');
export const runLiveStartingSoonReminder = () => runTemplated('live-starting-soon-reminder');
export const runPathReminder = () => runTemplated('path-reminder');

// --- בדיקת תקינות יומית לכל האוטומציות -----------------------------------------------------
// מריצה רק פעם ביום (ר' app/api/cron/automation-health-check), כדי שלא תצטרכי לפתוח את
// /admin/automations ולבדוק ידנית אם הכל עובד. לכל אוטומציה עם לוח זמנים קבוע (cronDays,
// לא 'none') שהיום שלה (שעון ישראל) ויש לה בפועל על מה לכתוב (getVars לא מחזיר reason - למשל
// באמת יש לייב היום), בודקים שהיא גם באמת רצה היום (last_run_at מהיום). מה שלא רץ למרות
// שהיה אמור - מתריעים עלייך בפוש אחד מרוכז. market-digest לא בתוך AUTOMATION_TEMPLATES (היא
// נכתבת ע"י AI, לא תבנית) אז מטופלת בנפרד עם אותו עקרון, בלי בדיקת getVars (אין לה "תנאי",
// רק שבת/כבוי שכבר נבדקים בתוך draftAutomatedAnnouncement עצמה)
const MARKET_DIGEST_CRON_DAYS = [0, 1, 2, 3, 4, 5]; // "0 6 * * 0-5" ב-vercel.json - לא שבת

function israelDateKey(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); // YYYY-MM-DD יציב להשוואה
}

export async function runAutomationHealthCheck(): Promise<{ checked: number; missed: string[] }> {
  const now = israelNow();
  const todayKey = israelDateKey(new Date());
  const todayWeekday = now.getDay();

  const keysToCheck = Object.keys(AUTOMATION_TEMPLATES).filter((k) => AUTOMATION_TEMPLATES[k].cronDays !== 'none');
  const { data: rules } = await supabaseAdmin
    .from('automation_rules')
    .select('key, name, enabled, last_run_at')
    .in('key', [...keysToCheck, 'market-digest']);
  const ruleByKey = new Map((rules || []).map((r) => [r.key, r]));

  const missed: string[] = [];
  let checked = 0;

  for (const key of keysToCheck) {
    const def = AUTOMATION_TEMPLATES[key];
    const scheduledToday = def.cronDays === 'daily' || (def.cronDays as number[]).includes(todayWeekday);
    if (!scheduledToday) continue;

    const rule = ruleByKey.get(key);
    if (!rule || rule.enabled === false) continue; // כבוי בכוונה - לא תקלה

    const built = await buildAutomationMessage(key, false);
    if ('error' in built) continue; // אין על מה לכתוב היום (למשל אין לייב) - לא תקלה

    checked++;
    const ranToday = rule.last_run_at && israelDateKey(new Date(rule.last_run_at)) === todayKey;
    if (!ranToday) missed.push(rule.name || key);
  }

  // market-digest בנפרד - אין לה getVars, רק תלויה ביום ובדגל enabled
  if (MARKET_DIGEST_CRON_DAYS.includes(todayWeekday)) {
    const rule = ruleByKey.get('market-digest');
    if (rule && rule.enabled !== false) {
      checked++;
      const ranToday = rule.last_run_at && israelDateKey(new Date(rule.last_run_at)) === todayKey;
      if (!ranToday) missed.push(rule.name || 'market-digest');
    }
  }

  if (missed.length > 0) {
    const { data: admins } = await supabaseAdmin.from('profiles').select('id').eq('role', 'admin');
    await sendPushToUsers(
      (admins || []).map((a) => a.id),
      {
        title: '⚠️ בדיקת אוטומציות - משהו תקוע',
        body: `${missed.length === 1 ? 'האוטומציה' : 'האוטומציות'} הבאות היו אמורות לרוץ היום ולא רצו: ${missed.join(', ')}`,
        url: '/admin/automations',
      }
    );
  }

  return { checked, missed };
}
