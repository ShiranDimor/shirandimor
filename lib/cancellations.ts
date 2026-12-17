// רשימת הביטולים בבורד (שירן 17.12: "במקום שארשום את הביטולים כאירוע ביומן - אכניס לבורד").
// מקור אמת: admin_kv 'cancellations'. 'cancel-queue' (name+date) נגזר ממנה בשביל סוכן השימור ועמוד מנויי ה-₪1.
// מסלול: ביקש לבטל (pending) → יום לפני החיוב קופצת משימת שיחת שימור → "נשמר" או "ביטל סופית".
// ביטל סופית: הגישה נשארת עד סוף התקופה ששולמה; ביום הזה הנוהל רץ לבד (מאנדיי + האתר, ר' CLAUDE.md).
// הוראת הקבע ב-Grow - שירן עוצרת בעצמה (כסף); נפתחת לה משימה אחת.
import { supabaseAdmin } from '@/lib/instantLogin';

export type CancelStatus = 'pending' | 'kept' | 'cancelled' | 'done';
export type Cancellation = {
  id: string; userId: string | null; name: string; phone: string; date: string; // תאריך החיוב הבא / סוף הגישה
  reason: string; status: CancelStatus; createdAt: string; closedAt?: string; mondayDone?: boolean; note?: string;
};

const BOARD = '1815901970';
const CANCEL_GROUP = 'group_mknpf333';
const TRADERS_GROUP = 'new_group95562';
const todayIL = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

export async function listCancellations(): Promise<Cancellation[]> {
  const { data } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'cancellations').maybeSingle();
  try { const a = JSON.parse(String(data?.value || '[]')); return Array.isArray(a) ? a : []; } catch { return []; }
}

export async function saveCancellations(list: Cancellation[]) {
  const now = new Date().toISOString();
  await supabaseAdmin.from('admin_kv').upsert({ key: 'cancellations', value: JSON.stringify(list), updated_at: now });
  // תאימות: מי שביקש לבטל ועוד לא הוכרע - לסוכן השימור (משימה יום לפני) ולעמוד מנויי ה-₪1
  const queue = list.filter((c) => c.status === 'pending').map((c) => ({ name: c.name, date: c.date }));
  await supabaseAdmin.from('admin_kv').upsert({ key: 'cancel-queue', value: JSON.stringify(queue), updated_at: now });
}

async function monday(query: string, variables: Record<string, unknown> = {}) {
  const token = process.env.MONDAY_API_TOKEN;
  if (!token) throw new Error('no_monday');
  const res = await fetch('https://api.monday.com/v2', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: token }, body: JSON.stringify({ query, variables }) });
  const j = await res.json();
  if (!res.ok || j.errors) throw new Error(JSON.stringify(j.errors || j).slice(0, 300));
  return j.data;
}

// הכרטיס בקבוצת הסוחרים לפי 9 הספרות האחרונות של הטלפון
async function findTraderItem(phone: string): Promise<string | null> {
  const p9 = phone.replace(/\D/g, '').slice(-9);
  if (p9.length < 9) return null;
  const d = await monday(`query { boards (ids: [${BOARD}]) { groups (ids: ["${TRADERS_GROUP}"]) { items_page (limit: 500) { items { id column_values (ids: ["contact_phone"]) { text } } } } } }`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items: any[] = d?.boards?.[0]?.groups?.[0]?.items_page?.items || [];
  const hit = items.find((it) => (it.column_values?.[0]?.text || '').replace(/\D/g, '').endsWith(p9));
  return hit?.id || null;
}

// הנוהל של סוף הגישה: מאנדיי (קבוצה, סטטוס, תאריך ביטול, עדכון) + האתר (ליד, מבוטל, רצף החזרה)
export async function runCancelRoutine(c: Cancellation): Promise<{ ok: boolean; monday: boolean }> {
  let mondayOk = false;
  try {
    const id = await findTraderItem(c.phone);
    if (id) {
      await monday(`mutation ($i: ID!, $v: JSON!, $b: String!) {
        move_item_to_group (item_id: $i, group_id: "${CANCEL_GROUP}") { id }
        change_multiple_column_values (board_id: ${BOARD}, item_id: $i, column_values: $v) { id }
        create_update (item_id: $i, body: $b) { id }
      }`, {
        i: id,
        v: JSON.stringify({ status: { label: 'היה מנוי בעבר' }, timerange_mknswqs0: { from: c.date, to: c.date } }),
        b: `ביטול מהבורד · תאריך: ${c.date}${c.reason ? ` · סיבה: ${c.reason}` : ''}`,
      });
      mondayOk = true;
    }
  } catch (e) { console.error('cancel routine monday', e); }
  if (c.userId) {
    await supabaseAdmin.from('profiles').update({ role: 'lead', subscription_status: 'cancelled', subscription_cancelled_at: new Date().toISOString() }).eq('id', c.userId);
    const { startSequence } = await import('@/lib/sequenceEngine');
    await startSequence('winback-ex-member', { userId: c.userId }).catch(() => {});
  }
  return { ok: true, monday: mondayOk };
}

// רץ כל שעה: מי שביטל סופית והגיע סוף הגישה שלו - הנוהל רץ לבד
export async function runDueCancellations() {
  const list = await listCancellations();
  const today = todayIL();
  let ran = 0;
  for (const c of list) {
    if (c.status !== 'cancelled' || c.date > today) continue;
    const r = await runCancelRoutine(c);
    c.status = 'done'; c.closedAt = new Date().toISOString(); c.mondayDone = r.monday;
    if (!r.monday) {
      await supabaseAdmin.from('ceo_tasks').insert({ title: `להעביר במאנדיי את ${c.name} ל"נרשם וביטל"`, note: 'הכרטיס לא נמצא אוטומטית לפי הטלפון. סטטוס "היה מנוי בעבר" ותאריך ביטול.', dept: 'מנויים', due_date: today, urgent: false, source: 'cancellations' });
    }
    ran++;
  }
  if (ran) await saveCancellations(list);
  return ran;
}
