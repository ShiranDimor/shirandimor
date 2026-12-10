// "מנויים חדשים" בלוח (שירן 8.12): כל מי שהצטרף ב-7 הימים האחרונים מופיע עם צ'קליסט אישי -
// לצרף לקבוצת הווטסאפ של המנויים + הודעת ברוכים הבאים מוכנה (כניסה לאתר + הפעלת התראות).
// יומיים אחרי ההודעה: מי שעוד לא נכנס לאתר או לא הפעיל התראות חוזר לרשימה עם הודעה קצרה ("נתקעת במשהו?").
// מי שנכנס והפעיל התראות - האתר ממשיך איתו לבד (רצף הקליטה + סוכן השימור), ואין סיבה להטריד אותה.
// שירן שולחת בעצמה מ-wa.me; שום דבר לא מחובר לווטסאפ. "✓ נשלח" ממלא "שלחתי ווטסאפ" במאנדיי.
import { supabaseAdmin } from '@/lib/instantLogin';

const TRADERS_GROUP = 'new_group95562';
const SENT_COL = 'date_mm0c2z84';
const DAY = 24 * 3600 * 1000;

export type NewMember = {
  id: string;
  name: string;
  firstName: string;
  phone: string; // 9725XXXXXXXX
  startedAt: string;
  trial: boolean; // ₪1
  loggedIn: boolean;
  onPush: boolean;
  stage: 'welcome' | 'nudge';
  groupAdded: boolean;
  groupInvitedAt: string | null; // חסם צירוף ישיר - נשלח לו קישור הזמנה, מחכים שיצטרף
  welcomeSentAt: string | null;
};

const d9 = (raw: string | null | undefined) => (raw || '').replace(/\D/g, '').slice(-9);

async function monday<T>(query: string, variables: Record<string, unknown>): Promise<T | null> {
  const token = process.env.MONDAY_API_TOKEN;
  if (!token) return null;
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token, 'API-Version': '2024-10' },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  if (!json || json.errors) throw new Error('monday: ' + JSON.stringify(json?.errors || 'no response').slice(0, 300));
  return json.data as T;
}

