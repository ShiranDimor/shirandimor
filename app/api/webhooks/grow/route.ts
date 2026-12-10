import { NextResponse } from 'next/server';
import { sendCapiEvent } from '@/lib/metaCapi';
import { parseGrowPayload, syncGrowPaymentToMonday, FIRST_MONTH_PRICE } from '@/lib/grow';
import { handleReferralPayment } from '@/lib/referrals';
import { ensureActiveSubscriberAccount } from '@/lib/subscriberStatus';
import { sendLoginEmail, supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToUsers } from '@/lib/webPush';
import { sendWelcomeEmail } from '@/lib/welcomeEmail';
import { startSequence } from '@/lib/sequenceEngine';
import { createTrialBillingReminders } from '@/lib/googleCalendar';

// מתריע לשירן בפוש אם משהו בטיפול בתשלום נכשל בשקט - בלי זה מישהו יכול לשלם, להופיע במאנדיי,
// ולא לקבל חשבון עובד באתר (או מייל כניסה) בלי שום סימן לבעיה עד שמישהו יפתח פניה בעצמו
async function alertAdmins(title: string, bodyText: string) {
  try {
    const { data: admins } = await supabaseAdmin.from('profiles').select('id').eq('role', 'admin');
    await sendPushToUsers((admins || []).map((a) => a.id), { title, body: bodyText, url: '/admin/subscribers' });
  } catch (e) {
    console.error('Grow webhook: נכשלה גם ההתראה על הכישלון', e);
  }
}

