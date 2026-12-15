import { NextResponse } from 'next/server';
import { runGroupClosedEmail } from '@/lib/groupClosedEmail';

export const maxDuration = 300;

// מייל "הקבוצה נסגרה" (שירן 15.12.2026) - מנה יומית עד שכולם קיבלו. ר' lib/groupClosedEmail.ts.
// ?dry=1 - רק ספירה, בלי שליחה.
export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const dry = new URL(request.url).searchParams.get('dry') === '1';
  try {
    return NextResponse.json({ ok: true, ...(await runGroupClosedEmail({ dryRun: dry })) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
