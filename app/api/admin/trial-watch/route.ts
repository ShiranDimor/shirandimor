import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { listTrialWatch, storeTrialWatch, markTrialContact, saveTrialNote, hideTrialMember, markTrialOk } from '@/lib/trialWatch';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// "החודש הראשון ב-₪1" (ר' lib/trialWatch.ts). השרת לא שולח כלום בווטסאפ.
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
    const members = await listTrialWatch();
    await storeTrialWatch(members).catch(() => {});
    return NextResponse.json({ members });
  } catch (e) {
    console.error('trial-watch', e);
    return NextResponse.json({ error: 'לא הצלחנו לטעון את מנויי ה-₪1 - כדאי לנסות שוב' }, { status: 502 });
  }
}

export async function POST(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const id = String(b.id || '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: 'בקשה לא תקינה' }, { status: 400 });
  try {
    if (b.action === 'note') {
      await saveTrialNote(id, typeof b.note === 'string' ? b.note.slice(0, 1000) : null, typeof b.snoozeDays === 'number' ? Math.max(0, Math.min(60, b.snoozeDays)) : null);
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'ok' || b.action === 'unok') { await markTrialOk(id, b.action === 'ok'); return NextResponse.json({ ok: true }); }
    if (b.action === 'hide') { await hideTrialMember(id); return NextResponse.json({ ok: true }); }
    await markTrialContact(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('trial-watch mark', e);
    return NextResponse.json({ error: 'העדכון לא הצליח - כדאי לנסות שוב' }, { status: 502 });
  }
}
