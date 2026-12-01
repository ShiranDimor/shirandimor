import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { sendPushToUsers } from '@/lib/webPush';
import { EXIT_REASON_LABEL } from '@/lib/exitReasons';

export const dynamic = 'force-dynamic';

// דף "הפסקת המנוי" (/leaving). הביטול עצמו נעשה ע"י שירן ב-Grow (החלטה שלה) - כאן רק:
// שומרים את הסיבה (exit_feedback), ומעבירים לשירן ללוח הבקרה את מה שהמנוי/ה בחר/ה:
// cancel = בקשת ביטול · offer_200 = נשאר/ת בחודש אחד ב-₪200 · talk_first = רוצה לדבר לפני
// feedback_only = מי שכבר עזב/ה ועונה על "מה היה חסר" (מרצף ההחזרה)
const CHOICES = ['cancel', 'offer_200', 'talk_first', 'feedback_only'];

export async function POST(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'צריך להתחבר' }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const reason = String(body?.reason || '');
  const choice = String(body?.choice || '');
  if (!EXIT_REASON_LABEL[reason] || !CHOICES.includes(choice)) return NextResponse.json({ error: 'בקשה לא תקינה' }, { status: 400 });
  const detail = body?.detail ? String(body.detail).slice(0, 1500) : null;

  const { data: profile } = await supabaseAdmin.from('profiles').select('full_name, phone, subscription_status').eq('id', user.id).maybeSingle();
  const wasActive = profile?.subscription_status === 'active';
  const name = profile?.full_name || user.email || 'מנוי/ה';

  await supabaseAdmin.from('exit_feedback').insert({
    user_id: user.id, full_name: profile?.full_name || null, phone: profile?.phone || null,
    reason, detail, choice: wasActive ? choice : 'feedback_only', was_active: wasActive,
  });

  if (wasActive && choice !== 'feedback_only') {
    const reasonText = `${EXIT_REASON_LABEL[reason]}${detail ? ` - "${detail}"` : ''}`;
    const item =
      choice === 'offer_200'
        ? { kind: 'retention_offer', title: 'נשאר/ת בחודש ב-₪200 במקום לבטל', priority: 15, detail: `לעדכן ב-Grow את החיוב הבא ל-₪200 (חד-פעמי). סיבה: ${reasonText}` }
        : choice === 'talk_first'
          ? { kind: 'talk_first', title: 'שוקל/ת לעזוב - ביקש/ה לדבר איתך קודם', priority: 18, detail: `סיבה: ${reasonText}` }
          : { kind: 'cancel_request', title: 'בקשת ביטול מהאתר', priority: 20, detail: `לבטל ב-Grow ולהוציא מקבוצת הסוחרים במאנדיי. סיבה: ${reasonText}` };
    await supabaseAdmin.from('board_items').insert({ ...item, person_name: name, person_phone: profile?.phone || null, link: '/admin/subscribers', source: 'site_leaving_page' });
    try {
      const { data: admins } = await supabaseAdmin.from('profiles').select('id').eq('role', 'admin');
      const title = choice === 'offer_200' ? '💰 נשאר/ת בזכות ₪200' : choice === 'talk_first' ? '🗣️ מנוי/ה רוצה לדבר לפני שעוזב/ת' : '🚪 בקשת ביטול מהאתר';
      await sendPushToUsers((admins || []).map((a) => a.id), { title, body: `${name} · ${EXIT_REASON_LABEL[reason]}`, url: '/admin' });
    } catch { /* לא חוסם */ }
  }
  return NextResponse.json({ ok: true, wasActive });
}
