import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { getPublishedVideoUrls } from '@/lib/metaPublish';

export const dynamic = 'force-dynamic';

// אבחון רילסים (16.12): לפוסט מ-marketing_posts מחזיר את כתובת הסרטון כפי שמטא מגישה אחרי העיבוד
export async function GET(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'אין הרשאה' }, { status: 401 });
  const { data: prof } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  if (prof?.role !== 'admin') return NextResponse.json({ error: 'אין הרשאה' }, { status: 403 });
  const id = new URL(request.url).searchParams.get('post');
  if (!id) return NextResponse.json({ error: 'חסר post' }, { status: 400 });
  const { data: row } = await supabaseAdmin.from('marketing_posts').select('ig_post_id, external_post_id, video_url').eq('id', id).maybeSingle();
  if (!row) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  try {
    const urls = await getPublishedVideoUrls({ igMediaId: row.ig_post_id, fbVideoId: row.external_post_id });
    return NextResponse.json({ ...urls, original: row.video_url });
  } catch (e) {
    return NextResponse.json({ error: String(e instanceof Error ? e.message : e) }, { status: 500 });
  }
}
