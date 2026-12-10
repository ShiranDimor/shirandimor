import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

// כניסות לאתר (10.12.2026) - Vercel Web Analytics לא מופעל בפרויקט, אז עד עכשיו לא היה לנו בכלל
// מספר מבקרים: רק אירועי משפך בודדים. כאן כל צפייה בעמוד נרשמת עם מזהה אנונימי (vid אקראי מהדפדפן,
// בלי שם/טלפון/IP), מקור הכניסה והאם זה מנוי מחובר - כדי שבלוח יופיע כמה באמת נכנסים ומאיפה.
// אדמין (role=admin) לא נספר
const BOT_UA = /facebookexternalhit|facebookcatalog|facebot|meta-external|\bbot\b|bot\/|crawler|spider|preview|headless|lighthouse|python-requests|curl\/|wget/i;
const cut = (v: unknown, n: number) => (typeof v === 'string' && v ? v.slice(0, n) : null);

export async function POST(request: Request) {
  const ua = request.headers.get('user-agent') || '';
  if (!ua || BOT_UA.test(ua)) return NextResponse.json({ ok: true, skipped: 'bot' });
  let body: Record<string, unknown> = {};
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const vid = cut(body.vid, 40), path = cut(body.path, 200);
  if (!vid || !path || !/^[a-z0-9-]{8,40}$/i.test(vid) || path.startsWith('/admin')) return NextResponse.json({ ok: true, skipped: 'invalid' });

  let isMember = false;
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (token) {
    const { data: { user } } = await supabaseAdmin.auth.getUser(token).catch(() => ({ data: { user: null } }));
    if (user) {
      const { data: profile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).maybeSingle();
      if (profile?.role === 'admin') return NextResponse.json({ ok: true, skipped: 'admin' });
      isMember = true;
    }
  }

  const device = /iphone|ipad/i.test(ua) ? 'iphone' : /android/i.test(ua) ? 'android' : 'desktop';
  try {
    await supabaseAdmin.from('page_views').insert({
      vid, path, source: cut(body.source, 80), came_from: cut(body.from, 60), ref_host: cut(body.ref, 80), device, is_member: isMember,
    });
  } catch {}
  return NextResponse.json({ ok: true });
}
