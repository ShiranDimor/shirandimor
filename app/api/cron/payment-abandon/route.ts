import { NextResponse } from 'next/server';
import { runPaymentAbandonCheck } from '@/lib/paymentAbandon';

// נקרא כל 15 דק' דרך pg_cron - ר' lib/paymentAbandon.ts
export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const results = await runPaymentAbandonCheck();
  return NextResponse.json({ ok: true, results });
}
