import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { winbackRecipients, winbackHtml, runWinbackEmail, WINBACK_SUBJECT } from '@/lib/winbackEmail';
import { deliveryStatus } from '@/lib/emailDelivery';
import { runGroupClosedEmail } from '@/lib/groupClosedEmail';
import { seriesStatus, seriesHtml, sendSeriesStep, SERIES, campaignBudgetLeft } from '@/lib/emailSeries';

export const maxDuration = 300;

// עמוד "קמפיין מיילים" באדמין (app/admin/email-campaign): שירן רואה את המייל ואת כל הנמענים,
// שולחת לעצמה בדיקה, ושולחת לכולם רק בלחיצה שלה (עם המספר שראתה - אם הרשימה השתנתה, לא נשלח).
async function requireAdmin(request: Request) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return null;
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: profile } = await supabaseAdmin.from('profiles').select('role, email').eq('id', user.id).single();
  return profile?.role === 'admin' ? { ...user, adminEmail: profile.email || user.email } : null;
}

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const url = new URL(request.url);
  if (url.searchParams.get('delivery')) {
    try { return NextResponse.json(await deliveryStatus(url.searchParams.get('delivery') || 'winback')); }
    catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
  }
  // טעינה מהירה של סדרת המיילים בלבד (בלי לחכות לרשימות ממאנדיי) - כדי שהמיילים לאישור יופיעו מיד
  if (url.searchParams.get('only') === 'series') {
    const series = (await seriesStatus()).map((s) => ({ id: s.id, sendOn: s.sendOn, subject: s.subject, approvedAt: s.approvedAt, sentCount: s.sentCount, html: seriesHtml(s, 'preview@example.com', 'שירן') }));
    return NextResponse.json({ series, budgetLeft: await campaignBudgetLeft() });
  }
  try {
    const { totalInGroups, recipients, perGroup, skipped, removedList } = await winbackRecipients();
    const { count: sentBefore } = await supabaseAdmin.from('winback_email_sends').select('email', { count: 'exact', head: true });
    const series = (await seriesStatus()).map((s) => ({ id: s.id, sendOn: s.sendOn, subject: s.subject, approvedAt: s.approvedAt, sentCount: s.sentCount, html: seriesHtml(s, 'preview@example.com', 'שירן') }));
    const budgetLeft = await campaignBudgetLeft();
    return NextResponse.json({ series, budgetLeft, subject: WINBACK_SUBJECT, html: winbackHtml('preview@example.com', 'שירן'), totalInGroups, perGroup, skipped, sentBefore: sentBefore || 0, removedList, recipients: recipients.map((r) => ({ email: r.email, first: r.first, group: r.group, fixedFrom: r.fixedFrom })) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  try {
    // מייל "הקבוצה נסגרה" (15.12) - מנה עכשיו בלחיצה של שירן (אותה רשימה ואותם סינונים כמו המנה היומית)
    if (body.groupClosed) return NextResponse.json(await runGroupClosedEmail());
    if (body.test) return NextResponse.json(await runWinbackEmail({ dryRun: false, onlyEmail: admin.adminEmail || 'shiran@shirandimor.com' }));
    if (body.send) {
      const { recipients } = await winbackRecipients();
      if (recipients.length !== Number(body.expected)) {
        return NextResponse.json({ error: `הרשימה השתנתה מאז שנטענה (${body.expected} → ${recipients.length}). רענני את העמוד ובדקי שוב.` }, { status: 409 });
      }
      // האישור של שירן = הרשימה הזו. מה שלא נכנס היום (מכסה) - הסוכן משלים מחר רק מתוכה
      await supabaseAdmin.from('winback_email_approved').upsert(recipients.map((r) => ({ email: r.email })), { onConflict: 'email', ignoreDuplicates: true });
      return NextResponse.json(await runWinbackEmail({ dryRun: false, limit: await campaignBudgetLeft() }));
    }
    if (body.approveSeries) {
      if (!SERIES.some((s) => s.id === body.approveSeries)) return NextResponse.json({ error: 'מייל לא קיים' }, { status: 400 });
      if (body.approved) await supabaseAdmin.from('email_series_approvals').upsert({ step_id: body.approveSeries, approved_at: new Date().toISOString() }, { onConflict: 'step_id' });
      else await supabaseAdmin.from('email_series_approvals').delete().eq('step_id', body.approveSeries);
      return NextResponse.json({ ok: true });
    }
    if (body.testSeries) {
      const step = SERIES.find((s) => s.id === body.testSeries);
      if (!step) return NextResponse.json({ error: 'מייל לא קיים' }, { status: 400 });
      return NextResponse.json(await sendSeriesStep(step, { onlyEmail: admin.adminEmail || 'shiran@shirandimor.com' }));
    }
    return NextResponse.json({ error: 'בקשה לא מוכרת' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
