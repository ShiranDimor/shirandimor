import { supabaseAdmin } from '@/lib/instantLogin';
import { sendCustomMemberMessage } from '@/lib/retentionMessages';
import { isQuietNow } from '@/lib/quietHours';

// מסלול הפעלה למנויי ₪1 (שירן 14.12, agent_notes 7: "תאחד ותעשה מה שצריך").
// כל יום, לכל מנוי בחודש הראשון (מיום 4 - לפני כן רצף הפתיחה) שמפגר בצעד (onboarding_status.overdue) - נגיעה אחת באתר (הודעה אישית + התראה,
// לא ווטסאפ) על הצעד הבא שחסר לו, בנויה ממה שבחר כחשוב לו וממה שכבר עשה, עם קישור ישיר לצעד.
// כללים: לכל היותר נגיעה אחת ל-3 ימים לאותו מנוי; לא בשעות השקטות; לא ביום שבו יצא לו צעד מרצף הפתיחה
// או הודעה אחרת; בלי לוכסנים, בלי "כאן שירן", ובלי להזכיר את החיוב הקרוב או שהחודש ב-₪1 נגמר.
// לפני לייב (48 שעות) - הזמנה אישית למי שעוד לא היה בלייב ולא נרשם.

const DAY = 864e5;
export type ActivationStep = 'push' | 'lesson' | 'live' | 'journal';

export { ACTIVATION_KIND_LABEL } from '@/lib/activationLabels';

const STEP_LABEL: Record<ActivationStep, string> = { push: 'התראות', lesson: 'מסלול הסוחר', live: 'לייב ראשון', journal: 'יומן מסחר' };

// מה כבר נעשה - צורות שנכתבות אותו דבר לשני המינים
const DONE_TEXT: Record<ActivationStep, string> = { push: 'הפעלת התראות', lesson: 'התחלת את מסלול הסוחר', live: 'הגעת ללייב', journal: 'רשמת עסקה ביומן' };
const GOAL_TEXT: Record<string, string> = {
  trades: 'לקבל את העסקאות ולפעול לבד',
  learn: 'ללמוד ולהבין איך זה עובד',
  lives: 'לסחור יחד איתי בלייבים',
};

type Row = {
  id: string; full_name: string | null; day_n: number; day_m: number; overdue: number;
  push_done: boolean; lesson_done: boolean; live_done: boolean; live_registered: boolean; journal_done: boolean;
};
type Live = { id: string; title: string; scheduled_at: string };

function joinHe(a: string[]) { return a.length <= 1 ? (a[0] || '') : `${a.slice(0, -1).join(', ')} ו${a[a.length - 1]}`; }
function firstName(n: string | null) { return String(n || '').trim().split(/\s+/)[0] || ''; }
function liveWhen(iso: string) {
  return new Date(iso).toLocaleString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
}
function liveTitle(t: string) { return t.replace(/^מפגש פתוח לכולם\s*-\s*/, '').replace(/\s*-?\s*\(\d{1,2}\.\d{1,2}\.\d{4}\)\s*$/, ''); }

// הצעד הבא שחסר ושכבר "הגיע הזמן שלו" - אותם ספים כמו overdue ב-onboarding_status
export function nextStep(r: Row): ActivationStep | null {
  if (!r.push_done && r.day_n > 1) return 'push';
  if (!r.lesson_done && r.day_m > 3) return 'lesson';
  if (!r.live_done && r.day_m > 7) return 'live';
  if (!r.journal_done && r.day_n > 14) return 'journal';
  return null;
}

