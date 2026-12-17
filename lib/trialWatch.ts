// "החודש הראשון ב-₪1" (שירן 8.12): "כל מי שנרשם בשקל והוא לא יראה ערך מוסף... אני לא יודעת מה נשלח
// למי, ומי בסדר ומי לא". מקום אחד בראש הלוח לכל מנוי ₪1 מהיום שהצטרף ועד החיוב הראשון:
// מה המצב שלו (במילים), מה כבר נשלח אליו (ממנה ומהאתר), והצעד הבא - עם ווטסאפ מוכן כשצריך אותה.
// מחושב כל שעה (/api/cron/trial-watch) ונשמר ב-trial_watch, כדי שהפוש של הבוקר יספור את מי שמחכה לה.
// שום דבר לא נשלח בווטסאפ לבד - wa.me בלבד, היא שולחת בעצמה. "✓ נשלח" ממלא "שלחתי ווטסאפ" במאנדיי.
import { nameBlocked } from '@/lib/retentionAgent';
import { supabaseAdmin } from '@/lib/instantLogin';
import { STATIONS } from '@/lib/course/stations';

const DAY = 864e5;
const TRADERS_GROUP = 'new_group95562';
const SENT_COL = 'date_mm0c2z84';
const d9 = (raw: string | null | undefined) => (raw || '').replace(/\D/g, '').slice(-9);
const heDate = (t: number | string) => new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });

export type TrialEvent = { at: string; who: 'shiran' | 'site'; text: string };
export type TrialMember = {
  id: string; name: string; firstName: string; phone: string; // 9725XXXXXXXX
  dayN: number; chargeOn: string; daysLeft: number;
  level: 'green' | 'orange' | 'red';
  missing: string[]; // מה חסר, במילים
  good: string[]; // מה כן עשה
  isNew: boolean; // שבוע ראשון - הודעת הפתיחה בעמוד הלידים
  welcomePending: boolean;
  lastShiran: string | null; // מתי היא כתבה לו לאחרונה
  events: TrialEvent[]; // מה נשלח אליו / מה עשה - מהחדש לישן
  needsShiran: boolean;
  note: string | null; // הערה שלה (שירן 8.12: "איפה לשים לך הערות")
  snoozeUntil: string | null; // "לא לטפל עד" - עד התאריך הזה לא מקפיץ לה
  why: string; // למה זה מחכה לה (או "הכול בסדר")
  okMarked: boolean; // 17.12: היא סימנה "הכל תקין - אין מה לדבר איתו"
  pushOk: boolean; neverLoggedIn: boolean; notSeenDays: number | null;
  // לנוסח אישי מהכרטיס שלו (שירן 8.12): איפה הוא במסלול, מה חשוב לו, הלייב הבא
  pathPassed: number; pathTotal: number; nextStation: string | null; goals: string[]; nextLive: string | null;
};

async function monday<T>(query: string, variables: Record<string, unknown>): Promise<T | null> {
  const token = process.env.MONDAY_API_TOKEN;
  if (!token) return null;
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: token, 'API-Version': '2024-10' },
    body: JSON.stringify({ query, variables }), cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  if (!json || json.errors) throw new Error('monday: ' + JSON.stringify(json?.errors || 'no response').slice(0, 300));
  return json.data as T;
}

async function tradersCards(): Promise<{ id: string; p9: string; sent: string }[]> {
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!boardId) return [];
  const data = await monday<{ boards: { groups: { items_page: { items: { id: string; column_values: { id: string; text: string | null }[] }[] } }[] }[] }>(
    `query ($board: [ID!], $groups: [String!]) { boards (ids: $board) { groups (ids: $groups) { items_page (limit: 500) { items { id column_values (ids: ["contact_phone","${SENT_COL}"]) { id text } } } } } }`,
    { board: [boardId], groups: [TRADERS_GROUP] },
  ).catch(() => null);
  return (data?.boards?.[0]?.groups?.[0]?.items_page.items || []).map((it) => ({
    id: it.id, p9: d9(it.column_values.find((c) => c.id === 'contact_phone')?.text), sent: (it.column_values.find((c) => c.id === SENT_COL)?.text || '').trim(),
  }));
}

