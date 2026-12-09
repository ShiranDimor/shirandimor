import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { STATIONS } from '@/lib/course/stations';
import { computeRetention, runRetentionAgent, RETENTION_AUTO_SEND } from '@/lib/retentionAgent';

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return p?.role === 'admin' ? user : null;
}

// GET - כל המנויים הפעילים עם המצב שלהם (מחושב עכשיו), ההודעות האחרונות שנשלחו, והריצה האחרונה של הסוכן
export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const [rows, msgs, run, plan, wa] = await Promise.all([
    computeRetention(),
    supabaseAdmin.from('member_messages').select('user_id, kind, created_at, seen_at, clicked_at').eq('is_test', false).order('created_at', { ascending: false }).limit(200),
    supabaseAdmin.from('agent_runs').select('summary, ran_at, status').eq('agent_key', 'retention').order('ran_at', { ascending: false }).limit(1).maybeSingle(),
    runRetentionAgent({ dryRun: true }),
    // מתי שירן סימנה "שלחתי" בווטסאפ (אותה טבלה כמו בכרטיס ה-₪1)
    supabaseAdmin.from('trial_contacts').select('user_id, created_at').order('created_at', { ascending: false }).limit(500),
  ]);
  // "מה עשה" - בפועל, מאז שהצטרף: התראות, שיעור, לייב, מסלול הסוחר (שירן 9.12: "לא ברור מה הם עשו")
  const ids = rows.map((r) => r.id);
  const [onb, cp] = await Promise.all([
    supabaseAdmin.from('onboarding_status').select('id, lesson_done, live_done').in('id', ids),
    supabaseAdmin.from('course_progress').select('user_id, passed_at').in('user_id', ids).not('passed_at', 'is', null),
  ]);
  const onbBy = new Map((onb.data || []).map((o: any) => [o.id, o]));
  const pathBy = new Map<string, number>();
  (cp.data || []).forEach((c: any) => pathBy.set(c.user_id, (pathBy.get(c.user_id) || 0) + 1));
  const lastWa = new Map<string, string>();
  (wa.data || []).forEach((c: any) => { if (!lastWa.has(c.user_id)) lastWa.set(c.user_id, c.created_at); });
  const lastMsg = new Map<string, any>();
  (msgs.data || []).forEach((m: any) => { if (!lastMsg.has(m.user_id)) lastMsg.set(m.user_id, m); });
  return NextResponse.json({
    autoSend: RETENTION_AUTO_SEND,
    lastRun: run.data || null,
    planned: plan.planned,
    rows: rows.map((r) => ({ ...r, lastMessage: lastMsg.get(r.id) || null, lastWa: lastWa.get(r.id) || null,
      did: { lesson: !!onbBy.get(r.id)?.lesson_done, live: !!onbBy.get(r.id)?.live_done, path: pathBy.get(r.id) || 0, pathTotal: STATIONS.length } })),
  });
}
