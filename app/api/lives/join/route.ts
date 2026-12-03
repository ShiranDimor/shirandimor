import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

// כניסה ללייב דרך האתר (/join/<id>) - כדי שנדע מי באמת הגיע (מסלול החודש הראשון).
// הלינק לגוגל מיט חוזר רק בחלון של שעה לפני ועד 4 שעות אחרי תחילת הלייב - בדיוק מה שכבר נשלח
// בהתראה לכל המנויים, כך שלא נחשף כלום חדש. מחוץ לחלון - חוזרים לעמוד הלייבים
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ url: null });
  const { data: live } = await supabaseAdmin.from('lives').select('join_info, scheduled_at, published').eq('id', id).maybeSingle();
  if (!live?.published || !live.join_info) return NextResponse.json({ url: null });
  const start = new Date(live.scheduled_at).getTime();
  const now = Date.now();
  if (now < start - 3600e3 || now > start + 4 * 3600e3) return NextResponse.json({ url: null });
  const m = String(live.join_info).match(/https:\/\/\S+/);
  return NextResponse.json({ url: m ? m[0] : null });
}
