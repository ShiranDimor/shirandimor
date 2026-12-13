import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

// קישור ההצטרפות לקבוצת הווטסאפ החינמית "מדברים עסקאות" (שירן 13.12.2026): לידים מצטרפים לקבוצה
// בעצמם - למשל מכפתור במסך הסיום של טופס הלידים במטא - במקום שהיא תשלח לכל אחד הודעה פרטית
// (ווטסאפ הגביל אותה על פניות לזרים). כאן רק סופרים לחיצה (funnel_events 'wa_group_click' עם המקור)
// ומעבירים לקישור ההזמנה. שום דבר לא מחובר לווטסאפ - זה קישור הזמנה רגיל.
const GROUP_URL = 'https://chat.whatsapp.com/KTeIptI2rAY0gyBEGpwVrh';
const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|slurp|headless/i;

export async function GET(request: Request) {
  const src = (new URL(request.url).searchParams.get('src') || 'direct').replace(/[^\w-]/g, '').slice(0, 40) || 'direct';
  const ua = request.headers.get('user-agent') || '';
  if (!BOT.test(ua)) {
    try {
      await supabaseAdmin.from('funnel_events').insert({ event_name: 'wa_group_click', source: src });
    } catch {}
  }
  return NextResponse.redirect(GROUP_URL, 302);
}
