import { NextResponse } from 'next/server';
import { verifyGithubOidc } from '@/lib/githubOidc';
import { graph, pageToken } from '@/lib/socialInsights';

export const dynamic = 'force-dynamic';

// בדיקת איכות רילסים (13.12): מחזיר את קובץ הווידאו כפי שאינסטגרם/פייסבוק מגישים אותו אחרי העיבוד שלהם,
// כדי שה-workflow reel-diag.yml יבדוק את מה שהקהל באמת רואה (ולא רק את הקובץ שהעלינו). קריאה בלבד.
export async function POST(request: Request) {
  const auth = await verifyGithubOidc(request, 'reel-diag.yml');
  if (!auth.ok) return NextResponse.json({ error: 'unauthorized', reason: auth.reason }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const ids: string[] = Array.isArray(b?.ig_ids) ? b.ig_ids.slice(0, 12).map(String) : [];
  const token = await pageToken();
  const out = [];
  for (const id of ids) {
    try {
      const m = await graph(`${encodeURIComponent(id)}?fields=id,media_url,permalink,media_product_type`, token);
      out.push({ id, media_url: m.media_url || null, permalink: m.permalink || null });
    } catch (e) { out.push({ id, error: (e as Error).message }); }
  }
  return NextResponse.json({ media: out });
}
