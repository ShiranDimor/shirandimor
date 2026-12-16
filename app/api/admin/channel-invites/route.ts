import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { syncInvites, markBatch, markOne } from '@/lib/channelInvites';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return p?.role === 'admin' ? user : null;
}

export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  // השרת מחזיר עד 1000 שורות בכל פעם - מושכים בדפים
  const data: Record<string, unknown>[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data: page } = await supabaseAdmin.from('channel_invites').select('batch, pos, name, phone, monday_group, sent_at').order('pos').range(from, from + 999);
    if (!page?.length) break;
    data.push(...page);
    if (page.length < 1000) break;
  }
  return NextResponse.json({ rows: data || [] });
}

export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const b = await request.json().catch(() => ({}));
  try {
    if (b.action === 'sync') return NextResponse.json(await syncInvites());
    if (b.action === 'one' && Number(b.pos) > 0) return NextResponse.json(await markOne(Number(b.pos), !!b.undo));
    if (b.action === 'mark' && Number(b.batch) > 0) return NextResponse.json(await markBatch(Number(b.batch), !!b.undo));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'שגיאה' }, { status: 500 });
  }
  return NextResponse.json({ error: 'פעולה לא מוכרת' }, { status: 400 });
}
