import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { listCancellations, saveCancellations, type Cancellation } from '@/lib/cancellations';

export const dynamic = 'force-dynamic';

async function isAdmin(request: Request): Promise<boolean> {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return false;
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return false;
  const { data } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return data?.role === 'admin';
}

const DAY = 864e5;
// החיוב הבא = יום ההצטרפות החודשי הקרוב (מנוי ₪1 - 30 יום אחרי ההצטרפות)
function nextCharge(started: string | null, price: number): string {
  const todayIL = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  if (!started) return todayIL;
  const s = new Date(started);
  if (price <= 1) { const d = new Date(s.getTime() + 30 * DAY); const iso = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); if (iso >= todayIL) return iso; }
  const t = new Date(`${todayIL}T12:00:00`);
  const d = new Date(t.getFullYear(), t.getMonth(), Math.min(s.getDate(), 28), 12);
  if (d.toLocaleDateString('en-CA') < todayIL) d.setMonth(d.getMonth() + 1);
  return d.toLocaleDateString('en-CA');
}

export async function GET(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  const [items, { data: profs }] = await Promise.all([
    listCancellations(),
    supabaseAdmin.from('profiles').select('id, full_name, phone, monthly_price, subscription_started_at, excluded_from_subscriber_list, role').eq('subscription_status', 'active'),
  ]);
  const members = (profs || []).filter((p) => p.role !== 'admin' && !p.excluded_from_subscriber_list).map((p) => ({
    id: p.id as string, name: String(p.full_name || ''), phone: String(p.phone || ''), price: Number(p.monthly_price) || 400,
    next: nextCharge(p.subscription_started_at, Number(p.monthly_price) || 400),
  })).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  return NextResponse.json({ items, members });
}

export async function POST(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const list = await listCancellations();
  const now = new Date().toISOString();
  if (b.action === 'add') {
    const name = String(b.name || '').trim().slice(0, 80);
    const date = String(b.date || '');
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'צריך שם ותאריך' }, { status: 400 });
    const c: Cancellation = { id: crypto.randomUUID(), userId: b.userId || null, name, phone: String(b.phone || ''), date, reason: String(b.reason || '').slice(0, 300), status: 'pending', createdAt: now };
    list.push(c);
    await saveCancellations(list);
    return NextResponse.json({ ok: true, item: c });
  }
  const c = list.find((x) => x.id === b.id);
  if (!c) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  if (b.action === 'kept') { c.status = 'kept'; c.closedAt = now; }
  else if (b.action === 'cancel') {
    c.status = 'cancelled'; c.closedAt = now;
    // הוראת הקבע - רק היא (כסף). משימה אחת בבורד
    await supabaseAdmin.from('ceo_tasks').insert({ title: `לעצור ב-Grow את הוראת הקבע של ${c.name}`, note: `ביטל סופית. הגישה נשארת עד ${c.date.split('-').reverse().join('.')} - ואז מאנדיי והאתר מתעדכנים לבד.`, dept: 'מנויים', due_date: now.slice(0, 10), urgent: true, source: 'cancellations' });
  }
  else if (b.action === 'reopen') { c.status = 'pending'; delete c.closedAt; }
  else if (b.action === 'remove') list.splice(list.indexOf(c), 1);
  else if (b.action === 'edit') { if (/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) c.date = b.date; if (typeof b.reason === 'string') c.reason = b.reason.slice(0, 300); }
  await saveCancellations(list);
  return NextResponse.json({ ok: true });
}
