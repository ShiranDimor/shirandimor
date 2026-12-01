import { NextResponse } from 'next/server';
import { verifyGithubOidc } from '@/lib/githubOidc';
import { supabaseAdmin } from '@/lib/instantLogin';
import { runNewLessonAnnouncementForLesson } from '@/lib/automations';
import { sendPushToUsers } from '@/lib/webPush';

export const dynamic = 'force-dynamic';

// אחרי שה-workflow ערך והעלה הקלטת לייב ליוטיוב (לא-רשום) - יוצרים שיעור בספרייה, מפורסם, בקטגוריה
// הנכונה, ומפעילים את אוטומציית "הודעה על שיעור חדש" (עם פרסום אוטומטי, כמו שהגדירה שירן). שירן, 1.12:
// "כל הקלטה צריך לערוך ולעלות לספרייה ולשייך למקום הנכון ואחר כך האוטומציה לשליחת עדכון באתר"
export async function POST(request: Request) {
  const auth = await verifyGithubOidc(request);
  if (!auth.ok) return NextResponse.json({ error: 'unauthorized', reason: auth.reason }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const { title, category, tier, videoId, description, durationMinutes, sourceFileId, thumbnailBase64 } = body as Record<string, unknown>;
  if (typeof title !== 'string' || !title.trim() || typeof videoId !== 'string' || !/^[\w-]{6,20}$/.test(videoId)) {
    return NextResponse.json({ error: 'bad_input' }, { status: 400 });
  }

  // מגן כפילות: אותו סרטון (או אותה כותרת) כבר בספרייה - לא יוצרים שוב
  const { data: existing } = await supabaseAdmin.from('lessons').select('id').or(`video_id.eq.${videoId},title.eq.${title.trim()}`).limit(1).maybeSingle();
  if (existing) return NextResponse.json({ ok: true, lessonId: existing.id, duplicate: true });

  const { data, error } = await supabaseAdmin
    .from('lessons')
    .insert({
      title: title.trim(),
      description: typeof description === 'string' && description.trim() ? description.trim() : null,
      category: typeof category === 'string' && category ? category : 'הקלטות מפגשי מסחר בזמן אמת',
      tier: tier === 'public' || tier === 'registered' ? tier : 'subscriber',
      video_provider: 'youtube',
      video_id: videoId,
      duration_minutes: typeof durationMinutes === 'number' ? Math.round(durationMinutes) : null,
      published: true,
      sort_order: 0,
    })
    .select('id')
    .single();
  if (error || !data) {
    console.error('lesson-publish: שמירת השיעור נכשלה', error, sourceFileId);
    return NextResponse.json({ error: 'save_failed' }, { status: 500 });
  }

  // תמונה ממוזערת מתוך ההקלטה (יוטיוב מציג אפור בדקות הראשונות עד שהעיבוד מסתיים - שירן, 1.12)
  if (typeof thumbnailBase64 === 'string' && thumbnailBase64.length > 1000 && thumbnailBase64.length < 2_000_000) {
    const path = `lesson-thumbs/${data.id}.jpg`;
    const { error: upErr } = await supabaseAdmin.storage.from('marketing-media').upload(path, Buffer.from(thumbnailBase64, 'base64'), { contentType: 'image/jpeg', upsert: true });
    if (!upErr) {
      const { data: pub } = supabaseAdmin.storage.from('marketing-media').getPublicUrl(path);
      await supabaseAdmin.from('lessons').update({ thumbnail_url: pub.publicUrl }).eq('id', data.id);
    }
  }

  const announce = await runNewLessonAnnouncementForLesson(data.id).catch((e) => ({ drafted: false, reason: String(e) }));

  // עדכון קצר לשירן (אדמין) שההקלטה עלתה לספרייה
  const { data: admins } = await supabaseAdmin.from('profiles').select('id').eq('role', 'admin');
  await sendPushToUsers((admins || []).map((a) => a.id), { title: '🎬 הקלטה עלתה לספרייה', body: title.trim(), url: `/lessons/${data.id}` }).catch(() => {});

  return NextResponse.json({ ok: true, lessonId: data.id, announce });
}
