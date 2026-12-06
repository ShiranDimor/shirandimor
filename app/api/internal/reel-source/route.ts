import { NextResponse } from 'next/server';
import { verifyGithubOidc } from '@/lib/githubOidc';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// רילסים (שירן 6.12): ה-workflow reel-build.yml במצב transcribe שולח לכאן את התמלול המלא של הקלטת לייב
// (עם זמנים למילים) וכמה פריימים - כדי לבחור קטעים שמתחילים בתחילת משפט ולמקם את המצלמה והגרף.
// הלייבים הם תוכן של מנויים והריפו ציבורי - לכן זה נשמר רק כאן (reel_sources, אדמין בלבד)
export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await verifyGithubOidc(request, 'reel-build.yml');
  if (!auth.ok) return NextResponse.json({ error: 'unauthorized', reason: auth.reason }, { status: 401 });
  const b = await request.json().catch(() => null);
  if (!b || typeof b.live_key !== 'string') return NextResponse.json({ error: 'bad_body' }, { status: 400 });
  const row: Record<string, unknown> = { live_key: b.live_key.slice(0, 60), updated_at: new Date().toISOString() };
  for (const k of ['drive_title', 'duration', 'fps', 'width', 'height', 'transcript', 'frames'] as const) if (k in b) row[k] = b[k];
  const { error } = await supabaseAdmin.from('reel_sources').upsert(row, { onConflict: 'live_key' });
  if (error) return NextResponse.json({ error: 'save_failed' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
