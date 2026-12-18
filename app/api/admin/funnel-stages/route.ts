import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { syncFunnelStages } from '@/lib/mondayFunnelStage';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// הרצה מיידית של "שלב במשפך" במאנדיי (בנוסף לריצה היומית בסנכרון) - למנהלת בלבד
export async function POST(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } };
  const { data: prof } = user ? await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single() : { data: null };
  if (prof?.role !== 'admin') return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  try {
    const r = await syncFunnelStages();
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e).slice(0, 300) }, { status: 502 });
  }
}
