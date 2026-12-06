import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToActiveSubscribers, sendPushToNonSubscribers } from '@/lib/webPush';

async function requireAdmin(request: Request) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace('Bearer ', '');

  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;

  const { data: adminProfile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  if (adminProfile?.role !== 'admin') return null;

  return user;
}

// POST - שולח התראת פוש שעסקה פתוחה עודכנה (סטופ, יעד רווח, מחיר כניסה, עד-איזה-מחיר-להיכנס
// - כל שינוי בפרמטרים של עסקה פתוחה, לא רק סטופ לוס כמו שהיה פעם) - גם למנויים (עם הסימבול
// והפירוט המלא) וגם ללא-מנויים (מטושטש), בדיוק כמו כל עדכון אחר
export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const { symbol, changes } = body as { symbol?: string; changes?: string[] };
  if (!symbol || !Array.isArray(changes) || changes.length === 0) {
    return NextResponse.json({ error: 'חסרים פרטים' }, { status: 400 });
  }

  // מגן כפילות - שתי פעולות עריכה נפרדות על אותה עסקה בתוך זמן קצר (למשל עריכה ידנית של
  // מחיר כניסה ואז "הוספת כמות" מיד אחריה) הן כמעט תמיד אותו עדכון אחד מבחינת מי שרואה את
  // זה בפועל - בלי זה המנויים מקבלים 2 התראות נפרדות ומבלבלות על אותה מניה כמעט באותו רגע
  const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  // dvqa קפדני: רק מול הודעת "עדכון" קודמת על אותו סימבול - לא מול "עסקה חדשה"/"עסקה
  // נסגרה" (גם ל-kind='trade' ומכילות "- SYMBOL"), כדי לא לדכא בטעות עדכון אמיתי שמגיע
  // בסמוך לפתיחה/סגירה אמיתית של עסקה על אותה מניה
  const { data: recentNotify } = await supabaseAdmin
    .from('notification_log')
    .select('id')
    .eq('kind', 'trade')
    .ilike('title', `🔁 עדכון בעסקה פתוחה - ${symbol}`)
    .gte('created_at', twoMinutesAgo)
    .limit(1)
    .maybeSingle();
  if (recentNotify) {
    return NextResponse.json({ ok: true, skipped: 'debounced' });
  }

  await sendPushToActiveSubscribers({
    title: `🔁 עדכון בעסקה פתוחה - ${symbol}`,
    body: `${changes.join(' · ')} · ⚠️ לא ייעוץ/המלצה`,
    url: '/portfolio',
  }, 'trade');

  await sendPushToNonSubscribers({
    title: '🔁 עדכון בעסקה פתוחה',
    body: 'מה השתנה - בתיק באתר. הסימבול והפרטים המלאים למנויים ←',
    url: '/portfolio',
  }, 'trade');

  return NextResponse.json({ ok: true });
}
