import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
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
  const lastWa = new Map<string, string>();
  (wa.data || []).forEach((c: any) => { if (!lastWa.has(c.user_id)) lastWa.set(c.user_id, c.created_at); });
  const lastMsg = new Map<string, any>();
  (msgs.data || []).forEach((m: any) => { if (!lastMsg.has(m.user_id)) lastMsg.set(m.user_id, m); });
  return NextResponse.json({
    autoSend: RETENTION_AUTO_SEND,
    lastRun: run.data || null,
    planned: plan.planned,
    rows: rows.map((r) => ({ ...r, lastMessage: lastMsg.get(r.id) || null, lastWa: lastWa.get(r.id) || null })),
  });
}
