import { NextResponse } from 'next/server';
import { verifyGithubOidc } from '@/lib/githubOidc';
import { getAccessToken, hasYoutubeUploadScope } from '@/lib/googleCalendar';

export const dynamic = 'force-dynamic';

// טוקן גישה קצר-מועד (שעה) ליוטיוב, רק ל-workflow של העלאת הקלטות (אימות OIDC של GitHub)
export async function POST(request: Request) {
  const auth = await verifyGithubOidc(request);
  if (!auth.ok) return NextResponse.json({ error: 'unauthorized', reason: auth.reason }, { status: 401 });
  if (!(await hasYoutubeUploadScope())) return NextResponse.json({ error: 'no_youtube_scope' }, { status: 412 });
  const token = await getAccessToken();
  if (!token) return NextResponse.json({ error: 'no_token' }, { status: 500 });
  return NextResponse.json({ access_token: token });
}
