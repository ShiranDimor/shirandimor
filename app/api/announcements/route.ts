import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { entitlementOrFilter } from '@/lib/entitlement';

// ה-route הזה היה הפוך-GET-בלי-request היחיד באתר (ראה business-call/slots) בלי dynamic
// מפורש - Next App Router מזהה route כזה (בלי headers/cookies/searchParams) כסטטי לגמרי
// ומקפיא אותו ב-build/deploי. בפועל dynamic='force-dynamic' לבדו לא הספיק - גם אחרי כמה
// דיפלויים נוספים ו-Cache-Control מפורש על התגובה, התוכן נשאר קפוא על תמונת מצב ישנה (כל מה
// שפורסם עד יום מסוים, כלום אחריו) - אז מוסיפים כאן את כל הדגלים המפורשים שיש ל-Next בשביל
// זה, לא רק את dynamic
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

// GET - כל ההודעות המפורסמות בלוח המודעות, מהחדש לישן - ציבורי לגמרי (גם בלי להתחבר),
// כדי שגם מי שהגיע מהתראת פוש בלי חשבון יוכל לראות את התוכן
export async function GET(request: Request) {
  // 17.12 (שירן): הודעה רק למנויים / רק למי שלא מנוי (announcements.audience). מי שלא מזוהה = לא מנוי.
  // הודעה למנויים (עם סטופים ויעדים) לא נחשפת לאף אחד אחר
  let isMember = false;
  const token = (request.headers.get('authorization') || '').replace('Bearer ', '');
  if (token) {
    const { data: { user } } = await supabaseAdmin.auth.getUser(token);
    if (user) {
      const { data: p } = await supabaseAdmin.from('profiles').select('id').eq('id', user.id).or(entitlementOrFilter()).maybeSingle();
      isMember = !!p;
    }
  }
  const { data, error } = await supabaseAdmin
    .from('announcements')
    .select('id, title, content, image_url, created_at')
    .eq('published', true)
    .in('audience', ['all', isMember ? 'members' : 'non_members'])
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: 'שגיאה בשליפה' }, { status: 500 });

  // הלוח ציבורי, אבל קישורי Meet ללייבים הם למנויים בלבד (ב-/api/lives הם נחשפים רק למנוי רשום).
  // הודעות ישנות כמו "מתחילים ב-16:30 - זה הזמן להתחבר" כוללות את הקישור הקבוע של לייב 16:30,
  // שעדיין בשימוש - לכן מחליפים כל קישור Meet בהפניה לעמוד הלייבים, שם מנוי מקבל את הקישור
  const announcements = (data || []).map((a) => ({
    ...a,
    content: typeof a.content === 'string'
      ? a.content.replace(/https?:\/\/meet\.google\.com\/[a-z0-9-]+(\?[^\s]*)?/gi, 'https://shirandimor.com/lives')
      : a.content,
  }));

  // Cache-Control מפורש, לא רק dynamic='force-dynamic' - אחרת יש סיכוי שדפדפן/CDN בדרך עדיין
  // ישמור תגובה ישנה (בלי הודעה חדשה שזה עתה פורסמה) על בסיס היוריסטיקה שלו, לא רק על בסיס
  // ה-cache הפנימי של Next עצמו
  // s-maxage=0 בנוסף ל-no-store - מכוון במפורש גם ל-CDN/שכבת edge שבדרך (לא רק לדפדפן),
  // שעשוי להתייחס אליהם בנפרד
  return NextResponse.json({ announcements }, { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, s-maxage=0' } });
}
