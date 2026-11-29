import { NextResponse } from 'next/server';
import { recordPaymentAttempt } from '@/lib/paymentAbandon';

// לחיצה על "המשך לתשלום" בלי שם ונייד (מי שהגיע/ה מטופס הלידים בפייסבוק ועובר/ת ישר ל-Grow).
// מי שמילא/ה שם ונייד נרשם/ת דרך /api/lead. ר' lib/paymentAbandon.ts
export async function POST(request: Request) {
  const { source } = await request.json().catch(() => ({}));
  await recordPaymentAttempt(null, null, typeof source === 'string' ? source : null).catch(() => {});
  return NextResponse.json({ ok: true });
}