export async function listNewMembers(): Promise<NewMember[]> {
  const since = new Date(Date.now() - 7 * DAY).toISOString();
  const { data: profs0 } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name, phone, role, subscription_status, subscription_started_at, monthly_price, trial_price_used, excluded_from_subscriber_list')
    .eq('subscription_status', 'active')
    .gte('subscription_started_at', since);
  const profs = [...(profs0 || [])];
  // מי שהוזמן לקבוצה בקישור ועוד לא הצטרף נשאר עד 14 יום (גם אחרי חלון 7 הימים)
  const { data: pendingInv } = await supabaseAdmin.from('member_welcome').select('profile_id').not('group_invited_at', 'is', null).is('group_added_at', null);
  const pendingIds = (pendingInv || []).map((r) => r.profile_id as string).filter((id) => !profs.some((p) => p.id === id));
  if (pendingIds.length) {
    const { data: more } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, phone, role, subscription_status, subscription_started_at, monthly_price, trial_price_used, excluded_from_subscriber_list')
      .in('id', pendingIds).eq('subscription_status', 'active').gte('subscription_started_at', new Date(Date.now() - 14 * DAY).toISOString());
    profs.push(...(more || []));
  }
  // תלמידי ליווי אישי (mentoring_students) לא "מצטרפים חדשים" לקבוצה - הקליטה שלהם נעשית בליווי
  // (שירן 10.12: "למה נטע רון נחשב כמצטרף חדש?")
  const { data: mentees } = await supabaseAdmin.from('mentoring_students').select('user_id');
  const menteeIds = new Set((mentees || []).map((m) => m.user_id));
  const members = profs.filter((p) => p.role !== 'admin' && !p.excluded_from_subscriber_list && !menteeIds.has(p.id) && !/ניסיון|בדיקה|test/i.test(p.full_name || ''));
  if (!members.length) return [];
  const ids = members.map((m) => m.id);
  const [{ data: wel }, { data: pushes }] = await Promise.all([
    supabaseAdmin.from('member_welcome').select('profile_id, welcome_sent_at, group_added_at, group_invited_at, nudge_sent_at').in('profile_id', ids),
    supabaseAdmin.from('push_subscriptions').select('user_id, phone').is('invalid_at', null),
  ]);
  const welMap = new Map((wel || []).map((w) => [w.profile_id as string, w]));
  const pushUsers = new Set((pushes || []).map((p) => p.user_id).filter(Boolean));
  const pushPhones = new Set((pushes || []).map((p) => d9(p.phone)).filter(Boolean));
  const out: NewMember[] = [];
  for (const m of members) {
    const p9 = d9(m.phone);
    if (!/^5\d{8}$/.test(p9)) continue;
    const { data: u } = await supabaseAdmin.auth.admin.getUserById(m.id);
    const loggedIn = Boolean(u?.user?.last_sign_in_at);
    const onPush = pushUsers.has(m.id) || pushPhones.has(p9);
    const w = welMap.get(m.id);
    let stage: NewMember['stage'] | null = null;
    if (!w?.welcome_sent_at) stage = 'welcome';
    else if (!w.nudge_sent_at && (!loggedIn || !onPush) && Date.now() - new Date(w.welcome_sent_at).getTime() >= 2 * DAY) stage = 'nudge';
    // מי שקיבל ברוכים הבאים אבל עוד לא צורף לקבוצה - נשאר עד שהיא מסמנת
    if (!stage && w?.welcome_sent_at && !w.group_added_at) stage = 'welcome';
    if (!stage) continue;
    const name = (m.full_name || '').replace(/\(.*?\)/g, '').trim();
    out.push({
      id: m.id, name, firstName: name.split(/\s+/)[0] || '', phone: '972' + p9,
      startedAt: m.subscription_started_at as string, trial: Number(m.monthly_price) === 1 || !!m.trial_price_used,
      loggedIn, onPush, stage, groupAdded: Boolean(w?.group_added_at), groupInvitedAt: (w?.group_invited_at as string) || null, welcomeSentAt: (w?.welcome_sent_at as string) || null,
    });
  }
  out.sort((a, b) => (a.stage === b.stage ? b.startedAt.localeCompare(a.startedAt) : a.stage === 'welcome' ? -1 : 1));
  return out;
}

export async function markMember(profileId: string, action: 'welcome' | 'group' | 'invited' | 'nudge'): Promise<void> {
  const now = new Date().toISOString();
  const patch = action === 'welcome' ? { welcome_sent_at: now } : action === 'group' ? { group_added_at: now } : action === 'invited' ? { group_invited_at: now } : { nudge_sent_at: now };
  const { error } = await supabaseAdmin.from('member_welcome').upsert({ profile_id: profileId, ...patch, updated_at: now });
  if (error) throw error;
  if (action === 'group' || action === 'invited') return;
  // "שלחתי ווטסאפ" במאנדיי על הכרטיס שלו בקבוצת סוחרים (לפי טלפון)
  const boardId = process.env.MONDAY_BOARD_ID;
  const { data: prof } = await supabaseAdmin.from('profiles').select('phone').eq('id', profileId).single();
  const p9 = d9(prof?.phone);
  if (!boardId || !p9) return;
  const data = await monday<{ boards: { groups: { items_page: { items: { id: string; column_values: { id: string; text: string | null }[] }[] } }[] }[] }>(
    `query ($board: [ID!], $groups: [String!]) { boards (ids: $board) { groups (ids: $groups) { items_page (limit: 500) { items { id column_values (ids: ["contact_phone"]) { id text } } } } } }`,
    { board: [boardId], groups: [TRADERS_GROUP] },
  );
  const item = data?.boards?.[0]?.groups?.[0]?.items_page.items.find((it) => d9(it.column_values[0]?.text) === p9);
  if (!item) return;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  await monday(`mutation ($board: ID!, $item: ID!, $vals: JSON!) { change_multiple_column_values (board_id: $board, item_id: $item, column_values: $vals) { id } }`,
    { board: boardId, item: item.id, vals: JSON.stringify({ [SENT_COL]: { date: today } }) });
}
