import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { hasActiveEntitlement } from '@/lib/entitlement';

export const dynamic = 'force-dynamic';

// GET - סורקי המניות של שירן (FINVIZ). רק למנוי/ה עם זכאות פעילה - הבדיקה כאן בצד השרת,
// והטבלה עצמה סגורה ב-RLS לאדמין בלבד, כך שהקישורים לא מגיעים לדפדפן של מי שלא מנוי.
export async function GET(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return NextResponse.json({ eligible: false, scanners: [] });
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return NextResponse.json({ eligible: false, scanners: [] });
  const { data: profile } = await supabaseAdmin.from('profiles').select('role, subscription_status, subscription_paid_until').eq('id', user.id).maybeSingle();
  if (!hasActiveEntitlement(profile)) return NextResponse.json({ eligible: false, scanners: [] });
  const { data } = await supabaseAdmin
    .from('subscriber_scanners')
    .select('id, title, description, url')
    .eq('active', true)
    .order('sort_order')
    .order('created_at');
  return NextResponse.json({ eligible: true, scanners: data || [] });
}
