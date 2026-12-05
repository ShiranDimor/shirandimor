import { NextResponse } from 'next/server';
import { verifyGithubOidc } from '@/lib/githubOidc';
import { supabaseAdmin, createVerifyClient } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// בקר האיכות (שירן 5.12): כדי לראות את האתר בדיוק כמו שמנוי רואה, ה-workflow של הבדיקה
// (.github/workflows/site-audit.yml, אימות OIDC של GitHub - בלי סוד משותף) מקבל כניסה זמנית
// לחשבון הבדיקה בלבד ("שירן בדיקה (מנוי)") - אותו חשבון של "לראות כמנויה" בלוח. החשבון מסומן
// "מוסתר מרשימת המנויים", כך שהוא לא נספר במספרים, בהכנסות, בסנכרון מול מאנדיי או אצל סוכן השימור.
// לא מאפסים לו כלום - רק מוודאים שהוא מנוי פעיל
const TEST_USER_ID = '130b7405-b35c-40b9-a172-3e13f45c08dc';

export async function POST(request: Request) {
  const auth = await verifyGithubOidc(request, 'site-audit.yml');
  if (!auth.ok) return NextResponse.json({ error: 'unauthorized', reason: auth.reason }, { status: 401 });

  const { data: test } = await supabaseAdmin.from('profiles').select('subscription_status').eq('id', TEST_USER_ID).maybeSingle();
  if (!test) return NextResponse.json({ error: 'no_test_account' }, { status: 404 });
  const patch: Record<string, unknown> = { role: 'subscriber', subscription_status: 'active', subscription_cancelled_at: null, excluded_from_subscriber_list: true };
  if (test.subscription_status !== 'active') patch.subscription_started_at = new Date().toISOString();
  await supabaseAdmin.from('profiles').update(patch).eq('id', TEST_USER_ID);

  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(TEST_USER_ID);
  const email = authUser?.user?.email;
  if (!email) return NextResponse.json({ error: 'no_email' }, { status: 500 });
  const { data: link, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({ type: 'magiclink', email });
  const tokenHash = link?.properties?.hashed_token || (link?.properties?.action_link ? new URL(link.properties.action_link).searchParams.get('token') : null);
  if (linkErr || !tokenHash) return NextResponse.json({ error: 'no_link' }, { status: 500 });
  const { data: sess, error } = await createVerifyClient().auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  if (error || !sess.session) return NextResponse.json({ error: 'verify_failed' }, { status: 500 });
  return NextResponse.json({ session: sess.session });
}
