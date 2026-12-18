import { track } from '@vercel/analytics';
import { getStoredSource } from '@/lib/attribution';
import { supabase } from '@/lib/supabase';

export type FunnelEvent =
  | 'free_group_lead_submitted'
  | 'whatsapp_group_open_click'
  | 'trading_plan_started'
  | 'trading_plan_completed'
  // תוכנית המסחר (12.12): השאירו נייד ומייל אחרי השלב הראשון בשאלון
  | 'trading_plan_contact_given'
  | 'payment_link_click'
  | 'live_registered'
  | 'live_registration_lead'
  // דף הנחיתה הייעודי למודעות פייסבוק/אינסטגרם (/ad)
  | 'ad_landing_page_view'
  | 'ad_landing_cta_click'
  // עמוד הליווי האישי (/mentoring)
  | 'mentoring_page_view'
  | 'mentoring_cta_click'
  | 'mentoring_form_started'
  | 'mentoring_form_completed'
  | 'mentoring_calendar_opened'
  | 'mentoring_call_booked'
  // כניסה לאתר מקישור בסושיאל (?source=ig_* / fb_*) - כדי לדעת אילו פוסטים באמת מביאים אנשים
  | 'social_landing_view'
  // מסלול הסוחר החינמי (6.12): השאירו שם+נייד / הפעילו התראות ופתחו הכל / סיימו את כל התחנות
  | 'path_lead'
  | 'path_push_unlock'
  | 'path_completed'
  | 'path_guest_station1'
  | 'path_offer_click'
  | 'path_cert_share'
  // כרטיס "עוד לא בטוחים? מתחילים בחינם" בדף הבית למבקרים (13.12) - לחיצה שמובילה ישר לתחנה 1
  | 'home_path_click'
  // עמוד ההתראות /alerts (6.12, משימת העל: 50 שמפעילים התראות בלי מנוי) - כדי לראות איפה נופלים
  | 'alerts_view'
  | 'alerts_inapp_browser'
  | 'alerts_ios_guide'
  | 'alerts_click'
  | 'alerts_denied'
  | 'alerts_email_click'
  | 'alerts_email_signup'
  | 'alerts_error'
  | 'alerts_enabled'
  | 'alerts_view_home'
  | 'alerts_details_before_install'
  // דף ההרשמה /subscribe (11.12): התחילו למלא שם/נייד, ולחצו על "להתחיל בחינם במסלול" במקום לשלם
  | 'subscribe_form_start'
  | 'subscribe_path_click'
  | 'subscribe_alerts_click'
  | 'subscribe_bottom_cta'
  // 18.12: "העסקאות האחרונות שנסגרו" בדף ההרשמה - לחיצה למעבר לתיק המלא
  | 'subscribe_proof_click'
  | 'alerts_open_browser_click';

// מיפוי לאירועי המרה סטנדרטיים של פייסבוק/מטא, כדי שקמפיינים ממומנים ידעו לבצע אופטימיזציה
// לפי מי שבאמת מתקדם במשפך - לא רק כניסות לעמוד. פועל רק אם ה-Pixel מוגדר (ראו components/MetaPixel).
// אירוע בלי מיפוי (Partial) פשוט לא נשלח לפיקסל - רק ל-Vercel ולדאטהבייס
const META_PIXEL_EVENT: Partial<Record<FunnelEvent, string>> = {
  free_group_lead_submitted: 'Lead',
  whatsapp_group_open_click: 'CompleteRegistration',
  trading_plan_started: 'InitiateCheckout',
  trading_plan_completed: 'CompleteRegistration',
  payment_link_click: 'AddPaymentInfo',
  live_registered: 'CompleteRegistration',
  live_registration_lead: 'Lead',
  ad_landing_page_view: 'ViewContent',
  mentoring_page_view: 'ViewContent',
  mentoring_form_completed: 'Lead',
  mentoring_call_booked: 'Schedule',
  path_lead: 'Lead',
  // שירן 16.12: הקמפיין מוביל לעמוד ההתראות - כדי שמטא ילמד ממי שבאמת נרשם
  alerts_details_before_install: 'Lead',
  alerts_enabled: 'Lead',
  alerts_email_signup: 'Lead',
};

// מצב "לא לספור אותי" למי שבודקת/בודק את האתר (שירן או קלוד) - כדי שבדיקות לא יזהמו את משפך
// ההמרה. מופעל פעם אחת per דפדפן/מכשיר ע"י כניסה לכתובת כלשהי באתר עם ?notrack=1 בסוף (נשמר
// לצמיתות ב-localStorage), וכבוי בחזרה עם ?notrack=0
const NOTRACK_KEY = 'sd_notrack';

export function isNoTrackMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const flag = params.get('notrack');
    if (flag === '1') localStorage.setItem(NOTRACK_KEY, '1');
    if (flag === '0') localStorage.removeItem(NOTRACK_KEY);
    return localStorage.getItem(NOTRACK_KEY) === '1';
  } catch {
    return false;
  }
}

// שולח את האירוע ל-Vercel Analytics, לדאטהבייס שלנו (למשפך ההמרה באדמין) ול-Meta Pixel (אם מוגדר).
// identity (טלפון/מייל, אם ידועים) משמש רק בצד השרת כדי לא לספור במשפך ההמרה מנוי קיים שבודק
// לעצמו - כדי שהמספרים באדמין ישקפו תנועה אמיתית של לידים חדשים
export function trackFunnelEvent(
  event: FunnelEvent,
  identity?: { phone?: string | null; email?: string | null },
  props?: Record<string, string | number>
) {
  if (isNoTrackMode()) return;

  track(event, props);
  // session מקומי בלבד (בלי קריאת רשת) - אם שירן מחוברת ברקע כאדמין בדפדפן שבו היא בודקת,
  // השרת ידלג על האירוע (ר' /api/track-event), גם אם היא לא הקלידה את המייל שלה בטופס עצמו
  supabase.auth.getSession().then(({ data: { session } }) => {
    fetch('/api/track-event', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: JSON.stringify({ event, phone: identity?.phone, email: identity?.email, source: getStoredSource() }),
    }).catch(() => {});
  }).catch(() => {});

  const fbq = (window as any).fbq;
  const pixelEvent = META_PIXEL_EVENT[event];
  if (typeof fbq === 'function' && pixelEvent) {
    fbq('track', pixelEvent);
  }
}

// אירוע מדידה קל ל-Vercel Analytics בלבד (לא למשפך בדאטהבייס ולא לפיקסל) - למשל עומק גלילה,
// שהיה מציף את טבלת המשפך בשורות
export function trackLightEvent(name: string, props?: Record<string, string | number>) {
  if (isNoTrackMode()) return;
  track(name, props);
}
