import { personalWaText } from '@/lib/retentionWhatsApp';
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendRetentionMessage, type RetentionKind } from '@/lib/retentionMessages';
import { isQuietNow } from '@/lib/quietHours';
import { GOAL_LABEL } from '@/lib/memberGoals';
import { runActivation } from '@/lib/activationTrack';

// סוכן השימור (שירן 3.12): פעם ביום עובר על כל המנויים הפעילים - לא רק החדשים - ומחליט לכל אחד
// ירוק / כתום / אדום, לפי מה שחשוב לו (השאלה "מה הכי חשוב לך") ולפי מה שהוא עושה בפועל.
// מה הוא עושה לבד: הודעה אישית באתר + התראה (רק בשעות המותרות, מקסימום אחת בשבוע לאדם).
// מה הוא משאיר לשירן: משימה "לדבר עם..." בלוח עם נוסח מוכן ולינק wa.me - היא שולחת בעצמה.
// לעולם לא שולח ווטסאפ ולא קורא ממנו.

const DAY = 864e5;
const KIND_LABEL: Record<RetentionKind, string> = { after_losses: 'אחרי הפסדים', vanished: 'נעלם', feedback: 'שאלה אישית', checkin: 'איך מרגיש לך' };
// יום קבוע בשבוע לכל מנוי (ראשון-שישי) לנגיעה האישית - מפזר את ההודעות לאורך השבוע
function weekdayBucket(id: string) { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 6; }
// שליחה אוטומטית למנויים - כבויה עד ששירן מאשרת את נוסחי ההודעות (3.12). עד אז הסוכן מחשב,
// מעדכן את הלוח ופותח משימות, ומראה בלוח למי *היה* שולח
export const RETENTION_AUTO_SEND = true; // שירן אישרה את הנוסחים 3.12
const TRACKING_START = new Date('2026-12-02T00:00:00+02:00').getTime(); // last_seen נאסף מ-2.12

type Member = {
  id: string; name: string; firstName: string; phone: string | null;
  startedAt: number; dayN: number; lastSeen: number | null;
  goals: string[]; pushOk: boolean; receivedRecently: boolean; clickedRecently: boolean;
  lesson30: boolean; live30: boolean; journal30: boolean; overdue: number; missing: string[];
};

export type RetentionRow = { id: string; name: string; phone: string | null; dayN: number; goals: string[]; level: 'green' | 'orange' | 'red'; reasons: string[]; daysSinceSeen: number | null; pushOk: boolean; firstChargeDate: string | null };

