import { NextResponse } from 'next/server';
import { signupFreeEmail } from '@/lib/freeAlerts';
import { addEmailLeadToMonday } from '@/lib/mondayEmailLead';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// הרשמה לעדכונים החינמיים במייל (שירן 14.12) - שדה מייל אחד, בלי להתקין כלום
const recent = new Map<string, number>();
export async function POST(request: Request) {
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'x';
  const now = Date.now();
  if ((recent.get(ip) || 0) > now - 3000) return NextResponse.json({ error: 'רגע, כבר נשלח' }, { status: 429 });
  recent.set(ip, now);
  const b = await request.json().catch(() => ({}));
  const name = typeof b.name === 'string' ? b.name.trim().slice(0, 60) : undefined;
  const source = typeof b.source === 'string' ? b.source.slice(0, 60) : undefined;
  // 18.12 (שירן: "ליד חייב להשאיר נייד"): נייד חובה גם בשרת, לא רק בטופס - אחרת דפים ישנים/מטמון
  // הכניסו לידים עם מייל בלבד. חריג: מנוי פעיל (מחובר, לפי המייל) לא צריך נייד
  const digits = String(b.phone || '').replace(/\D/g, '');
  if (!/^05\d{8}$/.test(digits)) {
    const em = String(b.email || '').trim().toLowerCase();
    const { data: mem } = await supabaseAdmin.from('profiles').select('id').ilike('email', em).eq('subscription_status', 'active').limit(1);
    if (!mem?.length) return NextResponse.json({ error: 'צריך גם מספר נייד תקין (10 ספרות, לדוגמה 0501234567)' }, { status: 400 });
  }
  const r = await signupFreeEmail(String(b.email || ''), name || undefined, source);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  // גם למאנדיי (לידים חדשים) - בלי לעכב את התשובה אם מאנדיי איטי/נופל
  // כשהשאירו גם נייד - הכרטיס נוצר דרך /api/lead (עם הנייד והמייל), כאן לא פותחים כרטיס נוסף (16.12: נוצרו כפולים)
  if (!b.withPhone) await addEmailLeadToMonday(String(b.email || ''), name || undefined, source).catch((e) => console.error('alerts/email: מאנדיי נכשל', e));
  return NextResponse.json({ ok: true });
}
