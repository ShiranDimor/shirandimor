import { supabaseAdmin } from '@/lib/instantLogin';
import { getAccessToken } from '@/lib/googleCalendar';

// תוכנית הצמיחה 14.12 (מהלך 6): כל רילס שכבר פורסם באינסטגרם עולה גם כ-YouTube Short ציבורי לערוץ של שירן -
// אותו חיבור Google שמעלה את השיעורים (youtube.upload). רץ מתוך cron הפרסום, רילס אחד בכל סבב.
// רק רילסים שפורסמו מ-SHORTS_START והלאה (לא מעלים את כל הארכיון אחורה). רילס שנכשל פעמיים - לא מנסים שוב.
export const SHORTS_START = '2026-12-15T00:00:00Z';
const MAX_ATTEMPTS = 2;

function shortTitle(hook: string | null, topic: string | null): string {
  const base = (hook || topic || 'מסחר אחראי במניות').replace(/^.*·\s*/, '').replace(/\s+/g, ' ').trim();
  const suffix = ' #shorts';
  return (base.length > 90 ? base.slice(0, 89).trim() + '…' : base) + suffix;
}

function shortDescription(caption: string | null): string {
  // הכיתוב מאינסטגרם בלי שורות "כתבו בא לי בתגובה" (אין מענה אוטומטי ביוטיוב), ובסוף הלינק לאתר
  const lines = (caption || '')
    .split('\n')
    .filter((l) => !/בא לי|כנסו ללינק|shirandimor\.com/i.test(l));
  const body = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return `${body}\n\nהחודש הראשון בקהילה ב-₪1 (עד 31.12):\nhttps://shirandimor.com/subscribe?src=yt_shorts\n\n#shorts #מסחר #מניות`.trim();
}

export async function uploadNextShort(): Promise<{ id: string; youtubeId?: string; error?: string } | null> {
  const { data: rows } = await supabaseAdmin
    .from('marketing_posts')
    .select('id, hook, topic, caption, video_url, youtube_short_attempts')
    .eq('content_type', 'reel')
    .eq('status', 'published')
    .not('video_url', 'is', null)
    .not('ig_post_id', 'is', null)
    .is('youtube_short_id', null)
    .gte('published_at', SHORTS_START)
    .lt('youtube_short_attempts', MAX_ATTEMPTS)
    .order('published_at', { ascending: true })
    .limit(1);
  const post = rows?.[0];
  if (!post) return null;

  const fail = async (error: string) => {
    await supabaseAdmin
      .from('marketing_posts')
      .update({ youtube_short_attempts: (post.youtube_short_attempts || 0) + 1, youtube_short_error: error.slice(0, 500) })
      .eq('id', post.id);
    return { id: post.id, error };
  };

  try {
    const token = await getAccessToken();
    if (!token) return fail('אין חיבור פעיל ל-Google/יוטיוב');
    const video = await fetch(post.video_url as string);
    if (!video.ok) return fail(`הורדת הסרטון נכשלה (${video.status})`);
    const bytes = Buffer.from(await video.arrayBuffer());

    const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'video/mp4',
        'X-Upload-Content-Length': String(bytes.length),
      },
      body: JSON.stringify({
        snippet: { title: shortTitle(post.hook, post.topic), description: shortDescription(post.caption), categoryId: '27', defaultLanguage: 'he', defaultAudioLanguage: 'he' },
        status: { privacyStatus: 'public', selfDeclaredMadeForKids: false },
      }),
    });
    const location = init.headers.get('location');
    if (!init.ok || !location) return fail(`פתיחת העלאה ליוטיוב נכשלה (${init.status}) ${(await init.text().catch(() => '')).slice(0, 200)}`);

    const put = await fetch(location, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(bytes.length) }, body: bytes });
    const data = await put.json().catch(() => ({}));
    if (!put.ok || !data.id) return fail(`העלאה ליוטיוב נכשלה (${put.status}) ${JSON.stringify(data).slice(0, 200)}`);

    await supabaseAdmin
      .from('marketing_posts')
      .update({ youtube_short_id: data.id, youtube_short_at: new Date().toISOString(), youtube_short_error: null })
      .eq('id', post.id);
    return { id: post.id, youtubeId: data.id };
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'שגיאה לא ידועה');
  }
}
