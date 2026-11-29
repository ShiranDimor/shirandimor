import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// דיווח "רכישה" (Purchase) לפיקסל של מטא - פעם אחת לכל מנוי/ה חדש/ה. התשלום קורה ב-Grow (מחוץ
// לאתר), אז מטא לא ידעה מי באמת שילם ולא יכלה ללמוד איזו מודעה מביאה משלמים (נמצא 29.11 בבדיקת
// הקמפיינים). כשמנוי/ה חדש/ה (התחיל/ה מנוי ב-3 הימים האחרונים) נכנס/ת לאתר בפעם הראשונה אחרי
// התשלום, השרת מאשר פעם אחת והדפדפן שולח Purchase לפיקסל. מנויים ותיקים לא נספרים.
export async function POST(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return NextResponse.json({ fire: false });
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return NextResponse.json({ fire: false });

  const { data: p } = await supabaseAdmin
    .from('profiles')
    .select('role, trial_price_used, subscription_status, subscription_started_at, meta_purchase_sent_at')
    .eq('id', user.id)
    .maybeSingle();
  if (!p || p.role === 'admin' || p.meta_purchase_sent_at) return NextResponse.json({ fire: false });
  const started = p.subscription_started_at ? new Date(p.subscription_started_at).getTime() : 0;
  const recent = started > Date.now() - 3 * 24 * 3600_000;
  if (!recent || p.subscription_status !== 'active') return NextResponse.json({ fire: false });

  // מסמנים לפני השליחה - עדיף לפספס דיווח אחד מאשר לספור רכישה פעמיים
  const { data: claimed } = await supabaseAdmin
    .from('profiles')
    .update({ meta_purchase_sent_at: new Date().toISOString() })
    .eq('id', user.id)
    .is('meta_purchase_sent_at', null)
    .select('id');
  if (!claimed?.length) return NextResponse.json({ fire: false });

  return NextResponse.json({ fire: true, value: p.trial_price_used ? 1 : 400, eventId: `purchase-${user.id}` });
}
