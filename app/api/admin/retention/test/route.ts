import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendRetentionMessage, RETENTION_TEMPLATES, type RetentionKind } from '@/lib/retentionMessages';

// "לשלוח ניסיון אליי" - שירן רואה בדיוק מה מנוי יקבל (התראה + הודעה בעמוד הבית), נשלח רק אליה
export async function POST(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  if (p?.role !== 'admin') return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const { kind } = await request.json().catch(() => ({}));
  if (!(kind in RETENTION_TEMPLATES)) return NextResponse.json({ error: 'סוג הודעה לא מוכר' }, { status: 400 });
  const r = await sendRetentionMessage(user.id, kind as RetentionKind, { test: true });
  return NextResponse.json(r);
}
