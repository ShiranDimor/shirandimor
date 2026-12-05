import { NextResponse } from 'next/server';
import { verifyGithubOidc } from '@/lib/githubOidc';
import { supabaseAdmin } from '@/lib/instantLogin';

export const dynamic = 'force-dynamic';

// בקר האיכות: ה-workflow של בדיקת האתר (site-audit.yml) שולח לכאן עמוד-עמוד את מה שראה
// (מבקר/ת ומנוי/ה). הריפו ציבורי, לכן התוצאות נשמרות רק כאן - בטבלה site_audit_pages שרק אדמין
// רואה - ולא בריפו או בלוגים. תוצאות בנות יותר מ-21 יום נמחקות
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null);
const arr = (v: unknown) => (Array.isArray(v) ? v.slice(0, 100) : []);

export async function POST(request: Request) {
  const auth = await verifyGithubOidc(request, 'site-audit.yml');
  if (!auth.ok) return NextResponse.json({ error: 'unauthorized', reason: auth.reason }, { status: 401 });
  const b = await request.json().catch(() => null);
  if (!b || typeof b.run_id !== 'string' || typeof b.persona !== 'string' || typeof b.path !== 'string') {
    return NextResponse.json({ error: 'bad_body' }, { status: 400 });
  }
  const { error } = await supabaseAdmin.from('site_audit_pages').insert({
    run_id: b.run_id.slice(0, 40),
    persona: b.persona.slice(0, 20),
    path: b.path.slice(0, 300),
    final_path: str(b.final_path, 300),
    status: Number.isFinite(b.status) ? b.status : null,
    load_ms: Number.isFinite(b.load_ms) ? Math.round(b.load_ms) : null,
    errors: arr(b.errors),
    failed: arr(b.failed),
    links: arr(b.links),
    text: str(b.text, 60000),
    shot: str(b.shot, 400000),
  });
  if (error) return NextResponse.json({ error: 'insert_failed' }, { status: 500 });
  if (b.persona === '_summary') {
    await supabaseAdmin.from('site_audit_pages').delete().lt('created_at', new Date(Date.now() - 21 * 86400000).toISOString());
  }
  return NextResponse.json({ ok: true });
}
