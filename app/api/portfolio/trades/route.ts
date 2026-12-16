import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { hasActiveEntitlement } from '@/lib/entitlement';

export const dynamic = 'force-dynamic';

async function checkFullAccess(request: Request): Promise<boolean> {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace('Bearer ', '');
  if (!token) return false;

  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return false;

  const { data: profile } = await supabaseAdmin.from('profiles').select('role, subscription_status, subscription_paid_until').eq('id', user.id).maybeSingle();
  return hasActiveEntitlement(profile);
}

// GET - נתוני התיק הציבורי (/portfolio, עמוד הבית) - מחליף קריאה ישירה מהדפדפן לטבלת trades
// (שהייתה חשופה במדיניות RLS ציבורית לגמרי, qual=true - כל מי שיודע את ה-anon key הציבורי
// יכול היה לקרוא גם סימבולים אמיתיים של עסקאות פתוחות, בלי שום קשר למנוי בפועל; הטשטוש
// ב-UI היה קוסמטי בלבד). כאן הזכאות נבדקת בצד השרת מול הטוקן המאומת, וסימבול של עסקה
// פתוחה מוסתר בפועל למי שאינו זכאי - לא רק מוסתר ויזואלית. עסקאות סגורות (היסטוריה) נשארות
// גלויות במלואן לכולם, בדיוק כמו שהיה נגיש גם קודם בלוח השנה הציבורי - לא שינוי התנהגות שם
export async function GET(request: Request) {
  const hasFullAccess = await checkFullAccess(request).catch(() => false);

  const { searchParams } = new URL(request.url);
  const closedLimitParam = searchParams.get('closedLimit');
  const closedLimit = closedLimitParam ? parseInt(closedLimitParam, 10) : null;

  let closedQuery = supabaseAdmin.from('trades').select('*').eq('status', 'closed').order('closed_at', { ascending: false });
  if (closedLimit && Number.isFinite(closedLimit)) closedQuery = closedQuery.limit(closedLimit);

  const [{ data: open, error: openError }, { data: closed, error: closedError }, { data: settings, error: settingsError }] = await Promise.all([
    supabaseAdmin.from('trades').select('*').eq('status', 'open').order('opened_at', { ascending: false }),
    closedQuery,
    supabaseAdmin.from('portfolio_settings').select('initial_balance').eq('id', 1).single(),
  ]);

  if (openError) console.error('portfolio/trades: שגיאה בשליפת עסקאות פתוחות', openError);
  if (closedError) console.error('portfolio/trades: שגיאה בשליפת עסקאות סגורות', closedError);
  if (settingsError) console.error('portfolio/trades: שגיאה בשליפת הגדרות תיק', settingsError);

  // כישלון בכל אחת מהשאילתות העיקריות (open/closed, לא רק settings שאופציונלי) הוא כנראה
  // תקלת רשת/שרת אמיתית - מחזירים שגיאה אמיתית במקום 200 עם מערך ריק לשאילתה שנכשלה, כדי
  // שהלקוח (portfolio/page.tsx, app/page.tsx) יידע להבדיל בין "אין עדיין עסקאות" לבין
  // "לא הצלחנו לטעון בכלל" ויציג הודעת שגיאה אמיתית במקום למשל "0 עסקאות סגורות" מזויף -
  // קודם זה דרש כישלון של *שתי* השאילתות ביחד, אז כישלון חד-פעמי רק בשאילתת הסגורות (או
  // רק הפתוחות) הציג בשקט "0" אמיתי-למראה למרות שבאמת פשוט לא הצלחנו לטעון
  if (openError || closedError) {
    return NextResponse.json({ error: 'שגיאה בטעינת נתוני התיק' }, { status: 500 });
  }

  // placeholder קבוע של 4 נקודות, לא null - כדי ש-.trade-symbol.blurred (CSS blur) ימשיך להציג
  // טקסט מטושטש ולא שדה ריק. אורך קבוע (בקר האיכות 16.12): אורך באורך הסימבול האמיתי חשף
  // כמה אותיות יש בו (GOOGL = 5 נקודות, CRS = 3), וביחד עם מחיר הכניסה והתאריך זה מקצר את הניחוש.
  // גם notes (הסבר לעסקה - למנויים) לא נשלח למי שאינו זכאי; הלקוח הציבורי לא משתמש בו בכלל
  const maskedOpen = (open || []).map((t) =>
    hasFullAccess ? t : { ...t, symbol: '••••', notes: null }
  );

  // Cache-Control מפורש - בלי זה נצפה מקרה אמיתי שבו עסקה חדשה/שנסגרה לא הופיעה בתיק הציבורי
  // גם אחרי רענון מלא של הדף: "force-dynamic" מונע קאשינג בצד השרת (Next.js Data Cache), אבל
  // לא קובע את כותרת התגובה עצמה - בלי כותרת מפורשת, CDN/דפדפן יכולים עדיין לשמור תגובת GET
  // הזו כברירת מחדל ולהגיש אותה שוב בלי לפגוע כלל בשרת
  return NextResponse.json(
    {
      open: maskedOpen,
      closed: closed || [],
      initialBalance: settings ? Number(settings.initial_balance) : null,
      hasFullAccess,
    },
    { headers: { 'Cache-Control': 'no-store, must-revalidate' } }
  );
}
