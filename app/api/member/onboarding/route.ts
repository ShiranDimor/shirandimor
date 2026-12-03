import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

// כרטיס "הצעדים הראשונים שלך" (מסלול החודש הראשון, שירן 3.12) - מה המנוי כבר עשה ומה הצעד הבא.
// מוצג רק למנוי פעיל ב-30 הימים הראשונים. בלי ימים/איחורים - אלה רק אצל שירן בלוח
export async function GET(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!token) return NextResponse.json({ show: false });
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return NextResponse.json({ show: false });

  const { data: s } = await supabaseAdmin.from('onboarding_status')
    .select('full_name, day_n, push_done, lesson_done, live_done, journal_done, portfolio_done')
    .eq('id', user.id).maybeSingle();
  if (!s || s.day_n > 30) return NextResponse.json({ show: false });

  const [lessonRes, liveRes] = await Promise.all([
    supabaseAdmin.from('lessons').select('id, title').eq('published', true).eq('category', 'איך תכלס מתחילים?')
      .order('sort_order', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true }).limit(1).maybeSingle(),
    supabaseAdmin.from('lives').select('id, title, scheduled_at').eq('published', true).gt('scheduled_at', new Date(Date.now() - 3 * 3600e3).toISOString())
      .order('scheduled_at', { ascending: true }).limit(1).maybeSingle(),
  ]);

  return NextResponse.json({
    show: true,
    firstName: String(s.full_name || '').trim().split(/\s+/)[0] || '',
    isNew: s.day_n <= 3,
    steps: { push: s.push_done, lesson: s.lesson_done, live: s.live_done, journal: s.journal_done, portfolio: s.portfolio_done },
    firstLesson: lessonRes.data ? { id: lessonRes.data.id, title: lessonRes.data.title } : null,
    nextLive: liveRes.data ? { id: liveRes.data.id, title: liveRes.data.title, scheduledAt: liveRes.data.scheduled_at } : null,
  });
}