export async function listTrialWatch(): Promise<TrialMember[]> {
  const now = Date.now();
  const since = new Date(now - 31 * DAY).toISOString();
  const { data: profs } = await supabaseAdmin.from('profiles')
    .select('id, full_name, phone, role, subscription_started_at, last_seen_at, excluded_from_subscriber_list')
    .eq('subscription_status', 'active').eq('monthly_price', 1).gte('subscription_started_at', since);
  // 17.12: מי שסומן "ביטל - להוריד מהרשימה" (נמצא ממילא ברשימת הביטולים שלה) - לא מופיע כאן ולא נשלחות עליו משימות
  const { data: hidKv } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'trials-hidden').maybeSingle();
  const hidden = new Set<string>(parseIds(hidKv?.value));
  const { data: okKv } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'trials-ok').maybeSingle();
  const okSet = new Set<string>(parseIds(okKv?.value));
  const { data: cqKv } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'cancel-queue').maybeSingle();
  let cancelQ: { name: string; date: string }[] = [];
  try { const a = JSON.parse(String(cqKv?.value || '[]')); if (Array.isArray(a)) cancelQ = a; } catch { /* ריק */ }
  const members = (profs || []).filter((p) => p.role !== 'admin' && !p.excluded_from_subscriber_list && !hidden.has(p.id) && !/ניסיון|בדיקה|test/i.test(p.full_name || ''));
  if (!members.length) return [];
  const ids = members.map((m) => m.id);
  const since7 = new Date(now - 7 * DAY).toISOString();

  const [subsRes, actsRes, msgsRes, seqRes, welRes, contactsRes, tasksRes, liveRes, recAllRes, cards] = await Promise.all([
    supabaseAdmin.from('push_subscriptions').select('id, user_id, phone').is('invalid_at', null),
    supabaseAdmin.from('member_activity').select('user_id, kind, created_at').in('user_id', ids).order('created_at', { ascending: true }),
    supabaseAdmin.from('member_messages').select('user_id, title, created_at, seen_at, clicked_at').in('user_id', ids).eq('is_test', false),
    supabaseAdmin.from('sequence_progress').select('user_id, last_step_sent, last_sent_at').eq('sequence_key', 'welcome-subscriber').in('user_id', ids),
    supabaseAdmin.from('member_welcome').select('profile_id, welcome_sent_at, group_added_at, group_invited_at, nudge_sent_at').in('profile_id', ids),
    supabaseAdmin.from('trial_contacts').select('user_id, created_at').in('user_id', ids),
    supabaseAdmin.from('ceo_tasks').select('title, done_at').not('done_at', 'is', null).gte('done_at', since),
    supabaseAdmin.from('live_registrations').select('user_id, created_at').in('user_id', ids),
    supabaseAdmin.from('notification_receipts').select('push_subscription_id, received_at').gte('received_at', since7),
    tradersCards(),
  ]);
  const [{ data: prefsData }, { data: liveData }] = await Promise.all([
    supabaseAdmin.from('member_preferences').select('user_id, goals, answered_at').in('user_id', ids),
    supabaseAdmin.from('lives').select('scheduled_at').eq('published', true).gte('scheduled_at', new Date().toISOString()).order('scheduled_at').limit(1),
  ]);
  const nextLiveAt = liveData?.[0]?.scheduled_at as string | undefined;
  const nextLive = nextLiveAt ? new Date(nextLiveAt).toLocaleString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }) : null;
  const { data: pathData } = await supabaseAdmin.from('course_progress').select('user_id, station_key, passed_at, watched_at').in('user_id', ids);
  const { data: notesData } = await supabaseAdmin.from('trial_notes').select('user_id, note, snooze_until').in('user_id', ids);
  const noteBy = new Map((notesData || []).map((n) => [n.user_id as string, n as { note: string | null; snooze_until: string | null }]));
  const todayIL = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

  const subs = subsRes.data || [];
  const received = new Set((recAllRes.data || []).map((r) => r.push_subscription_id));
  const receiptsMeaningful = received.size > 0;
  const cardBy = new Map(cards.map((c) => [c.p9, c]));

  const out: TrialMember[] = [];
  for (const m of members) {
    const p9 = d9(m.phone);
    const started = new Date(m.subscription_started_at as string).getTime();
    const dayN = Math.floor((now - started) / DAY) + 1;
    const charge = started + 30 * DAY;
    const daysLeft = Math.ceil((charge - now) / DAY);
    if (daysLeft < 0) continue; // כבר עבר את החיוב - מנוי רגיל, סוכן השימור ממשיך איתו
    const name = (m.full_name || '').replace(/\(.*?\)/g, '').trim();
    const mySubs = subs.filter((s) => s.user_id === m.id || (p9 && d9(s.phone) === p9));
    const pushOk = mySubs.length > 0;
    const pushDelivering = !receiptsMeaningful || mySubs.some((s) => received.has(s.id));
    const { data: u } = await supabaseAdmin.auth.admin.getUserById(m.id);
    const signIn = u?.user?.last_sign_in_at ? new Date(u.user.last_sign_in_at).getTime() : null;
    const seen = m.last_seen_at ? new Date(m.last_seen_at).getTime() : signIn;
    const neverLoggedIn = !signIn && !m.last_seen_at;
    const notSeenDays = seen ? Math.floor((now - seen) / DAY) : null;
    const acts = (actsRes.data || []).filter((a) => a.user_id === m.id);
    const firstAct = (k: string) => acts.find((a) => a.kind === k)?.created_at as string | undefined;
    const lesson = firstAct('lesson_view'), portfolio = firstAct('portfolio_view'), live = firstAct('live_join');
    const liveReg = (liveRes.data || []).find((r) => r.user_id === m.id)?.created_at as string | undefined;

    const missing: string[] = []; const good: string[] = [];
    if (neverLoggedIn) missing.push('עוד לא נכנס לאתר');
    else if (notSeenDays !== null && notSeenDays >= 7) missing.push(`לא נכנס לאתר ${notSeenDays} ימים`);
    else good.push('נכנס לאתר');
    if (!pushOk) missing.push('לא הפעיל התראות');
    else if (!pushDelivering) missing.push('ההתראות לא מגיעות לטלפון');
    else good.push('מקבל התראות');
    if (portfolio) good.push('פתח את תיק העסקאות'); else if (!neverLoggedIn) missing.push('לא פתח את תיק העסקאות');
    if (lesson) good.push('צפה בשיעור'); else if (!neverLoggedIn) missing.push('לא צפה בשיעור');
    // מסלול הסוחר שלי - מידע בלבד (לא סיבה להקפיץ): שירן 8.12 "אולי אם הוא לא עבר את המסלול"
    const path = (pathData || []).filter((x) => x.user_id === m.id);
    const passed = path.filter((x) => x.passed_at).length;
    if (passed > 0) good.push(`עבר ${passed} ${passed === 1 ? 'תחנה' : 'תחנות'} במסלול הסוחר`);
    else if (!neverLoggedIn) missing.push('לא התחיל את מסלול הסוחר שלי');
    if (live || liveReg) good.push(live ? 'הגיע ללייב' : 'נרשם ללייב');

    const red = neverLoggedIn || !pushOk || (notSeenDays !== null && notSeenDays >= 7);
    const level: TrialMember['level'] = red ? 'red' : missing.length ? 'orange' : 'green';

    // מה כבר נשלח / קרה - כדי שתדע מה נשלח למי
    const events: TrialEvent[] = [];
    const w = (welRes.data || []).find((x) => x.profile_id === m.id);
    if (w?.welcome_sent_at) events.push({ at: w.welcome_sent_at, who: 'shiran', text: 'שלחת הודעת פתיחה' });
    if (w?.nudge_sent_at) events.push({ at: w.nudge_sent_at, who: 'shiran', text: 'שלחת תזכורת "נתקעת במשהו?"' });
    if (w?.group_added_at) events.push({ at: w.group_added_at, who: 'shiran', text: 'צירפת לקבוצת המנויים' });
    else if (w?.group_invited_at) events.push({ at: w.group_invited_at, who: 'shiran', text: 'שלחת הזמנה לקבוצה (עוד לא סומן שהצטרף)' });
    for (const c of (contactsRes.data || []).filter((x) => x.user_id === m.id)) events.push({ at: c.created_at, who: 'shiran', text: 'שלחת ווטסאפ אישי' });
    const card = p9 ? cardBy.get(p9) : undefined;
    if (card?.sent) {
      const at = new Date(`${card.sent}T12:00:00+02:00`).toISOString();
      if (!events.some((e) => e.who === 'shiran' && heDate(e.at) === heDate(at))) events.push({ at, who: 'shiran', text: 'שלחת ווטסאפ (מסומן במאנדיי)' });
    }
    for (const t of (tasksRes.data || []).filter((x) => name && String(x.title).includes(name))) events.push({ at: t.done_at as string, who: 'shiran', text: `סימנת בוצע: "${t.title}"` });
    for (const msg of (msgsRes.data || []).filter((x) => x.user_id === m.id)) {
      events.push({ at: msg.created_at, who: 'site', text: `האתר שלח הודעה אישית: "${msg.title}"${msg.clicked_at ? ' · לחץ' : msg.seen_at ? ' · ראה' : ' · עוד לא ראה'}` });
    }
    const seq = (seqRes.data || []).find((x) => x.user_id === m.id);
    if (seq?.last_sent_at) events.push({ at: seq.last_sent_at, who: 'site', text: `רצף הקליטה באתר: ${seq.last_step_sent} הודעות עד עכשיו` });
    if (lesson) events.push({ at: lesson, who: 'site', text: 'צפה בשיעור ראשון' });
    if (portfolio) events.push({ at: portfolio, who: 'site', text: 'פתח את תיק העסקאות' });
    events.sort((a, b) => b.at.localeCompare(a.at));

    const shiranTimes = events.filter((e) => e.who === 'shiran').map((e) => new Date(e.at).getTime());
    const lastShiranT = shiranTimes.length ? Math.max(...shiranTimes) : null;
    const sinceShiran = lastShiranT ? (now - lastShiranT) / DAY : 999;

    const isNew = dayN <= 7;
    const welcomePending = isNew && !w?.welcome_sent_at;
    let needsShiran = false; let why = 'הכול בסדר - האתר ממשיך איתו לבד';
    if (isNew && !w?.welcome_sent_at) { needsShiran = true; why = 'מנוי חדש - לשלוח הודעת פתיחה'; }
    else if (level === 'red' && sinceShiran >= 7) { needsShiran = true; why = `${missing[0]} - כדאי לכתוב לו אישית`; }
    else if (level === 'red' && daysLeft <= 2 && sinceShiran >= 3) { needsShiran = true; why = `החיוב בעוד ${daysLeft} ${daysLeft === 1 ? 'יום' : 'ימים'} - ${missing[0]}`; }
    // שירן 8.12 (דניאל יפרח - נמצא איתה בשיחה בווטסאפ, רק לא צפה בשיעור): כתום לא מקפיץ - רק מידע.
    // מקפיצים רק כשיש סיכון אמיתי: לא נכנס, בלי התראות, או נעלם שבוע.
    else if (level !== 'green') why = lastShiranT ? `כתבת לו ב-${heDate(lastShiranT)} - האתר ממשיך לבד בינתיים` : 'האתר שולח לו תזכורות לבד - שווה לעקוב';

    // ההערה שלה גוברת: "לא לטפל עד" - לא מקפיץ עד התאריך (חוץ מיום החיוב עצמו כשעוד חסר משהו)
    const n = noteBy.get(m.id);
    const snoozed = !!(n?.snooze_until && n.snooze_until >= todayIL);
    if (snoozed && needsShiran && !(daysLeft <= 1 && level === 'red')) { needsShiran = false; why = `ביקשת לא לטפל עד ${heDate(n!.snooze_until!)}`; }

    // 17.12 (שירן): "הכל תקין - אין מה לדבר איתו" - לא מקפיץ לה, אלא אם ביקש לבטל (אז משימת השימור ממילא קופצת)
    const okMarked = okSet.has(m.id);
    if (okMarked) { needsShiran = false; why = 'סימנת: הכל תקין - אין צורך לדבר איתו'; }
    // ברשימת "ביטולים" ביומן - לא מקפיץ עד יום לפני החיוב (אז קופצת משימת שיחת השימור)
    if (daysLeft > 1 && cancelQ.some((c) => nameBlocked(name, [c.name]))) { needsShiran = false; why = 'ברשימת הביטולים - שיחת שימור יום לפני החיוב'; }

    out.push({
      okMarked,
      id: m.id, name, firstName: name.split(/\s+/)[0] || '', phone: p9 ? '972' + p9 : '',
      dayN, chargeOn: new Date(charge).toISOString().slice(0, 10), daysLeft, level, missing, good, isNew, welcomePending,
      lastShiran: lastShiranT ? new Date(lastShiranT).toISOString() : null, events: events.slice(0, 8), needsShiran, why, note: n?.note || null, snoozeUntil: snoozed ? n!.snooze_until : null,
      pushOk, neverLoggedIn, notSeenDays,
      pathPassed: passed, pathTotal: STATIONS.length,
      nextStation: STATIONS.find((st) => !path.some((x) => x.station_key === st.key && x.passed_at))?.title || null,
      goals: ((prefsData || []).find((x) => x.user_id === m.id && x.answered_at)?.goals as string[]) || [],
      nextLive,
    });
  }
  const rank = (x: TrialMember) => (x.needsShiran ? 0 : x.level === 'red' ? 1 : x.level === 'orange' ? 2 : 3);
  out.sort((a, b) => rank(a) - rank(b) || a.daysLeft - b.daysLeft);
  return out;
}

