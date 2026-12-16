import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { listWarm, markWarm } from '@/lib/warmOutreach';

export const dynamic = 'force-dynamic';

// פנייה אישית (ר' lib/warmOutreach.ts). השרת לא שולח כלום בווטסאפ - שירן שולחת מקישור wa.me.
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
    return NextResponse.json(await listWarm());
  } catch (e) {
    console.error('warm-outreach list failed', e);
    // 16.12: מכסת ה-API היומית של מאנדיי - להגיד את זה במפורש, לא "לנסות שוב בעוד רגע"
    const limit = /DAILY_LIMIT|daily limit/i.test(String(e instanceof Error ? e.message : e));
    return NextResponse.json({ error: limit ? 'מאנדיי הגיע למכסת השימוש היומית ולא מאפשר לקרוא את הרשימה עד הלילה (בסביבות 02:00). לידים חדשים לא הולכים לאיבוד - הם נשמרים באתר ועולים לבד כשהמכסה מתחדשת' : 'לא הצלחנו לקרוא את הרשימה ממאנדיי - כדאי לנסות שוב בעוד רגע' }, { status: 502 });
  }
}

export async function POST(request: Request) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const itemId = String(b.itemId || '');
  const action = b.action as 'sent' | 'replied' | 'remove';
  if (!/^\d+$/.test(itemId) || !['sent', 'replied', 'remove'].includes(action)) return NextResponse.json({ error: 'בקשה לא תקינה' }, { status: 400 });
  try {
    await markWarm(itemId, action, String(b.segment || ''), String(b.name || '').slice(0, 120), String(b.kind || 'first'));
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('warm-outreach mark failed', e);
    return NextResponse.json({ error: 'העדכון לא הצליח - כדאי לנסות שוב' }, { status: 502 });
  }
}
