import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// יומן ההחלטות של העסק (טבלת decisions). הבורד קורא דרך /api/admin/board.
// POST: {add:{title, detail?, area?}} | {update:{id, title?, detail?, area?, status?}}

const STATUSES = ['active', 'doing', 'dropped'];

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: profile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return profile?.role === 'admin' ? user : null;
}

export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  let error = null;
  if (body?.add?.title && String(body.add.title).trim()) {
    ({ error } = await supabaseAdmin.from('decisions').insert({
      title: String(body.add.title).trim().slice(0, 300),
      detail: body.add.detail ? String(body.add.detail).slice(0, 2000) : null,
      area: body.add.area || 'כללי',
      source: 'manual',
    }));
  } else if (body?.update && Number.isFinite(Number(body.update.id))) {
    const u = body.update;
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (u.title && String(u.title).trim()) row.title = String(u.title).trim().slice(0, 300);
    if ('detail' in u) row.detail = u.detail ? String(u.detail).slice(0, 2000) : null;
    if (u.area) row.area = String(u.area);
    if (STATUSES.includes(u.status)) row.status = u.status;
    ({ error } = await supabaseAdmin.from('decisions').update(row).eq('id', Number(u.id)));
  } else {
    return NextResponse.json({ error: 'בקשה לא תקינה' }, { status: 400 });
  }
  if (error) return NextResponse.json({ error: 'השמירה נכשלה' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
