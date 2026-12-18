import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { isActiveSubscriber } from '@/lib/subscriberStatus';
import { isContactInSubscribersGroupCached } from '@/lib/tradingPlan/monday';

// שמות אירועי ההמרה הנעקבים - חייב להיות תואם למה שנשלח גם ל-Vercel Analytics
const ALLOWED_EVENTS = [
  'free_group_lead_submitted',
  'whatsapp_group_open_click',
  'trading_plan_started',
  'trading_plan_completed',
  'trading_plan_contact_given',
  'payment_link_click',
  'live_registered',
  'live_registration_lead',
  'ad_landing_page_view',
  'ad_landing_cta_click',
  'mentoring_page_view',
  'mentoring_cta_click',
  'mentoring_form_started',
  'mentoring_form_completed',
  'mentoring_calendar_opened',
  'mentoring_call_booked',
  'social_landing_view',
  'path_lead',
  'path_push_unlock',
  'path_completed',
  'path_guest_station1',
  'path_offer_click',
  'home_path_click',
  'path_cert_share',
  'alerts_view',
  'alerts_inapp_browser',
  'alerts_ios_guide',
  'alerts_click',
  'alerts_denied',
  'alerts_email_click',
  'alerts_email_signup',
  'alerts_error',
  'alerts_enabled',
  'alerts_view_home',
  'alerts_details_before_install',
  'subscribe_form_start',
  'subscribe_path_click',
  'subscribe_alerts_click',
  'subscribe_bottom_cta',
  'subscribe_proof_click',
  'alerts_open_browser_click',
] as const;

const BOT_UA = /facebookexternalhit|facebookcatalog|facebot|meta-external|\bbot\b|bot\/|crawler|spider|preview|headless|lighthouse|python-requests|curl\/|wget/i;

// POST - רישום אירוע המרה בדאטהבייס (בנוסף ל-Vercel Analytics) - כדי שאפשר יהיה להציג
// את משפך ההמרה ישירות באזור הניהול, בלי תלות בתוכנית של Vercel.
// אם מצורפים phone/email ומזוהה מנוי פעיל - האירוע לא נספר, כדי שהמשפך ישקף תנועה
// אמיתית של לידים חדשים בלבד, לא בדיקות עצמיות של מנויים קיימים
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const event = body?.event;
  const phone = typeof body?.phone === 'string' ? body.phone : null;
  const email = typeof body?.email === 'string' ? body.email : null;
  const source = typeof body?.source === 'string' ? body.source.slice(0, 100) : null;

  if (typeof event !== 'string' || !ALLOWED_EVENTS.includes(event as (typeof ALLOWED_EVENTS)[number])) {
    return NextResponse.json({ error: 'אירוע לא מוכר' }, { status: 400 });
  }

  // בוטים לא נספרים: פייסבוק/אינסטגרם שולחים סורק לבדוק כל לינק שמתפרסם (תצוגה מקדימה), והוא
  // נרשם כצרור "כניסות מפוסט" 17-50 שניות אחרי שהפוסט עולה - זה ניפח את דוחות הכניסות מהסושיאל
  const ua = request.headers.get('user-agent') || '';
  if (!ua || BOT_UA.test(ua)) return NextResponse.json({ ok: true, skipped: 'bot' });

  // שירן בודקת את האתר בעצמה (למשל דרך טפסי ליווי) - בלי הסינון הזה הבדיקות שלה היו מתערבבות
  // עם לידים אמיתיים במשפך ההמרה. שני מקורות זיהוי: המייל שהיא הקלידה בטופס עצמו (גם בלי
  // להיות מחוברת), ו-session מחובר עם role=admin (למשל אם היא מחוברת ברקע בדפדפן)
  if (email?.trim().toLowerCase() === 'shiran@shirandimor.com') {
    return NextResponse.json({ ok: true, skipped: 'admin' });
  }

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace('Bearer ', '');
  if (token) {
    const { data: { user } } = await supabaseAdmin.auth.getUser(token).catch(() => ({ data: { user: null } }));
    if (user) {
      if (user.email?.toLowerCase() === 'shiran@shirandimor.com') {
        return NextResponse.json({ ok: true, skipped: 'admin' });
      }
      const { data: profile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).maybeSingle();
      if (profile?.role === 'admin') return NextResponse.json({ ok: true, skipped: 'admin' });
    }
  }

  if (phone || email) {
    const isSubscriber = (await isActiveSubscriber(phone, email)) || (await isContactInSubscribersGroupCached(phone, email));
    if (isSubscriber) return NextResponse.json({ ok: true, skipped: true });
  }

  // סורקים שמריצים JavaScript עם דפדפן "רגיל" לא נתפסים לפי user-agent, אבל מגיעים בצרורות
  // של 3-6 כניסות לאותו לינק באותן שניות. כניסה מהסושיאל עם אותו מקור תוך 5 שניות = אותו צרור
  if (event === 'social_landing_view') {
    const since = new Date(Date.now() - 5000).toISOString();
    const q = supabaseAdmin
      .from('funnel_events')
      .select('id', { count: 'exact', head: true })
      .eq('event_name', event)
      .gte('created_at', since);
    const { count } = await (source ? q.eq('source', source) : q.is('source', null));
    if (count) return NextResponse.json({ ok: true, skipped: 'burst' });
  }

  try {
    await supabaseAdmin.from('funnel_events').insert({ event_name: event, source });
  } catch {}

  return NextResponse.json({ ok: true });
}
