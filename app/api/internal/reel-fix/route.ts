import { NextResponse } from 'next/server';
import { verifyGithubOidc } from '@/lib/githubOidc';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// תיקון פתיחה תקועה ברילסים מתוזמנים (שירן 13.12: "הסרטונים שעולים תקועים בשניות הראשונות").
// ה-workflow reel-fix.yml מוריד כל רילס, מריץ scripts/reels/motion_open.py + check.py, מעלה את הקובץ המתוקן
// ישירות לאחסון (קישור העלאה חתום - הקובץ גדול מדי לשרת) ומעדכן כאן. רילס שלא עבר את הבדיקה חוזר לטיוטה.
const BUCKET = 'marketing-media';

export async function POST(request: Request) {
  const auth = await verifyGithubOidc(request, 'reel-fix.yml');
  if (!auth.ok) return NextResponse.json({ error: 'unauthorized', reason: auth.reason }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const id = String(b?.id || '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: 'bad_id' }, { status: 400 });
  const { data: post } = await supabaseAdmin.from('marketing_posts').select('id, content_type, status, video_url, video_check, published_at, ig_published_at').eq('id', id).maybeSingle();
  if (!post || !['reel', 'story'].includes(post.content_type) || !post.video_url) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  if (post.published_at || post.ig_published_at) return NextResponse.json({ error: 'already_published' }, { status: 409 });

  if (b.action === 'get') return NextResponse.json({ video_url: post.video_url, video_check: post.video_check, content_type: post.content_type });

  if (b.action === 'upload_url') {
    const path = `reels/${id}-m${Date.now()}.mp4`;
    const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) return NextResponse.json({ error: 'sign_failed' }, { status: 500 });
    return NextResponse.json({ path, signedUrl: data.signedUrl });
  }

  if (b.action === 'finalize') {
    const path = String(b.path || '');
    const check = b.check && typeof b.check === 'object' ? b.check : null;
    if (!path.startsWith(`reels/${id}-m`) || !check) return NextResponse.json({ error: 'bad_body' }, { status: 400 });
    const now = new Date().toISOString();
    const prev = (post.video_check && typeof post.video_check === 'object') ? post.video_check as Record<string, unknown> : {};
    if (!check.pass) {
      await supabaseAdmin.from('marketing_posts').update({ status: 'draft', video_checked_at: null, publish_error: `לא עלה: אחרי תיקון הפתיחה עדיין נכשל בבדיקה - ${(check.fails || []).join('; ')}`.slice(0, 500), updated_at: now }).eq('id', id);
      return NextResponse.json({ ok: true, status: 'draft' });
    }
    const url = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    const video_check = { ...prev, ...check, file: prev.file ?? check.file, start_fix: '13.12: פתיחה בתנועה (motion_open.py) - בלי שום רגע קפוא ב-2.5 השניות הראשונות; נבדק על הקובץ הסופי' };
    await supabaseAdmin.from('marketing_posts').update({ video_url: url, video_check, video_checked_at: now, ig_container_id: null, updated_at: now }).eq('id', id);
    return NextResponse.json({ ok: true, url });
  }
  return NextResponse.json({ error: 'bad_action' }, { status: 400 });
}