// נשמר לטבלה - הפוש של הבוקר סופר מכאן כמה מחכים לה
export async function storeTrialWatch(rows: TrialMember[]) {
  const at = new Date().toISOString();
  if (rows.length) await supabaseAdmin.from('trial_watch').upsert(rows.map((r) => ({ user_id: r.id, needs_shiran: r.needsShiran, level: r.level, summary: r.why, computed_at: at })), { onConflict: 'user_id' });
  await supabaseAdmin.from('trial_watch').delete().not('user_id', 'in', `(${rows.map((r) => r.id).join(',') || '00000000-0000-0000-0000-000000000000'})`);
}

export async function markTrialContact(userId: string) {
  const { error } = await supabaseAdmin.from('trial_contacts').insert({ user_id: userId, kind: 'wa' });
  if (error) throw error;
  await supabaseAdmin.from('trial_watch').update({ needs_shiran: false, summary: 'כתבת לו היום' }).eq('user_id', userId);
  const boardId = process.env.MONDAY_BOARD_ID;
  const { data: prof } = await supabaseAdmin.from('profiles').select('phone').eq('id', userId).single();
  const p9 = d9(prof?.phone);
  if (!boardId || !p9) return;
  const card = (await tradersCards()).find((c) => c.p9 === p9);
  if (!card) return;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  await monday(`mutation ($board: ID!, $item: ID!, $vals: JSON!) { change_multiple_column_values (board_id: $board, item_id: $item, column_values: $vals) { id } }`,
    { board: boardId, item: card.id, vals: JSON.stringify({ [SENT_COL]: { date: today } }) });
}

