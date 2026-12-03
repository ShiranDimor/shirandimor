import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

// POST - נקרא מה-Service Worker כשמנוי לוחץ על התראה (סוכן השימור: מי פותח, לא רק מקבל).
// בלי אימות, כמו /api/push/receipt - רק מסמן clicked_at על אישור קבלה שכבר קיים
export async function POST(request: Request) {
  const { logId, endpoint } = await request.json().catch(() => ({}));
  if (!logId || !endpoint || typeof endpoint !== 'string') return NextResponse.json({ ok: false }, { status: 400 });
  const { data: sub } = await supabaseAdmin.from('push_subscriptions').select('id').eq('endpoint', endpoint).maybeSingle();
  if (!sub) return NextResponse.json({ ok: true, recorded: false });
  await supabaseAdmin.from('notification_receipts')
    .upsert({ notification_log_id: logId, push_subscription_id: sub.id, clicked_at: new Date().toISOString() }, { onConflict: 'notification_log_id,push_subscription_id' });
  return NextResponse.json({ ok: true, recorded: true });
}
