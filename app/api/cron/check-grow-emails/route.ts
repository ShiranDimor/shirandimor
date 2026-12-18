import { NextResponse } from 'next/server';
import { listRecentGrowPayments, listRecentGrowInvoiceNames } from '@/lib/growEmailWatch';
import { ensureActiveSubscriberAccount } from '@/lib/subscriberStatus';
import { sendLoginEmail, supabaseAdmin } from '@/lib/instantLogin';
import { syncGrowPaymentToMonday, FIRST_MONTH_PRICE } from '@/lib/grow';
import { handleReferralPayment } from '@/lib/referrals';
import { sendWelcomeEmail } from '@/lib/welcomeEmail';
import { startSequence } from '@/lib/sequenceEngine';
import { sendPushToUsers } from '@/lib/webPush';
import { createTrialBillingReminders } from '@/lib/googleCalendar';

export const maxDuration = 120;

async function alertAdmins(title: string, bodyText: string) {
  try {
    const { data: admins } = await supabaseAdmin.from('profiles').select('id').eq('role', 'admin');
    await sendPushToUsers((admins || []).map((a) => a.id), { title, body: bodyText, url: '/admin/subscribers' });
  } catch (e) {
    console.error('check-grow-emails: נכשלה גם ההתראה', e);
  }
}