export async function saveTrialNote(userId: string, note: string | null, snoozeDays: number | null) {
  const patch: Record<string, unknown> = { user_id: userId, updated_at: new Date().toISOString() };
  if (note !== null) patch.note = note.trim() || null;
  if (snoozeDays !== null) {
    if (snoozeDays <= 0) patch.snooze_until = null;
    else { const d = new Date(Date.now() + snoozeDays * DAY); patch.snooze_until = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); }
  }
  const { error } = await supabaseAdmin.from('trial_notes').upsert(patch, { onConflict: 'user_id' });
  if (error) throw error;
  if (snoozeDays && snoozeDays > 0) await supabaseAdmin.from('trial_watch').update({ needs_shiran: false }).eq('user_id', userId);
}

export async function hideTrialMember(id: string) {
  const { data } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'trials-hidden').maybeSingle();
  const cur: string[] = parseIds(data?.value);
  if (!cur.includes(id)) cur.push(id);
  await supabaseAdmin.from('admin_kv').upsert({ key: 'trials-hidden', value: JSON.stringify(cur), updated_at: new Date().toISOString() });
}

function parseIds(v: unknown): string[] {
  try { const a = JSON.parse(String(v || '[]')); return Array.isArray(a) ? a.map(String) : []; } catch { return []; }
}

export async function markTrialOk(id: string, ok: boolean) {
  const { data } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'trials-ok').maybeSingle();
  const cur = parseIds(data?.value).filter((x) => x !== id);
  if (ok) cur.push(id);
  await supabaseAdmin.from('admin_kv').upsert({ key: 'trials-ok', value: JSON.stringify(cur), updated_at: new Date().toISOString() });
  if (ok) await supabaseAdmin.from('trial_watch').update({ needs_shiran: false }).eq('user_id', id);
}