export function buildMessage(r: Row, step: ActivationStep, goals: string[], live: Live | null) {
  const name = firstName(r.full_name);
  const hi = name ? `היי ${name},` : 'היי,';
  const goalKey = goals.find((g) => GOAL_TEXT[g]);
  const done = (['push', 'lesson', 'live', 'journal'] as ActivationStep[]).filter((s) => r[`${s}_done` as keyof Row]);
  const lines: string[] = [hi, ''];
  if (goalKey) lines.push(`אמרת שהכי חשוב לך ${GOAL_TEXT[goalKey]}.${done.length ? ` כבר ${joinHe(done.map((s) => DONE_TEXT[s]))} - מעולה.` : ''}`, '');
  else if (done.length) lines.push(`כבר ${joinHe(done.map((s) => DONE_TEXT[s]))} - מעולה.`, '');

  if (step === 'push') {
    lines.push('הצעד שהכי יעזור עכשיו: להפעיל התראות. ככה כל עסקה שאני פותחת או סוגרת מגיעה אליך לנייד ברגע שזה קורה, עם כניסה, סטופ והסבר למה.', '', 'לוקח דקה, בכפתור בעמוד הבית.');
    return { title: 'דקה אחת שתחסוך לך לפספס עסקאות', push: 'הצעד הבא שלך באתר - לוקח דקה', body: lines.join('\n'), ctaLabel: 'להפעלת ההתראות', ctaUrl: '/' };
  }
  if (step === 'lesson') {
    lines.push(goalKey === 'learn'
      ? 'בדיוק בשביל זה בניתי את מסלול הסוחר שלי: 10 תחנות קצרות על איך אני סוחרת, מהבסיס ועד השיטה המלאה. התחנה הראשונה קצרה, ואפשר לעצור באמצע.'
      : 'הצעד הבא: התחנה הראשונה במסלול הסוחר שלי. 10 תחנות קצרות על איך אני סוחרת, ככה כל עסקה שמגיעה אליך תהיה מובנת עד הסוף. כבר יש ניסיון? אפשר לעבור ישר לשאלות.');
    return { title: 'התחנה הראשונה במסלול הסוחר', push: 'הצעד הבא שלך: תחנה ראשונה, בקצב שלך', body: lines.join('\n'), ctaLabel: 'להתחיל את המסלול', ctaUrl: '/path/start' };
  }
  if (step === 'live') {
    lines.push('הצעד הבא: להגיע ללייב אחד. לא חייבים לדבר או לשאול, אפשר פשוט להקשיב ולראות איך אני קוראת את השוק בזמן אמת.');
    if (live) lines.push('', `הלייב הקרוב: ${liveWhen(live.scheduled_at)} · ${liveTitle(live.title)}.`);
    lines.push('', 'לא מתאים בזמן? כל הלייבים מוקלטים בספרייה.');
    return { title: 'לייב אחד - רק להקשיב', push: 'הצעד הבא שלך: לייב אחד, אפשר רק להקשיב', body: lines.join('\n'), ctaLabel: 'ללוח הלייבים', ctaUrl: '/lives' };
  }
  lines.push('הצעד הבא: לרשום עסקה ראשונה ביומן המסחר. גם עסקה קטנה או עסקה על הנייר. כניסה, סטופ ויעד - ככה רואים את התוכנית לפני שנכנסים.', '', 'לוקח שתי דקות.');
  return { title: 'עסקה ראשונה ביומן', push: 'הצעד הבא שלך: שתי דקות ביומן המסחר', body: lines.join('\n'), ctaLabel: 'ליומן המסחר', ctaUrl: '/journal' };
}

export function buildLiveInvite(r: Row, live: Live) {
  const name = firstName(r.full_name);
  const when = liveWhen(live.scheduled_at);
  const body = [name ? `היי ${name},` : 'היי,', '',
    `רציתי להזמין אותך אישית ללייב הקרוב: ${liveTitle(live.title)}, ${when}.`, '',
    'עוד לא יצא לך להגיע ללייב, וזה בדיוק המקום לראות איך אני חושבת על השוק בזמן אמת. לא חייבים לדבר, אפשר פשוט להקשיב.', '',
    'ההרשמה בלחיצה אחת.'].join('\n');
  return { title: `הזמנה אישית ללייב ב${new Date(live.scheduled_at).toLocaleDateString('he-IL', { weekday: 'long', timeZone: 'Asia/Jerusalem' })}`, push: 'הזמנה אישית ממני ללייב הקרוב', body, ctaLabel: 'להרשמה ללייב', ctaUrl: '/lives' };
}

export type ActivationPlan = { userId: string; name: string; kind: string; step: ActivationStep | 'live_invite'; message: { title: string; body: string; push: string; ctaLabel: string; ctaUrl: string } };

