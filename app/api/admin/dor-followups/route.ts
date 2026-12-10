import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return p?.role === 'admin' ? user : null;
}

// "שיחות עם דור" בלוח (שירן 10.12: "אני מקבלת מיילים בערב עם כל מי שדיבר עם דור... אני רוצה להכניס את זה
// גם לבורד שאני אטפל בזה וזה יהיה מרוכז שם"). כל שיחה שסוכמה (support-bot-notify) ב-7 הימים האחרונים
// ועוד לא סומנה "טיפלתי" - עם התמצית והפתיח המוצע לווטסאפ. השרת לא שולח כלום בווטסאפ.
export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const { data, error } = await supabaseAdmin.from('support_bot_conversations')
    .select('id, contact_name, contact_phone, contact_email, user_type, summary, last_message_at, handled_at')
    .not('summary', 'is', null).neq('user_type', 'admin_test')
    .gte('last_message_at', new Date(Date.now() - 7 * 864e5).toISOString())
    .is('handled_at', null).order('last_message_at', { ascending: false }).limit(30);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ conversations: data || [] });
}

export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const { id } = await request.json().catch(() => ({}));
  if (!id) return NextResponse.json({ error: 'חסר מזהה' }, { status: 400 });
  const { error } = await supabaseAdmin.from('support_bot_conversations').update({ handled_at: new Date().toISOString() }).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
