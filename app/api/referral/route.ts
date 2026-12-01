import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { referralSummaryForUser } from '@/lib/referrals';

export const dynamic = 'force-dynamic';

// GET - הלינק האישי של "חבר מביא חבר" + אילו חברים הצטרפו דרכו (רק למנוי/ה פעיל/ה)
export async function GET(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'צריך להתחבר' }, { status: 401 });
  const { data: profile } = await supabaseAdmin.from('profiles').select('subscription_status, role').eq('id', user.id).maybeSingle();
  if (profile?.subscription_status !== 'active' && profile?.role !== 'admin') return NextResponse.json({ eligible: false });
  const summary = await referralSummaryForUser(user.id);
  return NextResponse.json({ eligible: true, ...summary });
}
