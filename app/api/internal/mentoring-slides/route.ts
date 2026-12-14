import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { deckPdfHtml, renderDeckPdf } from '@/lib/agreements/pdf';

export const maxDuration = 60;

export const dynamic = 'force-dynamic';

// סוכן הליווי האישי (שירן 14.12): מעלה את מצגת השיעור כ-PDF ל-bucket הפרטי 'mentoring' ומצמיד לשיעור
// באזור האישי של התלמיד - בדיוק כמו העלאה ידנית בעמוד הניהול (storage:<path>, נפתח לתלמיד בכתובת חתומה).
// נקרא מ-pg_net עם PG_CRON_SECRET (אין גישה ישירה לאחסון מסביבת העבודה של הסוכן)
export async function POST(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.PG_CRON_SECRET}`) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const { studentId, lessonNumber, pdfBase64, slidesHtml, css } = b as { studentId?: string; lessonNumber?: number; pdfBase64?: string; slidesHtml?: string; css?: string };
  if (!studentId || !/^[0-9a-f-]{36}$/i.test(studentId) || !Number.isInteger(lessonNumber) || (typeof pdfBase64 !== 'string' && typeof slidesHtml !== 'string')) return NextResponse.json({ error: 'bad_input' }, { status: 400 });
  // שתי דרכים: PDF מוכן, או השקפים עצמם (HTML + CSS של מצגת Slides) - והשרת מפיק את ה-PDF
  const buf = typeof slidesHtml === 'string' ? await renderDeckPdf(deckPdfHtml(slidesHtml, css || '')) : Buffer.from(pdfBase64 as string, 'base64');
  if (buf.length < 1000 || buf.length > 15_000_000 || buf.subarray(0, 4).toString() !== '%PDF') return NextResponse.json({ error: 'not_pdf' }, { status: 400 });
  const path = `${studentId}/slides/lesson-${lessonNumber}-${Date.now()}.pdf`;
  const { error } = await supabaseAdmin.storage.from('mentoring').upload(path, buf, { contentType: 'application/pdf' });
  if (error) return NextResponse.json({ error: 'upload_failed', detail: error.message }, { status: 500 });
  const { data: ex } = await supabaseAdmin.from('mentoring_sessions').select('id').eq('student_id', studentId).eq('lesson_number', lessonNumber!).maybeSingle();
  if (ex) await supabaseAdmin.from('mentoring_sessions').update({ slides_url: `storage:${path}` }).eq('id', ex.id);
  return NextResponse.json({ ok: true, path, attached: !!ex });
}
