import { NextResponse } from 'next/server';
import { supabaseAdmin, createVerifyClient } from '@/lib/instantLogin';

// "לראות כמנויה" (שירן 3.12): שירן נכנסת לחשבון הבדיקה שלה ("שירן בדיקה (מנוי)") ורואה ועוברת
// את כל התהליכים כמנויה רגילה - לא כאדמין. החשבון מסומן "מוסתר מרשימת המנויים", כך שהוא לא
// נספר במספרים, בהכנסות, בסנכרון מול מאנדיי או אצל סוכן השימור.
// reset=true - מתחילים מחדש כמנויה חדשה (יום 1): מוחק את ההתקדמות בצעדים/שאלה/הודעות של חשבון הבדיקה בלבד
const TEST_USER_ID = '130b7405-b35c-40b9-a172-3e13f45c08dc';

export async function POST(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const { data: me } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  if (me?.role !== 'admin') return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });

  const { reset } = await request.json().catch(() => ({}));
  const { data: test } = await supabaseAdmin.from('profiles').select('subscription_status, subscription_started_at').eq('id', TEST_USER_ID).maybeSingle();
  if (!test) return NextResponse.json({ error: 'חשבון הבדיקה לא נמצא' }, { status: 404 });

  const patch: Record<string, unknown> = { role: 'subscriber', subscription_status: 'active', subscription_cancelled_at: null, excluded_from_subscriber_list: true, monthly_price: 1 };
  if (reset || test.subscription_status !== 'active') patch.subscription_started_at = new Date().toISOString();
  await supabaseAdmin.from('profiles').update(patch).eq('id', TEST_USER_ID);
  if (reset) {
    await Promise.all([
      supabaseAdmin.from('member_activity').delete().eq('user_id', TEST_USER_ID),
      supabaseAdmin.from('member_preferences').delete().eq('user_id', TEST_USER_ID),
      supabaseAdmin.from('member_messages').delete().eq('user_id', TEST_USER_ID),
    ]);
  }

  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(TEST_USER_ID);
  const email = authUser?.user?.email;
  if (!email) return NextResponse.json({ error: 'לחשבון הבדיקה אין מייל' }, { status: 500 });
  const { data: link, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({ type: 'magiclink', email });
  const tokenHash = link?.properties?.hashed_token || (link?.properties?.action_link ? new URL(link.properties.action_link).searchParams.get('token') : null);
  if (linkErr || !tokenHash) return NextResponse.json({ error: 'לא הצלחתי ליצור כניסה לחשבון הבדיקה' }, { status: 500 });
  const { data: sess, error } = await createVerifyClient().auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  if (error || !sess.session) return NextResponse.json({ error: 'הכניסה לחשבון הבדיקה נכשלה' }, { status: 500 });
  return NextResponse.json({ access_token: sess.session.access_token, refresh_token: sess.session.refresh_token });
}
