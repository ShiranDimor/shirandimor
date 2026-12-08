import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { listNewMembers, markMember } from '@/lib/newMembers';

export const dynamic = 'force-dynamic';

// מנויים חדשים (ר' lib/newMembers.ts). השרת לא שולח כלום בווטסאפ.
async function isAdmin(request: Request): Promise<boolean> {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return false;
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return false;
  const { data } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return data?.role === 'admin';
}

export async function GET(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  try {
    return NextResponse.json({ members: await listNewMembers() });
  } catch (e) {
    console.error('new-members list failed', e);
    return NextResponse.json({ error: 'לא הצלחנו לטעון את המנויים החדשים' }, { status: 502 });
  }
}

export async function POST(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const id = String(b.id || '');
  const action = b.action as 'welcome' | 'group' | 'invited' | 'nudge';
  if (!/^[0-9a-f-]{36}$/.test(id) || !['welcome', 'group', 'invited', 'nudge'].includes(action)) return NextResponse.json({ error: 'בקשה לא תקינה' }, { status: 400 });
  try {
    await markMember(id, action);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('new-members mark failed', e);
    return NextResponse.json({ error: 'העדכון לא הצליח - כדאי לנסות שוב' }, { status: 502 });
  }
}
