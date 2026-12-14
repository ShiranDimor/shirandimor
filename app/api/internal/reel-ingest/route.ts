import { NextResponse } from 'next/server';
import { verifyGithubOidc } from '@/lib/githubOidc';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// הכנסת רילסים חדשים לסטודיו כטיוטה (שירן 14.12: "תעלה את הכל לסטודיו... אני רוצה לעבור על הכל ולאשר").
// ה-workflow reel-ingest.yml לוקח רילס שנבנה (reel-build) ועבר check.py, מעלה אותו ישירות לאחסון בקישור חתום,
// ויוצר כאן שורה ב-marketing_posts בסטטוס draft עם scheduled_at מוצע. שום דבר לא מתפרסם בלי אישור שלה בסטודיו.
const BUCKET = 'marketing-media';

export async function POST(request: Request) {
  const auth = await verifyGithubOidc(request, 'reel-ingest.yml');
  if (!auth.ok) return NextResponse.json({ error: 'unauthorized', reason: auth.reason }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const slug = String(b?.slug || '');
  if (!/^[a-z0-9_]{3,60}$/.test(slug)) return NextResponse.json({ error: 'bad_slug' }, { status: 400 });

  if (b.action === 'upload_url') {
    const path = `reels/new-${slug}-${Date.now()}.mp4`;
    const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) return NextResponse.json({ error: 'sign_failed' }, { status: 500 });
    return NextResponse.json({ path, signedUrl: data.signedUrl });
  }

  if (b.action === 'create') {
    const path = String(b.path || '');
    const check = b.check && typeof b.check === 'object' ? b.check : null;
    if (!path.startsWith(`reels/new-${slug}-`) || !check || !check.pass) return NextResponse.json({ error: 'bad_body_or_failed_check' }, { status: 400 });
    const caption = String(b.caption || '').slice(0, 2200);
    const hook = String(b.hook || '').slice(0, 200);
    const sched = b.scheduled_at ? new Date(String(b.scheduled_at)) : null;
    if (!caption || !hook || !sched || isNaN(sched.getTime())) return NextResponse.json({ error: 'missing_fields' }, { status: 400 });
    const { data: dup } = await supabaseAdmin.from('marketing_posts').select('id').eq('source_id', `reel:${slug}`).maybeSingle();
    if (dup) return NextResponse.json({ ok: true, id: dup.id, duplicate: true });
    const url = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    const now = new Date().toISOString();
    const { data, error } = await supabaseAdmin.from('marketing_posts').insert({
      platform: 'both', content_type: 'reel', status: 'draft', source_type: 'manual', source_id: `reel:${slug}`,
      topic: String(b.topic || hook).slice(0, 300), hook, caption, hashtags: '', cta_path: '/subscribe', visual_idea: '',
      scheduled_at: sched.toISOString(), video_url: url, video_check: { ...check, file: `${slug}.mp4` }, video_checked_at: now,
    }).select('id').single();
    if (error) return NextResponse.json({ error: 'insert_failed', detail: error.message }, { status: 500 });
    // שירן 14.12: "למה סוכן הרילסים עוד לא רץ?" - כל רילס שנכנס לסטודיו מדווח ללוח
    await supabaseAdmin.from('agent_runs').insert({ agent_key: 'live_reels', status: 'ok', needs_shiran: false,
      summary: `רילס חדש בסטודיו לאישור: "${hook.slice(0, 80)}" - עבר את כל הבדיקות (שוטף, בלי משתתפים, בלי מספר חשבון)` });
    return NextResponse.json({ ok: true, id: data.id });
  }
  return NextResponse.json({ error: 'bad_action' }, { status: 400 });
}
