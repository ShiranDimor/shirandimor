import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { STATIONS } from '@/lib/course/stations';

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return p?.role === 'admin' ? user : null;
}

// התקדמות המנויים ב"מסלול הסוחר שלי" (שירן 3.12): כמה עברו כל תחנה, איפה נתקעים (ניסיונות
// חוזרים בשאלות), ומה המצב של כל מנוי. רק מנויים פעילים אמיתיים (בלי אדמין וחשבון הבדיקה)
export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const [profRes, progRes] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, full_name, subscription_started_at')
      .eq('subscription_status', 'active').neq('role', 'admin').or('excluded_from_subscriber_list.is.null,excluded_from_subscriber_list.eq.false'),
    supabaseAdmin.from('course_progress').select('user_id, station_key, watched_at, passed_at, attempts, updated_at'),
  ]);
  if (profRes.error || progRes.error) return NextResponse.json({ error: 'שגיאה בטעינה' }, { status: 500 });
  const members = profRes.data || [];
  const ids = new Set(members.map((m) => m.id));
  const prog = (progRes.data || []).filter((r) => ids.has(r.user_id));
  const order = STATIONS.map((s) => s.key);

  const stations = STATIONS.map((s, i) => {
    const rows = prog.filter((r) => r.station_key === s.key);
    const passed = rows.filter((r) => r.passed_at);
    const tries = passed.map((r) => r.attempts || 1);
    return {
      key: s.key, n: i + 1, title: s.title,
      started: rows.length,
      passed: passed.length,
      stuck: rows.filter((r) => !r.passed_at && (r.attempts || 0) > 0).length,
      avgAttempts: tries.length ? Math.round((tries.reduce((a, b) => a + b, 0) / tries.length) * 10) / 10 : null,
    };
  });

  const byUser = new Map<string, typeof prog>();
  prog.forEach((r) => { if (!byUser.has(r.user_id)) byUser.set(r.user_id, []); byUser.get(r.user_id)!.push(r); });
  const people = members.map((m) => {
    const rows = byUser.get(m.id) || [];
    const passedKeys = new Set(rows.filter((r) => r.passed_at).map((r) => r.station_key));
    const next = order.find((k) => !passedKeys.has(k)) || null;
    const nextRow = next ? rows.find((r) => r.station_key === next) : null;
    const last = rows.reduce<string | null>((a, r) => (!a || (r.updated_at && r.updated_at > a) ? r.updated_at : a), null);
    return {
      id: m.id, name: String(m.full_name || 'ללא שם'),
      passed: passedKeys.size,
      next: next ? STATIONS.find((s) => s.key === next)!.title : null,
      nextN: next ? order.indexOf(next) + 1 : null,
      stuckAttempts: nextRow && !nextRow.passed_at ? nextRow.attempts || 0 : 0,
      lastAt: last,
    };
  }).sort((a, b) => b.passed - a.passed || (b.lastAt || '').localeCompare(a.lastAt || ''));

  return NextResponse.json({
    total: members.length,
    startedAny: people.filter((p) => p.lastAt).length,
    finished: people.filter((p) => p.passed === order.length).length,
    stations, people,
  });
}