// מקבל התראת תשלום מ-Grow (server-to-server callback) בכל פעם שלקוח נרשם וחויב, מעדכן את הפריט
// שלו במאנדיי (עלות חודשית, תאריך הרשמה, הטבת חודש ראשון אם רלוונטי) ומעביר אותו לקבוצת
// "קבוצת סוחרים" - ומאשר אותו כמנוי פעיל באתר (או יוצר לו חשבון, אם עוד אין).
export async function POST(request: Request) {
  const contentType = request.headers.get('content-type') || '';
  let body: Record<string, unknown> = {};

  try {
    if (contentType.includes('application/json')) {
      body = await request.json();
    } else {
      const form = await request.formData();
      body = Object.fromEntries(form.entries());
    }
  } catch (e) {
    console.error('Grow webhook: לא ניתן לפענח את גוף הבקשה', e);
    await alertAdmins('⚠️ Grow שלח בקשה שלא ניתן לפענח', 'תשלום יכול להיות אבוד - בדקי את לוח הבקרה של Grow ואת הלוגים');
    return NextResponse.json({ ok: false, error: 'invalid_body' }, { status: 400 });
  }

  // רושמים את גוף הבקשה הגולמי (וה-headers) מייד עם הקבלה, לפני כל בדיקת אימות/תוקף - כדי שגם
  // בקשה שנדחית תישאר ניתנת לאבחון בלוגים, ולא "תיעלם" בלי עקבות
  console.log('Grow webhook: בקשה גולמית התקבלה', {
    headers: Object.fromEntries(request.headers.entries()),
    body,
  });

  const payment = parseGrowPayload(body);
  const headerKey =
    request.headers.get('x-webhook-key') ||
    request.headers.get('webhook-key') ||
    request.headers.get('x-api-key') ||
    request.headers.get('x-grow-webhook-key');

  const expectedKey = process.env.GROW_WEBHOOK_SECRET;
  if (expectedKey) {
    if (payment.webhookKey !== expectedKey && headerKey !== expectedKey) {
      console.error('Grow webhook: מפתח אימות שגוי או חסר', { bodyKey: payment.webhookKey, headerKey });
      await alertAdmins('⚠️ Grow webhook נדחה - מפתח אימות שגוי', `${payment.fullName || payment.phone || payment.email || 'מישהו'} - תשלום אפשרי לא טופל. בדקי שה-webhook ב-Grow מוגדר עם המפתח הנכון`);
      return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    }
  } else {
    // עדיין לא הוגדר GROW_WEBHOOK_SECRET בסביבה - לוג בולט כדי שלא יישכח להגדיר לפני עלייה לאוויר,
    // בלי לחסום את הפיתוח/הבדיקה הראשונית
    console.error('Grow webhook: GROW_WEBHOOK_SECRET לא מוגדר - הבקשה מתקבלת ללא אימות מקור');
  }

  if (!payment.phone && !payment.email) {
    console.error('Grow webhook: אין טלפון או מייל בבקשה', body);
    await alertAdmins('⚠️ Grow שלח תשלום בלי טלפון/מייל', 'תשלום התקבל אבל אי אפשר לשייך אותו לאף איש קשר - צריך לבדוק ידנית ב-Grow מי שילם');
    return NextResponse.json({ ok: false, error: 'missing_contact' }, { status: 400 });
  }

  console.log('Grow webhook: התקבל תשלום', { ...payment, raw: body });

  const mondayResult = await syncGrowPaymentToMonday(payment);
  // חבר מביא חבר - רישום חבר שהצטרף דרך לינק אישי, או חודש חינם לממליץ/ה בחיוב המלא הראשון
  await handleReferralPayment(payment).catch((e) => console.error('Grow webhook: חבר מביא חבר נכשל', e));
  if (!mondayResult.ok) {
    console.error('Grow webhook: סנכרון מאנדיי נכשל', mondayResult.reason);
    await alertAdmins('⚠️ תשלום התקבל, סנכרון מאנדיי נכשל', `${payment.fullName || payment.phone || payment.email || 'מנוי'} - ${mondayResult.reason}`);
  }

  // תמיד מפעילים את החשבון, גם אם Grow לא העביר מייל בתשלום הזה (קרה בפועל - תשלום שהתקבל
  // והופיע במאנדיי, בלי שום חשבון נוצר באתר כי כל הבלוק הזה פשוט לא רץ). ensureActiveSubscriberAccount
  // מתמודד עם מייל חסר בעצמו (מתאים לפי טלפון, ואם צריך ליצור חשבון חדש - עם placeholder זמני)
  let siteAccount: 'ok' | 'error' = 'ok';
  try {
    const { userId, newlyActivated, repeatTrialAbuse } = await ensureActiveSubscriberAccount(
      payment.email || '', payment.phone || '', payment.fullName || payment.email || payment.phone || '',
      undefined, payment.amount === FIRST_MONTH_PRICE, payment.amount
    );
    // מי שהדליק/ה התראות כאורח/ת לפני שהצטרף/ה (user_id ריק, אבל אותו נייד/מייל) - מקשרים את
    // ההתראות האלה לחשבון המנוי/ה החדש/ה, אחרת לא מגיעות אליו/ה התראות המנויים ורצף הקליטה נעצר
    // (אייל אביב, 30.11 - הדליק התראות ב-24.11 ושילם ב-30.11)
    if (userId) {
      const p9 = (payment.phone || '').replace(/\D/g, '').slice(-9);
      const { data: guestSubs } = await supabaseAdmin.from('push_subscriptions').select('id, phone, email').is('user_id', null);
      const ids = (guestSubs || [])
        .filter((s) => (p9.length === 9 && (s.phone || '').replace(/\D/g, '').slice(-9) === p9) || (payment.email && s.email && s.email.toLowerCase() === payment.email.toLowerCase()))
        .map((s) => s.id);
      if (ids.length) await supabaseAdmin.from('push_subscriptions').update({ user_id: userId }).in('id', ids).then(() => {}, (e) => console.error('Grow webhook: קישור התראות אורח נכשל', e));
    }
    // רק הצטרפות אמיתית חדשה *בהטבת חודש ראשון ב-1 ש"ח* מתחילה את רצף הקליטה - ר' בקשה מפורשת
    // של שירן: מי ששילם/ה 400 ש"ח זה מנוי/ה ותיק/ה (חידוש/תשלום רגיל), לא מצטרף/ת חדש/ה,
    // ולא צריך/ה את הודעות ה"ברוכים הבאים" - ר' lib/sequenceEngine.ts. גם מי שכבר ניצל/ה את
    // ההטבה בעבר ועכשיו משלם/ת 1 ש"ח שוב (repeatTrialAbuse) לא מקבל/ת את זה שוב - ר' lib/subscriberStatus.ts
    // המרה מהשרת למטא (ר' lib/metaCapi.ts) - אותו event_id כמו הפיקסל, כדי שלא תיספר פעמיים
    if (newlyActivated && userId) {
      await sendCapiEvent({ name: 'Purchase', eventId: `purchase-${userId}`, phone: payment.phone, email: payment.email, value: payment.amount ?? null }).catch(() => {});
    }
    if (newlyActivated && payment.amount === FIRST_MONTH_PRICE && !repeatTrialAbuse) {
      await startSequence('welcome-subscriber', { userId }).catch((e) => console.error('Grow webhook: נכשלה התחלת רצף הקליטה', e));
      // שתי תזכורות ביומן של שירן - היום (לשנות הו"ק בגרואו ל-400 ש"ח) ובעוד חודש (לוודא שהחיוב
      // יצא) - ר' בקשה מפורשת של שירן, 19.11
      await createTrialBillingReminders(payment.fullName || payment.email || payment.phone || 'מנוי חדש', new Date())
        .catch((e) => console.error('Grow webhook: נכשלה יצירת תזכורות חיוב ביומן', e));
      // מייל "ברוכים הבאים" עם הסבר על כניסה והדלקת עדכונים בפעמון - ר' lib/welcomeEmail.ts (אושר 28.11)
      if (payment.email) await sendWelcomeEmail(payment.email, payment.fullName || '').catch((e) => console.error('Grow webhook: נכשל מייל ברוכים הבאים', e));
    }
    if (payment.email) {
      await sendLoginEmail(payment.email);
    } else {
      console.error('Grow webhook: אין מייל בבקשה - החשבון הופעל לפי טלפון בלבד, לא נשלח מייל כניסה', body);
    }
  } catch (e) {
    console.error('Grow webhook: נכשל אישור המנוי באתר', e);
    siteAccount = 'error';
    await alertAdmins('⚠️ תשלום התקבל, החשבון באתר נכשל', `${payment.fullName || payment.phone || payment.email || 'מנוי'} שילם אבל לא קיבל גישה פעילה באתר - צריך לטפל ידנית`);
  }

  return NextResponse.json({ ok: true, monday: mondayResult.ok, siteAccount });
}