export async function planActivation(now = Date.now()): Promise<{ plan: ActivationPlan[]; lagging: number; progress: { touched: number; advanced: number; byStep: Record<string, string> } }> {
  const [onb, prefs, msgs, seq, liveRes] = await Promise.all([
    supabaseAdmin.from('onboarding_status').select('id, full_name, day_n, day_m, overdue, excluded, push_done, lesson_done, live_done, live_registered, journal_done'),
    supabaseAdmin.from('member_preferences').select('user_id, goals, answered_at'),
    supabaseAdmin.from('member_messages').select('user_id, kind, created_at').eq('is_test', false).gte('created_at', new Date(now - 21 * DAY).toISOString()),
    supabaseAdmin.from('sequence_progress').select('user_id, last_sent_at').eq('sequence_key', 'welcome-subscriber'),
    supabaseAdmin.from('lives').select('id, title, scheduled_at').eq('published', true).gt('scheduled_at', new Date(now).toISOString()).order('scheduled_at', { ascending: true }).limit(1).maybeSingle(),
  ]);
  const live = (liveRes.data as Live | null) || null;
  const liveSoon = !!live && new Date(live.scheduled_at).getTime() - now < 48 * 3600e3;
  const goalsBy = new Map((prefs.data || []).filter((p: any) => p.answered_at).map((p: any) => [p.user_id, (p.goals || []) as string[]]));
  const lastAny = new Map<string, number>(); const lastAct = new Map<string, number>(); const invited = new Map<string, number>();
  (msgs.data || []).forEach((m: any) => {
    const t = new Date(m.created_at).getTime();
    lastAny.set(m.user_id, Math.max(lastAny.get(m.user_id) || 0, t));
    if (String(m.kind).startsWith('activation_')) lastAct.set(m.user_id, Math.max(lastAct.get(m.user_id) || 0, t));
    if (m.kind === 'activation_live_invite') invited.set(m.user_id, Math.max(invited.get(m.user_id) || 0, t));
  });
  const seqLast = new Map((seq.data || []).filter((s: any) => s.last_sent_at).map((s: any) => [s.user_id, new Date(s.last_sent_at).getTime()]));

  const rows = ((onb.data || []) as (Row & { excluded: boolean })[]).filter((r) => !r.excluded && r.day_n >= 4 && r.day_n < 30);
  const plan: ActivationPlan[] = [];
  let lagging = 0;
  for (const r of rows) {
    const step = nextStep(r);
    const inviteDue = liveSoon && !r.live_done && !r.live_registered && r.day_n >= 3 && !(invited.get(r.id)! > now - 3 * DAY);
    if (r.overdue >= 1) lagging++;
    if (!inviteDue && (r.overdue < 1 || !step)) continue;
    // לכל היותר נגיעה אחת ל-3 ימים; לא ביום שכבר קיבל הודעה אחרת או צעד מרצף הפתיחה
    if ((lastAct.get(r.id) || 0) > now - 3 * DAY) continue;
    if ((lastAny.get(r.id) || 0) > now - 1 * DAY) continue;
    if ((seqLast.get(r.id) || 0) > now - 1 * DAY) continue;
    if (inviteDue && live) {
      plan.push({ userId: r.id, name: r.full_name || '', kind: 'activation_live_invite', step: 'live_invite', message: buildLiveInvite(r, live) });
    } else if (step) {
      plan.push({ userId: r.id, name: r.full_name || '', kind: `activation_${step}`, step, message: buildMessage(r, step, goalsBy.get(r.id) || [], live) });
    }
  }

  // מה התקדם מאז השבוע שעבר: מתוך מי שקיבל נגיעת הפעלה לפני 7-14 ימים - כמה כבר עשו את הצעד שעליו קיבלו
  const doneBy = new Map(((onb.data || []) as Row[]).map((r) => [r.id, r]));
  const weekAgo = (msgs.data || []).filter((m: any) => String(m.kind).startsWith('activation_') && new Date(m.created_at).getTime() <= now - 7 * DAY && new Date(m.created_at).getTime() > now - 14 * DAY);
  const byStep: Record<string, string> = {}; let advanced = 0;
  const tally: Record<string, [number, number]> = {};
  for (const m of weekAgo as any[]) {
    const s = String(m.kind).replace('activation_', '');
    const r = doneBy.get(m.user_id); if (!r) continue;
    const ok = s === 'live_invite' ? (r.live_done || r.live_registered) : !!r[`${s}_done` as keyof Row];
    tally[s] = tally[s] || [0, 0]; tally[s][1]++; if (ok) { tally[s][0]++; advanced++; }
  }
  for (const [s, [a, n]] of Object.entries(tally)) byStep[s === 'live_invite' ? 'הזמנה ללייב' : STEP_LABEL[s as ActivationStep] || s] = `${a} מתוך ${n}`;
  return { plan, lagging, progress: { touched: weekAgo.length, advanced, byStep } };
}

export async function runActivation(opts: { dryRun?: boolean } = {}) {
  const { plan, lagging, progress } = await planActivation();
  const quiet = isQuietNow();
  let sent = 0;
  if (!opts.dryRun && !quiet) {
    for (const p of plan) {
      const r = await sendCustomMemberMessage(p.userId, p.kind, p.message).catch(() => ({ ok: false }));
      if ((r as any).ok) sent++;
    }
  }
  const stepCount: Record<string, number> = {};
  plan.forEach((p) => { const l = p.step === 'live_invite' ? 'הזמנה ללייב' : STEP_LABEL[p.step]; stepCount[l] = (stepCount[l] || 0) + 1; });
  const steps = Object.entries(stepCount).map(([k, v]) => `${k} ${v}`).join(', ');
  const prog = progress.touched ? ` התקדמו מאז השבוע שעבר: ${Object.entries(progress.byStep).map(([k, v]) => `${k} ${v}`).join(', ')}.` : '';
  const line = `מסלול הפעלה: ${lagging} בחודש הראשון מפגרים בצעד, ${opts.dryRun ? `${plan.length} היו מקבלים נגיעה` : quiet && plan.length ? `${plan.length} ממתינים לשעות המותרות` : `${sent} קיבלו נגיעה`}${steps ? ` (${steps})` : ''}.${prog}`;
  return { line, plan, sent, lagging, progress, quiet };
}
