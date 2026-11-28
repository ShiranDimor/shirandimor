import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

async function requireAdmin(request: Request) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace('Bearer ', '');

  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;

  const { data: adminProfile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return adminProfile?.role === 'admin' ? user : null;
}

// POST - מחזיר "כניסה אחרונה" (last_sign_in_at) לכל מזהה משתמש/ת שהתבקש - זה שדה של
// auth.users (לא profiles), ולכן לא נגיש ישירות ל-client עם מפתח ה-anon הרגיל (אין RLS
// על הסכמה הזו בכלל) - צריך route עם supabaseAdmin. שירן ביקשה את זה כמדד לזיהוי מנויים
// בסיכון (מי לא נכנס/ת לאתר הרבה זמן) - שדה כזה לא היה קיים בשום מקום לפני זה
export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });

  const { ids } = await request.json().catch(() => ({ ids: [] }));
  if (!Array.isArray(ids) || ids.length === 0) return NextResponse.json({ lastLogins: {} });

  const lastLogins: Record<string, string | null> = {};
  // listUsers לא תומך בסינון לפי רשימת מזהים - שולפים משתמש-משתמש, אבל זה רק 50-60 אנשים
  // (גודל רשימת המנויים), לא תעבורה כבדה
  await Promise.all(
    ids.map(async (id: string) => {
      const { data } = await supabaseAdmin.auth.admin.getUserById(id).catch(() => ({ data: null }));
      lastLogins[id] = data?.user?.last_sign_in_at || null;
    })
  );

  return NextResponse.json({ lastLogins });
}
