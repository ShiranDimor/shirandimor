import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { winbackRecipients, winbackHtml, runWinbackEmail, WINBACK_SUBJECT } from '@/lib/winbackEmail';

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
  try {
    const { totalInGroups, recipients, perGroup, skipped, removedList } = await winbackRecipients();
    const { count: sentBefore } = await supabaseAdmin.from('winback_email_sends').select('email', { count: 'exact', head: true });
    return NextResponse.json({ subject: WINBACK_SUBJECT, html: winbackHtml('preview@example.com', 'שירן'), totalInGroups, perGroup, skipped, sentBefore: sentBefore || 0, removedList, recipients: recipients.map((r) => ({ email: r.email, first: r.first, group: r.group, fixedFrom: r.fixedFrom })) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  try {
    if (body.test) return NextResponse.json(await runWinbackEmail({ dryRun: false, onlyEmail: admin.adminEmail || 'shiran@shirandimor.com' }));
    if (body.send) {
      const { recipients } = await winbackRecipients();
      if (recipients.length !== Number(body.expected)) {
        return NextResponse.json({ error: `הרשימה השתנתה מאז שנטענה (${body.expected} → ${recipients.length}). רענני את העמוד ובדקי שוב.` }, { status: 409 });
      }
      return NextResponse.json(await runWinbackEmail({ dryRun: false }));
    }
    return NextResponse.json({ error: 'בקשה לא מוכרת' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
