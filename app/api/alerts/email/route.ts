import { NextResponse } from 'next/server';
import { signupFreeEmail } from '@/lib/freeAlerts';
import { addEmailLeadToMonday } from '@/lib/mondayEmailLead';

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
  const r = await signupFreeEmail(String(b.email || ''), name || undefined, source);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  // גם למאנדיי (לידים חדשים) - בלי לעכב את התשובה אם מאנדיי איטי/נופל
  // כשהשאירו גם נייד - הכרטיס נוצר דרך /api/lead (עם הנייד והמייל), כאן לא פותחים כרטיס נוסף (16.12: נוצרו כפולים)
  if (!b.withPhone) await addEmailLeadToMonday(String(b.email || ''), name || undefined, source).catch((e) => console.error('alerts/email: מאנדיי נכשל', e));
  return NextResponse.json({ ok: true });
}
