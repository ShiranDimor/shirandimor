import { isShabbatNow } from '@/lib/quietHours';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { MAX_PUBLISH_ATTEMPTS, ensureVideoUploaded, publishMarketingPost, renderSlidesIfNeeded } from '@/lib/marketingPublisher';
import { uploadNextShort } from '@/lib/youtubeShorts';

export const maxDuration = 60;

// נקרא כל 15 דקות דרך pg_cron+pg_net ב-Supabase (כמו send-scheduled-announcements - קרון של
// Vercel ב-Hobby רץ רק פעם ביום). שני תפקידים:
// 1. פרסום: פוסטים ששירן אישרה ותזמנה (status = 'scheduled') ושזמנם הגיע. טיוטות ופוסטים
//    "מאושרים" בלי תזמון לא נוגעים בהם. פוסט שנכשל 3 פעמים נעצר ומחכה לטיפול ידני.
// 2. רינדור: פוסטים חדשים מחבילת תוכן (slides_html) שעוד אין להם תמונות - כדי ששירן תראה
//    תמונות אמיתיות כשהיא נכנסת לאשר. כמה פוסטים בכל סבב, כל עוד יש זמן.
export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.PG_CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // 18.12 (שירן): לא מפרסמים ברשתות משישי 15:00 ועד סוף שבת - מה שמתוזמן יוצא אחרי
  if (isShabbatNow()) return NextResponse.json({ skipped: 'שבת' });

  const startedAt = Date.now();
  const { data: due, error } = await supabaseAdmin
    .from('marketing_posts')
    .select('id, publish_attempts, content_type, video_source_url, video_checked_at, video_url, video_check')
    .eq('status', 'scheduled')
    .not('scheduled_at', 'is', null)
    .lte('scheduled_at', new Date().toISOString())
    .lt('publish_attempts', MAX_PUBLISH_ATTEMPTS)
    .order('scheduled_at', { ascending: true })
    .limit(3);

  if (error) {
    console.error('publish-scheduled-marketing: שגיאה באיתור פוסטים מתוזמנים', error);
    return NextResponse.json({ error: 'שגיאה באיתור פוסטים מתוזמנים' }, { status: 500 });
  }

  // מתג עצירה לסרטונים (שירן 16.12: "אל תעלה כלום שהוא סרטון" עד פתרון לקיטועים): admin_kv 'video-publish-paused'='1'
  const { data: vp } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'video-publish-paused').maybeSingle();
  const videoPaused = vp?.value === '1';
  // 17.12: פוסט ששירן ביקשה במפורש להעלות עכשיו לבדיקה (admin_kv 'video-publish-allow', רשימת מזהים) - עובר את העצירה ואת שער המפרט
  const { data: va } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'video-publish-allow').maybeSingle();
  let allowIds: string[] = [];
  try { const a = JSON.parse(String(va?.value || '[]')); if (Array.isArray(a)) allowIds = a.map(String); } catch { /* ריק */ }

  const published = [];
  for (const row of due || []) {
    if (videoPaused && (row.content_type === 'reel' || row.video_url) && !allowIds.includes(row.id)) {
      await supabaseAdmin.from('marketing_posts').update({ status: 'approved', publish_error: 'הושהה: העלאת סרטונים עצורה עד פתרון הקיטועים (16.12)', updated_at: new Date().toISOString() }).eq('id', row.id);
      published.push({ id: row.id, allDone: false, error: 'paused: video publishing stopped' });
      continue;
    }
    if (Date.now() - startedAt > 40_000) break; // השאר לסבב הבא
    // שער חובה לרילסים (שירן 6.12: "כל הסרטונים עולים מקוטעים בשניות הראשונות"): רילס עם סרטון עולה רק אם
    // עבר את בדיקת הפתיחה והחלקות (video_checked_at, ר' scripts/reels/check.py). אחרת - חוזר לטיוטה עם הסבר,
    // ולא עולה בשום מקרה. ככה גם סוכן שדילג על הבדיקה לא יכול להעלות רילס קופץ
    if (row.content_type === 'reel' && row.video_source_url && !row.video_checked_at) {
      await supabaseAdmin.from('marketing_posts').update({ status: 'draft', publish_error: 'לא עלה: הרילס לא עבר את בדיקת הפתיחה והחלקות (scripts/reels/check.py)', updated_at: new Date().toISOString() }).eq('id', row.id);
      published.push({ id: row.id, allDone: false, error: 'blocked: video not checked' });
      continue;
    }
    // שער מפרט (16.12): כל סרטון (רילס או סטורי וידאו) עולה רק אם check.py אישר שהוא עומד במפרט של מטא -
    // 30fps קבוע, בלי edit lists, moov בהתחלה, 1080x1920, שמע 48kHz (scripts/reels/finalize.py). אחרת חוזר ל"מאושר" עם הסבר
    if (row.video_url && (row.video_check as any)?.spec_ok !== true && !allowIds.includes(row.id)) {
      await supabaseAdmin.from('marketing_posts').update({ status: 'approved', publish_error: 'לא עלה: הסרטון לא עבר את בדיקת המפרט (scripts/reels/finalize.py ואז check.py)', updated_at: new Date().toISOString() }).eq('id', row.id);
      published.push({ id: row.id, allDone: false, error: 'blocked: video spec not verified' });
      continue;
    }
    // נעילה אטומית: אם שתי ריצות חופפות (קרון + הפעלה ידנית), רק אחת מפרסמת את הפוסט.
    // בלי זה סטורי עלה פעמיים לאינסטגרם. נעילה ישנה מ-3 דקות נחשבת תקועה ומשתחררת.
    const staleBefore = new Date(Date.now() - 3 * 60_000).toISOString();
    const { data: claimed } = await supabaseAdmin
      .from('marketing_posts')
      .update({ publish_lock_at: new Date().toISOString() })
      .eq('id', row.id)
      .eq('status', 'scheduled')
      .or(`publish_lock_at.is.null,publish_lock_at.lt.${staleBefore}`)
      .select('id');
    if (!claimed?.length) continue;
    try {
      const outcome = await publishMarketingPost(row.id);
      published.push({ id: row.id, ...outcome });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'שגיאה לא ידועה';
      console.error(`publish-scheduled-marketing: נכשל עבור ${row.id}`, message);
      await supabaseAdmin
        .from('marketing_posts')
        .update({ publish_error: message, publish_attempts: (row.publish_attempts || 0) + 1, updated_at: new Date().toISOString() })
        .eq('id', row.id);
      published.push({ id: row.id, allDone: false, error: message });
    } finally {
      await supabaseAdmin.from('marketing_posts').update({ publish_lock_at: null }).eq('id', row.id);
    }
  }

  // כל עוד נשאר זמן בריצה - פוסט אחרי פוסט (כל פוסט עד כמה שניות לשקף)
  const rendered: string[] = [];
  const failedRender = new Set<string>();
  while (Date.now() - startedAt < 25_000) {
    const { data: pending } = await supabaseAdmin
      .from('marketing_posts')
      .select('id')
      .not('slides_html', 'is', null)
      .is('image_base64', null)
      .neq('status', 'archived')
      .order('scheduled_at', { ascending: true, nullsFirst: false })
      .limit(5);
    const next = (pending || []).find((row) => !failedRender.has(row.id));
    if (!next) break;
    try {
      await renderSlidesIfNeeded(next.id);
      rendered.push(next.id);
    } catch (e) {
      failedRender.add(next.id);
      console.error('publish-scheduled-marketing: רינדור נכשל', next.id, e);
    }
  }

  // סרטוני ריילס חדשים מחבילת תוכן - מעתיקים לאחסון כדי שיופיעו בלוח האישורים
  const importedVideos: string[] = [];
  if (Date.now() - startedAt < 40_000) {
    const { data: videos } = await supabaseAdmin
      .from('marketing_posts')
      .select('id')
      .not('video_source_url', 'is', null)
      .is('video_url', null)
      .limit(3);
    for (const row of videos || []) {
      try {
        await ensureVideoUploaded(row.id);
        importedVideos.push(row.id);
      } catch (e) {
        console.error('publish-scheduled-marketing: העתקת סרטון נכשלה', row.id, e);
      }
    }
  }

  // 3. יוטיוב שורטס (תוכנית הצמיחה 14.12): רילס אחד שכבר פורסם באינסטגרם עולה גם ליוטיוב, אם נשאר זמן בסבב
  let short = null;
  if (Date.now() - startedAt < 30_000) {
    short = await uploadNextShort().catch((e) => ({ id: '', error: e instanceof Error ? e.message : 'שגיאה' }));
  }

  return NextResponse.json({ ok: true, published, rendered, importedVideos, short });
}
