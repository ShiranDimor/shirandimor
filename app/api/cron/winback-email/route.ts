import { NextResponse } from 'next/server';
import { runWinbackEmail, winbackHtml } from '@/lib/winbackEmail';

export const maxDuration = 300;

// מייל חד-פעמי "חוזרים / מצטרפים" לשלוש קבוצות במאנדיי - ר' lib/winbackEmail.ts.
// ?dry=1 - רק ספירה. ?preview=1 - ה-HTML. ?test=<מייל> - מייל בדיקה אחד. שליחה אמיתית - רק מ-/admin/email-campaign.
export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const url = new URL(request.url);
  if (url.searchParams.get('preview') === '1') return new Response(winbackHtml('preview@example.com', 'שירן'), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  const test = url.searchParams.get('test') || undefined;
  // שליחה אמיתית לכולם - רק מהכפתור של שירן בעמוד /admin/email-campaign, לא מכאן
  const send = false;
  try {
    return NextResponse.json({ ok: true, ...(await runWinbackEmail({ dryRun: !send && !test, onlyEmail: test, list: url.searchParams.get('list') === '1' })) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