// רשת ביטחון עצמאית לגמרי מה-webhook של Grow (ר' lib/growEmailWatch.ts) - רץ כל רבע שעה (דרך
// pg_cron ב-Supabase, לא cron של Vercel עצמו - אותו פתרון בדיוק כמו send-scheduled-announcements,
// כי Vercel Hobby מוגבל לקרון פעם ביום). לכל תשלום שנמצא במייל ועדיין אין לו חשבון באתר - מפעיל
// בדיוק את מה שה-webhook היה אמור לעשות, ומתריעה שזה קרה (כדי שתמיד נדע שזה "תפס" משהו)
export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const payments = await listRecentGrowPayments(3);
  if (payments === null) {
    return NextResponse.json({ ok: false, error: 'gmail_not_configured_or_failed' }, { status: 500 });
  }

  // מזהי המיילים שכבר טופלו פעם - בלי זה אותו מייל תשלום נבדק מחדש כל רבע שעה במשך עד 3 ימים,
  // וגם מי שבוטל/ה שוב תוך דקות משחזור כזה (ולכן role חזר ל-lead) היה נראה כמו "הפעלה חדשה"
  // לגיטימית שוב ושוב - ר' הערה ב-supabase/migrations/20261203_grow_email_recovery_log.sql
  const { data: alreadyLogged } = await supabaseAdmin.from('grow_email_recovery_log').select('message_id');
  const processedIds = new Set((alreadyLogged || []).map((r) => r.message_id));

  let recovered = 0;
  let alreadyActive = 0;
  let failed = 0;
  let skipped = 0;

  for (const payment of payments) {
    if (processedIds.has(payment.messageId)) { skipped++; continue; }

    if (!payment.email) { // ensureActiveSubscriberAccount דורש אימייל אמיתי כדי שההתחברות תעבוד
      await supabaseAdmin.from('grow_email_recovery_log').insert({
        message_id: payment.messageId, transaction_id: payment.transactionId, phone: payment.phone, name: payment.name, outcome: 'skipped_no_email',
      });
      continue;
    }

    try {
      const { userId, newlyActivated, repeatTrialAbuse } = await ensureActiveSubscriberAccount(
        payment.email, payment.phone, payment.name, undefined, payment.amount === FIRST_MONTH_PRICE, payment.amount
      );

      if (!newlyActivated) {
        alreadyActive++;
        await supabaseAdmin.from('grow_email_recovery_log').insert({
          message_id: payment.messageId, transaction_id: payment.transactionId, phone: payment.phone, name: payment.name, outcome: 'already_active',
        });
        continue;
      }

      // רק מי שבהטבת חודש ראשון ב-1 ש"ח מקבל/ת את רצף הקליטה - מנוי/ה ותיק/ה (400 ש"ח) לא צריך/ה,
      // וגם לא מי שכבר ניצל/ה את ההטבה בעבר (repeatTrialAbuse) - ר' lib/subscriberStatus.ts
      if (payment.amount === FIRST_MONTH_PRICE && !repeatTrialAbuse) {
        await startSequence('welcome-subscriber', { userId }).catch((e) => console.error('check-grow-emails: נכשלה התחלת רצף הקליטה', e));
        await createTrialBillingReminders(payment.name, new Date()).catch((e) => console.error('check-grow-emails: נכשלה יצירת תזכורות חיוב ביומן', e));
        await sendWelcomeEmail(payment.email, payment.name).catch((e) => console.error('check-grow-emails: נכשל מייל ברוכים הבאים', e));
      }
      await sendLoginEmail(payment.email).catch((e) => console.error('check-grow-emails: נכשלה שליחת מייל כניסה', e));
      await syncGrowPaymentToMonday({
        phone: payment.phone, email: payment.email, fullName: payment.name,
        amount: payment.amount, transactionId: payment.transactionId, webhookKey: null,
      }).catch((e) => console.error('check-grow-emails: נכשל סנכרון מאנדיי', e));
      await handleReferralPayment({ phone: payment.phone, email: payment.email, fullName: payment.name, amount: payment.amount })
        .catch((e) => console.error('check-grow-emails: חבר מביא חבר נכשל', e));

      recovered++;
      await supabaseAdmin.from('grow_email_recovery_log').insert({
        message_id: payment.messageId, transaction_id: payment.transactionId, phone: payment.phone, name: payment.name, outcome: 'recovered',
      });
      await alertAdmins(
        '🛟 תשלום שהוחמץ שוחזר דרך המייל',
        `${payment.name} (${payment.phone}) - ה-webhook של Grow לא טיפל בתשלום הזה, אבל המייל תפס אותו ועכשיו יש לו גישה מלאה.`
      );
    } catch (e) {
      failed++;
      console.error(`check-grow-emails: נכשל שחזור עבור ${payment.name}`, e);
      await supabaseAdmin.from('grow_email_recovery_log').insert({
        message_id: payment.messageId, transaction_id: payment.transactionId, phone: payment.phone, name: payment.name, outcome: 'failed',
      });
      await alertAdmins('⚠️ שחזור תשלום מהמייל נכשל', `${payment.name} (${payment.phone}) - צריך לטפל ידנית ב-/admin/subscribers`);
    }
  }

  // מעבר מ-₪1 ל-₪400: חשבונית Grow על שם מנוי פעיל שעדיין רשום ב-₪1 ושעברו לו 25+ יום מההצטרפות =
  // החיוב הראשון בהוראת הקבע. מעדכנים עלות חודשית 400 באתר ובמאנדיי (בלי לגעת בתאריך ההרשמה)
  let converted = 0;
  const invoices = await listRecentGrowInvoiceNames(3).catch(() => null);
  if (invoices?.length) {
    const tokens = (s: string) => (s || '').replace(/\(.*?\)/g, ' ').trim().split(/\s+/).filter(Boolean).sort().join(' ');
    const { data: trials } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, phone, email, subscription_started_at')
      .eq('subscription_status', 'active')
      .eq('monthly_price', 1)
      .lte('subscription_started_at', new Date(Date.now() - 25 * 24 * 3600 * 1000).toISOString());
    for (const inv of invoices) {
      if (processedIds.has(inv.messageId)) continue;
      const hits = (trials || []).filter((p) => tokens(p.full_name || '') === tokens(inv.name));
      if (hits.length !== 1) continue; // שם לא חד-משמעי - לא מנחשים
      const p = hits[0];
      await supabaseAdmin.from('profiles').update({ monthly_price: 400 }).eq('id', p.id).eq('monthly_price', 1);
      await syncGrowPaymentToMonday({
        phone: p.phone, email: p.email, fullName: p.full_name, amount: 400, transactionId: null, webhookKey: null,
      }).catch((e) => console.error('check-grow-emails: נכשל עדכון מאנדיי למעבר ל-400', e));
      await supabaseAdmin.from('grow_email_recovery_log').insert({
        message_id: inv.messageId, transaction_id: null, phone: p.phone, name: p.full_name, outcome: 'trial_converted',
      });
      converted++;
    }
  }

  return NextResponse.json({ ok: true, checked: payments.length, skipped, recovered, alreadyActive, failed, converted });
}
