import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { buildPersonalOutreachEmail } from '@/lib/tradingPlan/emailContent';

export const dynamic = 'force-dynamic';

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return p?.role === 'admin' ? user : null;
}

async function loadRow(id: string) {
  const { data } = await supabaseAdmin.from('trading_plan_responses').select('*').eq('id', id).maybeSingle();
  return data;
}

// GET - תצוגה מקדימה של המייל האישי (נושא + HTML) לפני ששירן שולחת. כפתור "מייל אישי" בעמוד הלידים.
export async function GET(request: Request, { params }: { params: { id: string } }) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const row = await loadRow(params.id);
  if (!row) return NextResponse.json({ error: 'רשומה לא נמצאה' }, { status: 404 });
  if (!row.email) return NextResponse.json({ error: 'אין מייל לליד הזה' }, { status: 400 });
  const { subject, html } = buildPersonalOutreachEmail(row);
  return NextResponse.json({ to: row.email, subject, html, sentAt: row.personal_email_sent_at || null });
}

// POST - שליחה בפועל (רק אחרי ששירן ראתה את התצוגה ולחצה "שליחה"). נשלח בשם שירן, התשובה חוזרת אליה.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const row = await loadRow(params.id);
  if (!row) return NextResponse.json({ error: 'רשומה לא נמצאה' }, { status: 404 });
  if (!row.email) return NextResponse.json({ error: 'אין מייל לליד הזה' }, { status: 400 });
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'חסר מפתח שליחת מיילים' }, { status: 500 });

  const { subject, html } = buildPersonalOutreachEmail(row);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ from: 'שירן דימור <noreply@shirandimor.com>', to: row.email, subject, html, reply_to: 'shiran@shirandimor.com' }),
  });
  if (!res.ok) {
    console.error('מייל אישי לליד נכשל', row.id, await res.text());
    return NextResponse.json({ error: 'השליחה נכשלה' }, { status: 502 });
  }
  const sentAt = new Date().toISOString();
  await supabaseAdmin.from('trading_plan_responses').update({ personal_email_sent_at: sentAt }).eq('id', row.id);
  return NextResponse.json({ ok: true, sentAt });
}