function prettyPhone(p: string) {
  const d = p.replace(/\D/g, '').replace(/^972/, '0');
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3)}` : p;
}

function waLink(phone: string | null, text: string) {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '').replace(/^0/, '972');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

// רשימות שירן ב-admin_kv: 'retention-skip' (נלחץ "לא להציע שוב") ו-'cancel-queue' (מאירוע "ביטולים" ביומן, [{name,date}])
async function kvList(key: string): Promise<any[]> {
  const { data } = await supabaseAdmin.from('admin_kv').select('value').eq('key', key).maybeSingle();
  try { const v = JSON.parse(data?.value || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
const norm = (x: string) => String(x || '').replace(/["'׳״]/g, '').replace(/\s+/g, ' ').trim();
async function blockedNames(): Promise<string[]> {
  const [skip, cq] = await Promise.all([kvList('retention-skip'), kvList('cancel-queue')]);
  return [...skip.map((x: any) => norm(typeof x === 'string' ? x : x?.name)), ...cq.map((x: any) => norm(x?.name))].filter(Boolean);
}
// כל המילים בשם שברשימה מופיעות בשם המנוי (גם בסדר הפוך, "כפרי גדעון"), בלי תלות ב-י/ו ("בינימין" = "בנימין")
export function nameBlocked(full: string, list: string[]): boolean {
  const toks = (x: string) => norm(x).replace(/[()]/g, ' ').split(' ').map((t) => t.replace(/[יו]/g, '')).filter(Boolean);
  const ft = toks(full);
  return list.some((b) => { const bt = toks(b); return bt.length > 0 && bt.every((t) => ft.includes(t)); });
}

// 17.12 (שירן: "משימות שכבר טופלו, כפילויות וחוסר סנכרון"): משימת "לדבר עם X" פתוחה נסגרת לבד כש-X כבר לא
// מנוי פעיל, כשהוא בחודש ה-₪1 (מטופל בעמוד מנויי ₪1), כשהוא ברשימת הביטולים/"לא להציע שוב", או כשהמשימה בת יותר מ-10 ימים
async function closeStaleTalkTasks(members: Member[]) {
  const { data: open } = await supabaseAdmin.from('ceo_tasks').select('id, title, created_at').is('done_at', null).like('title', 'לדבר עם %').in('source', ['retention']);
  if (!open?.length) return;
  const blocked = await blockedNames();
  const { data: tw } = await supabaseAdmin.from('trial_watch').select('user_id');
  const trial = new Set((tw || []).map((r: any) => r.user_id));
  const ids: number[] = [];
  for (const t of open) {
    if (/שיחת שימור/.test(t.title)) continue; // משימות יום-לפני-החיוב נשארות
    const name = t.title.replace(/^לדבר עם /, '').trim();
    const m = members.find((x) => nameBlocked(x.name, [name]));
    const old = Date.now() - new Date(t.created_at).getTime() > 10 * DAY;
    if (!m || trial.has(m.id) || nameBlocked(name, blocked) || old) ids.push(t.id);
  }
  if (ids.length) await supabaseAdmin.from('ceo_tasks').update({ done_at: new Date().toISOString() }).in('id', ids);
}

// יום לפני החיוב של מי שביקש לבטל - משימה לשיחת שימור (שירן 16.12: "יום לפני אני מדברת איתו")
async function cancelQueueTasks(members: Member[]): Promise<number> {
  const cq = await kvList('cancel-queue');
  const tomorrow = new Date(Date.now() + DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  let n = 0;
  for (const c of cq) {
    if (!c?.name || c.date !== tomorrow) continue;
    const title = `שיחת שימור עם ${c.name} - מחר החיוב (ביקש לבטל)`;
    const { data: ex } = await supabaseAdmin.from('ceo_tasks').select('id').eq('title', title).gte('created_at', new Date(Date.now() - 5 * DAY).toISOString()).limit(1);
    if (ex && ex.length) continue;
    const matches = members.filter((m) => nameBlocked(m.name, [norm(c.name)]));
    const m = matches.length === 1 ? matches[0] : null;
    const note = m?.phone ? `טלפון: ${prettyPhone(m.phone)}\nלשלוח בווטסאפ (את כותבת): ${waLink(m.phone, `היי ${m.firstName}, מה שלומך?`)}` : 'מהרשימה ביומן "ביטולים"';
    const { error } = await supabaseAdmin.from('ceo_tasks').insert({ title, note, dept: 'מנויים', due_date: today, urgent: true, source: 'retention' });
    if (!error) n++;
  }
  return n;
}

async function loadMembers(): Promise<Member[]> {
  const since30 = new Date(Date.now() - 30 * DAY).toISOString();
  const since7 = new Date(Date.now() - 7 * DAY).toISOString();
  const since14 = new Date(Date.now() - 14 * DAY).toISOString();
  const [profiles, prefs, subs, receipts, acts, journal, onb] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, full_name, phone, subscription_started_at, last_seen_at')
      .eq('subscription_status', 'active').neq('role', 'admin').or('excluded_from_subscriber_list.is.null,excluded_from_subscriber_list.eq.false'),
    supabaseAdmin.from('member_preferences').select('user_id, goals, answered_at'),
    supabaseAdmin.from('push_subscriptions').select('id, user_id').is('invalid_at', null).not('user_id', 'is', null),
    supabaseAdmin.from('notification_receipts').select('push_subscription_id, received_at, clicked_at').gte('received_at', since14),
    supabaseAdmin.from('member_activity').select('user_id, kind').gte('created_at', since30),
    supabaseAdmin.from('journal_entries').select('user_id').gte('opened_at', since30),
    supabaseAdmin.from('onboarding_status').select('id, overdue, push_done, lesson_done, live_done, journal_done, portfolio_done'),
  ]);
  const subUser = new Map((subs.data || []).map((s: any) => [s.id, s.user_id]));
  const pushUsers = new Set((subs.data || []).map((s: any) => s.user_id));
  const received = new Set<string>(); const clicked = new Set<string>();
  (receipts.data || []).forEach((r: any) => {
    const u = subUser.get(r.push_subscription_id); if (!u) return;
    if (r.received_at >= since7) received.add(u);
    if (r.clicked_at) clicked.add(u);
  });
  // אם בשבוע האחרון לא יצאו בכלל התראות (שבוע שקט) - אין ממה להסיק שהתראות "לא מגיעות"
  const receiptsMeaningful = received.size > 0;
  const goalsBy = new Map((prefs.data || []).filter((p: any) => p.answered_at).map((p: any) => [p.user_id, p.goals || []]));
  const actBy = new Map<string, Set<string>>();
  (acts.data || []).forEach((a: any) => { if (!actBy.has(a.user_id)) actBy.set(a.user_id, new Set()); actBy.get(a.user_id)!.add(a.kind); });
  const journalUsers = new Set((journal.data || []).map((j: any) => j.user_id));
  const overdueBy = new Map((onb.data || []).map((o: any) => [o.id, o.overdue]));
  // אילו צעדים בפועל עוד לא נעשו - כדי שבמשימה לשירן יהיה כתוב במילים מה חסר, ולא "מתעכב ב-2 צעדים"
  const STEP_LABELS: [string, string][] = [['push_done', 'לא הפעיל התראות'], ['lesson_done', 'לא צפה בשיעור'], ['live_done', 'לא הגיע ללייב']];
  const missingBy = new Map((onb.data || []).map((o: any) => [o.id, STEP_LABELS.filter(([k]) => !o[k]).map(([, l]) => l)]));

  return (profiles.data || []).filter((p: any) => p.subscription_started_at).map((p: any) => {
    const startedAt = new Date(p.subscription_started_at).getTime();
    return {
      id: p.id, name: p.full_name || '', firstName: String(p.full_name || '').trim().split(/\s+/)[0] || '', phone: p.phone,
      startedAt, dayN: Math.floor((Date.now() - startedAt) / DAY) + 1,
      lastSeen: p.last_seen_at ? new Date(p.last_seen_at).getTime() : null,
      goals: goalsBy.get(p.id) || [], pushOk: pushUsers.has(p.id), receivedRecently: !receiptsMeaningful || received.has(p.id), clickedRecently: clicked.has(p.id),
      lesson30: !!actBy.get(p.id)?.has('lesson_view'), live30: !!actBy.get(p.id)?.has('live_join'), journal30: journalUsers.has(p.id),
      overdue: overdueBy.get(p.id) ?? 0, missing: missingBy.get(p.id) || [],
    };
  });
}

function daysSinceSeen(m: Member): number {
  const ref = m.lastSeen ?? Math.max(m.startedAt, TRACKING_START);
  return Math.floor((Date.now() - ref) / DAY);
}

export function assess(m: Member): { level: 'green' | 'orange' | 'red'; reasons: string[] } {
  const reasons: string[] = []; let red = false; let orange = false;
  // שבוע ראשון: מנוי חדש מטופל ב"מנויים חדשים" (הודעת פתיחה + קבוצה). אין טעם לשאול "איך הולך"
  // או לסמן "התראות לא מגיעות" למי שהצטרף אתמול (שירן 9.12, יוסי רכמן)
  if (m.dayN <= 7) return { level: 'green', reasons: [`הצטרף לפני ${m.dayN === 1 ? 'יום' : `${m.dayN} ימים`} - הפתיחה בעמוד "לידים חדשים"`] };
  const seenGap = daysSinceSeen(m);
  const reachable = m.pushOk && m.receivedRecently;
  const onlyTrades = m.goals.length > 0 && m.goals.every((g) => g === 'trades');

  // חודש ראשון = לפני החיוב הראשון (יום 30 הוא יום החיוב - מי שעבר אותו כבר משלם/ת מלא)
  const firstMonth = m.dayN < 30;
  if (firstMonth) {
    const charge = new Date(m.startedAt + 30 * DAY).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });
    const what = m.missing.length ? ` - ${m.missing.join(', ')}` : '';
    if (m.overdue >= 2) { red = true; reasons.push(`בחודש הראשון, החיוב הבא ב-${charge}${what}`); }
    else if (m.overdue === 1) { orange = true; reasons.push(`בחודש הראשון, החיוב הבא ב-${charge}${what}`); }
  }
  if (!m.pushOk) { if (onlyTrades || firstMonth) red = true; else orange = true; reasons.push('לא מקבל התראות על עסקאות'); }
  else if (!m.receivedRecently) { orange = true; reasons.push('ההתראות לא מגיעות למכשיר בשבוע האחרון'); }
  if (seenGap >= 14) {
    if (!reachable) { red = true; reasons.push(`לא נכנס לאתר ${seenGap} ימים`); }
    else if (!onlyTrades) { orange = true; reasons.push(`לא נכנס לאתר ${seenGap} ימים (רק מקבל התראות)`); }
  }
  if (!firstMonth && m.goals.includes('learn') && !m.lesson30) { orange = true; reasons.push('בחר "ללמוד" ולא צפה בשיעור בחודש האחרון'); }
  if (!firstMonth && m.goals.includes('lives') && !m.live30) { orange = true; reasons.push('בחר "לייבים" ולא הגיע ללייב בחודש האחרון'); }
  return { level: red ? 'red' : orange ? 'orange' : 'green', reasons };
}

async function lossStreak(): Promise<{ active: boolean; since: number | null }> {
  // 3 העסקאות האחרונות שנסגרו - כולן בהפסד, והאחרונה בשבוע האחרון
  const { data } = await supabaseAdmin.from('trades').select('closed_at, realized_pnl_usd').eq('status', 'closed').not('closed_at', 'is', null).order('closed_at', { ascending: false }).limit(3);
  const rows = data || [];
  if (rows.length < 3) return { active: false, since: null };
  const allLoss = rows.every((r: any) => Number(r.realized_pnl_usd) < 0);
  const recent = Date.now() - new Date(rows[0].closed_at).getTime() < 7 * DAY;
  return allLoss && recent ? { active: true, since: new Date(rows[2].closed_at).getTime() } : { active: false, since: null };
}

export async function computeRetention(): Promise<RetentionRow[]> {
  const members = await loadMembers();
  return members.map((m) => {
    const a = assess(m);
    return { id: m.id, name: m.name, phone: m.phone, dayN: m.dayN, goals: m.goals, level: a.level, reasons: a.reasons, daysSinceSeen: m.lastSeen !== null ? daysSinceSeen(m) : null, pushOk: m.pushOk,
      firstChargeDate: m.dayN < 30 ? new Date(m.startedAt + 30 * DAY).toISOString().slice(0, 10) : null };
  });
}

export async function runRetentionAgent(opts: { dryRun?: boolean } = {}) {
  const members = await loadMembers();
  const streak = await lossStreak();
  const now = Date.now();
  const { data: msgs } = await supabaseAdmin.from('member_messages').select('user_id, kind, created_at').eq('is_test', false).gte('created_at', new Date(now - 400 * DAY).toISOString());
  const lastAny = new Map<string, number>(); const lastKind = new Map<string, number>();
  (msgs || []).forEach((r: any) => {
    const t = new Date(r.created_at).getTime();
    lastAny.set(r.user_id, Math.max(lastAny.get(r.user_id) || 0, t));
    const k = `${r.user_id}:${r.kind}`; lastKind.set(k, Math.max(lastKind.get(k) || 0, t));
  });
  const ago = (uid: string, kind?: RetentionKind) => { const t = kind ? lastKind.get(`${uid}:${kind}`) : lastAny.get(uid); return t ? (now - t) / DAY : Infinity; };

  const statusRows: { user_id: string; level: string; reasons: string[]; computed_at: string }[] = [];
  const toSend: { m: Member; kind: RetentionKind }[] = [];
  const reds: { m: Member; reasons: string[] }[] = [];

  const ilWeekday = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' })).getDay(); // 0=ראשון
  for (const m of members) {
    const a = assess(m);
    statusRows.push({ user_id: m.id, level: a.level, reasons: a.reasons, computed_at: new Date().toISOString() });
    if (a.level === 'red') reds.push({ m, reasons: a.reasons });
    // שירן 3.12: יחס אישי לכל המנויים, לא רק למי שבסיכון.
    // אחרי תקופת הפסדים - לכולם (כולם חוו אותה), לא יותר מפעם ב-14 יום, ולא ביום שכבר קיבל/ה הודעה
    if (streak.active && m.dayN >= 3 && ago(m.id, 'after_losses') > 14 && ago(m.id) >= 2) { toSend.push({ m, kind: 'after_losses' }); continue; }
    // נגיעה אישית כל שבועיים, לסירוגין: "איך את/ה מרגיש/ה" ואז "מה עזר ומה חסר". מתחילים מיום 14
    // (בשבועיים הראשונים יש את כרטיס הצעדים). לכל מנוי יום קבוע בשבוע (לפי המזהה) - כדי שלא כולם
    // יקבלו באותו יום, ושהתשובות אלייך יתפזרו לאורך השבוע. מי שלא נכנס/ה 14 יום - מקבל/ת את נוסח "נעלם"
    if (m.dayN < 14 || ago(m.id) < 7) continue;
    if (weekdayBucket(m.id) !== ilWeekday) continue;
    const lastTouch = Math.min(ago(m.id, 'checkin'), ago(m.id, 'feedback'), ago(m.id, 'vanished'));
    if (lastTouch < 13) continue;
    const lastWasCheckin = Math.min(ago(m.id, 'checkin'), ago(m.id, 'vanished')) < ago(m.id, 'feedback');
    const kind: RetentionKind = lastWasCheckin ? 'feedback' : (daysSinceSeen(m) >= 14 ? 'vanished' : 'checkin');
    toSend.push({ m, kind });
  }

  let sent = 0; const sentNames: string[] = []; const sentKinds = new Set<RetentionKind>();
  const quiet = isQuietNow();
  if (!opts.dryRun && !quiet && RETENTION_AUTO_SEND) {
    for (const s of toSend) {
      const r = await sendRetentionMessage(s.m.id, s.kind).catch(() => ({ ok: false }));
      if ((r as any).ok) { sent++; sentNames.push(`${s.m.name} (${KIND_LABEL[s.kind]})`); sentKinds.add(s.kind); }
    }
    // עותק בדיקה לשירן - פעם אחת לכל נוסח שיצא בפועל בריצה הזו (לא פעם לכל נמען), כדי שתוכל
    // לראות בדיוק מה נשלח בלי לחכות שמנוי/ה ישתף אותה
    if (sentKinds.size) {
      const { data: admins } = await supabaseAdmin.from('profiles').select('id').eq('role', 'admin');
      for (const admin of admins || []) {
        for (const kind of sentKinds) {
          await sendRetentionMessage(admin.id, kind, { test: true }).catch(() => null);
        }
      }
    }
  }

  // מסלול ההפעלה למנויי ₪1 (שירן 14.12) - אחרי הודעות השימור, כדי לא לשלוח שתי הודעות לאותו אדם באותו יום
  const activation = await runActivation({ dryRun: opts.dryRun || !RETENTION_AUTO_SEND }).catch((e) => ({ line: `מסלול הפעלה: שגיאה - ${e instanceof Error ? e.message : 'לא ידוע'}`, plan: [], sent: 0 }));

  // משימות לשירן - רק לאדומים שהאתר לא מגיע אליהם בהתראות, בלי כפילויות (אותו אדם ב-14 הימים האחרונים), עד 4 בריצה
  let tasks = 0;
  if (!opts.dryRun) await closeStaleTalkTasks(members).catch(() => {});
  if (!opts.dryRun) tasks += await cancelQueueTasks(members).catch(() => 0);
  if (!opts.dryRun && reds.length) {
    // שירן 16.12: "יש כאלו ששלחתי כמה פעמים ואין לי כבר מה לשלוח" - אותו אדם לא חוזר לפני 45 יום,
    // ומי שסומן "לא להציע שוב" או נמצא ברשימת הביטולים (מהיומן) - לא מקבל משימת "לדבר עם" בכלל
    const { data: recent } = await supabaseAdmin.from('ceo_tasks').select('title, note').eq('source', 'retention').gte('created_at', new Date(now - 45 * DAY).toISOString());
    const blocked = await blockedNames();
    const recentText = (recent || []).map((t: any) => `${t.title} ${t.note || ''}`).join('\n');
    // מנויי ₪1 בחודש הראשון מטופלים בכרטיס "החודש הראשון ב-₪1" בראש הלוח (lib/trialWatch.ts) - לא לכפול משימות
    const { data: tw } = await supabaseAdmin.from('trial_watch').select('user_id');
    const inTrialWatch = new Set((tw || []).map((r: any) => r.user_id));
    const ordered = reds.sort((a, b) => (a.m.dayN < 30 ? 0 : 1) - (b.m.dayN < 30 ? 0 : 1) || b.m.dayN - a.m.dayN);
    for (const r of ordered) {
      if (tasks >= 4) break;
      // שירן 6.12: מי שהפעילו התראות ומקבלים אותן - האתר שולח להם את התזכורות (רצף הקליטה לפי הצעדים והודעות השימור).
      // משימת "לדבר עם..." בווטסאפ רק למי שהאתר לא יכול להגיע אליו
      if (r.m.pushOk && r.m.receivedRecently) continue;
      if (inTrialWatch.has(r.m.id)) continue;
      if (nameBlocked(r.m.name, blocked)) continue;
      if (recentText.includes(r.m.name) || (r.m.phone && (recentText.includes(r.m.phone) || recentText.includes(prettyPhone(r.m.phone))))) continue;
      const text = personalWaText({ firstName: r.m.firstName, pushOk: r.m.pushOk, daysSinceSeen: r.m.lastSeen !== null ? daysSinceSeen(r.m) : null });
      const note = [r.reasons.join(' · '), r.m.phone ? `טלפון: ${prettyPhone(r.m.phone)}` : '', r.m.phone ? `לשלוח בווטסאפ (נוסח מוכן, את שולחת): ${waLink(r.m.phone, text)}` : ''].filter(Boolean).join('\n');
      const { error } = await supabaseAdmin.from('ceo_tasks').insert({ title: `לדבר עם ${r.m.name}`, note, dept: 'מנויים', due_date: new Date().toISOString().slice(0, 10), urgent: false, source: 'retention' });
      if (!error) tasks++;
    }
  }

  if (!opts.dryRun) {
    // מצב עדכני לכל מנוי (לכרטיס בלוח). מי שכבר לא פעיל - נמחק מהטבלה
    if (statusRows.length) await supabaseAdmin.from('retention_status').upsert(statusRows, { onConflict: 'user_id' });
    await supabaseAdmin.from('retention_status').delete().not('user_id', 'in', `(${members.map((m) => m.id).join(',') || '00000000-0000-0000-0000-000000000000'})`);
  }

  const counts = { green: statusRows.filter((r) => r.level === 'green').length, orange: statusRows.filter((r) => r.level === 'orange').length, red: reds.length };
  const answered = members.filter((m) => m.goals.length).length;
  const sentDetail = sent > 0 ? ` - ${sentNames.join(', ')}` : '';
  const summary = `${members.length} מנויים: ${counts.green} ירוק · ${counts.orange} כתום · ${counts.red} אדום. ${RETENTION_AUTO_SEND ? `נשלחו ${sent} הודעות אישיות${sentDetail}${quiet && toSend.length ? ' (שעות שקטות - נדחה)' : ''}` : `${toSend.length} היו מקבלים הודעה (השליחה עוד כבויה)`}, ${tasks} משימות חדשות. ${answered} ענו "מה חשוב לי". ${activation.line}`;
  if (!opts.dryRun) {
    await supabaseAdmin.from('agent_runs').insert({ agent_key: 'retention', status: 'ok', summary, needs_shiran: tasks > 0 });
  }
  return { ok: true, summary, counts, sent, sentNames, tasks, planned: toSend.map((s) => ({ name: s.m.name, kind: s.kind })), lossStreak: streak.active,
    activation: activation.plan.map((p) => ({ name: p.name, kind: p.kind, title: p.message.title, body: p.message.body, cta: p.message.ctaUrl })) };
}

export { GOAL_LABEL };

// רענון ידני מכפתור "לרענן נתונים" באדמין (שירן 6.12: "אפשרות לרענן ידנית בכל מקום של נתונים, לא במקום הבדיקה"):
// מחשב מחדש רק את מצב כל מנוי (ירוק/כתום/אדום והסיבות) - בלי לשלוח הודעות, בלי לפתוח משימות ובלי לדווח כריצה של הסוכן
export async function refreshRetentionStatus(): Promise<{ members: number; red: number; orange: number }> {
  const rows = await computeRetention();
  const at = new Date().toISOString();
  if (rows.length) await supabaseAdmin.from('retention_status').upsert(rows.map((r) => ({ user_id: r.id, level: r.level, reasons: r.reasons, computed_at: at })), { onConflict: 'user_id' });
  await supabaseAdmin.from('retention_status').delete().not('user_id', 'in', `(${rows.map((r) => r.id).join(',') || '00000000-0000-0000-0000-000000000000'})`);
  return { members: rows.length, red: rows.filter((r) => r.level === 'red').length, orange: rows.filter((r) => r.level === 'orange').length };
}
