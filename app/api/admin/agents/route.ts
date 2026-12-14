import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { AGENTS } from '@/lib/agents';

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: p } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return p?.role === 'admin' ? user : null;
}

// GET - כל הסוכנים: מה הם עושים, הריצות האחרונות, וההערות ששירן כתבה להם
export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const [runs, notes] = await Promise.all([
    supabaseAdmin.from('agent_runs').select('agent_key, status, summary, ran_at').gte('ran_at', new Date(Date.now() - 10 * 864e5).toISOString()).order('ran_at', { ascending: false }).limit(400),
    supabaseAdmin.from('agent_notes').select('id, agent_key, kind, text, status, result, created_at, updated_at').order('created_at', { ascending: false }).limit(300),
  ]);
  const runsBy = new Map<string, any[]>();
  (runs.data || []).forEach((r: any) => { const a = runsBy.get(r.agent_key) || []; a.push(r); runsBy.set(r.agent_key, a); });
  const runsOf = (a: (typeof AGENTS)[number]) => (a.runKey ? [a.runKey, ...(a.alsoRuns || [])] : [])
    .flatMap((k) => runsBy.get(k) || []).sort((x: any, y: any) => (x.ran_at < y.ran_at ? 1 : -1)).slice(0, 5);
  const notesBy = new Map<string, any[]>();
  (notes.data || []).forEach((n: any) => { const a = notesBy.get(n.agent_key) || []; a.push(n); notesBy.set(n.agent_key, a); });
  return NextResponse.json({ agents: AGENTS.map((a) => ({ ...a, runs: runsOf(a), notes: notesBy.get(a.key) || [] })), allNotes: notesBy.get('all') || [] });
}

const KIND_LABEL: Record<string, string> = { note: 'הערה', add: 'להוסיף', remove: 'להוריד', pause: 'להשהות' };

// POST - הערה/הוספה/הורדה לסוכן. נשמרת, ונפתחת משימה לעוזר הביצועי שיישם אותה בפועל
export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const { agentKey, kind, text } = await request.json().catch(() => ({}));
  // שירן 14.12: "לכתוב לכל סוכן שיבדוק את כל מה שהוא עושה וישפר" - בקשה אחת לכל הצוות
  if (agentKey === 'all') {
    const clean = String(text || '').trim().slice(0, 2000);
    if (!clean) return NextResponse.json({ error: 'צריך לכתוב משהו' }, { status: 400 });
    const { data: note, error } = await supabaseAdmin.from('agent_notes').insert({ agent_key: 'all', kind: 'note', text: clean }).select('id').single();
    if (error || !note) return NextResponse.json({ error: 'השמירה נכשלה' }, { status: 500 });
    const { data: area } = await supabaseAdmin.from('business_areas').select('id').eq('name', 'תפעול וטכנולוגיה').maybeSingle();
    const list = AGENTS.map((a) => `- ${a.name}${a.runKey ? ` (agent_runs.agent_key in ${[a.runKey, ...(a.alsoRuns || [])].join(', ')})` : ''}`).join('\n');
    const { data: task } = await supabaseAdmin.from('tasks').insert({
      title: `כל הסוכנים: ${clean.slice(0, 90)}`,
      description: `שירן כתבה לכל הצוות: ${clean}\n\nלעבור על כל סוכן ברשימה, לבדוק את הריצות שלו מהשבוע האחרון (agent_runs), ההערות הפתוחות שלו (agent_notes) וההוראות שלו (משימה מתוזמנת / קוד), וליישם את הבקשה בכל אחד מהם. לא לשנות כללים קשיחים (ווטסאפ, כסף, הסר, אישורי מיילים).\n\n${list}\n\nבסוף: update agent_notes set status='applied', result='<שורה קצרה: מה השתפר אצל כל סוכן>', updated_at=now() where id=${note.id};`,
      business_area_id: area?.id || null, owner_name: 'Claude', status: 'new', priority: 'medium',
      source_ref: `agent_notes:${note.id}`, claude_status: 'queued', claude_requested_at: new Date().toISOString(),
    }).select('id').single();
    if (task) await supabaseAdmin.from('agent_notes').update({ task_id: task.id }).eq('id', note.id);
    return NextResponse.json({ ok: true, id: note.id });
  }
  const agent = AGENTS.find((a) => a.key === agentKey);
  if (!agent) return NextResponse.json({ error: 'סוכן לא מוכר' }, { status: 400 });
  if (!['note', 'add', 'remove', 'pause'].includes(kind)) return NextResponse.json({ error: 'סוג לא מוכר' }, { status: 400 });
  const clean = String(text || '').trim().slice(0, 2000);
  if (!clean) return NextResponse.json({ error: 'צריך לכתוב משהו' }, { status: 400 });

  const { data: note, error } = await supabaseAdmin.from('agent_notes').insert({ agent_key: agent.key, kind, text: clean }).select('id').single();
  if (error || !note) return NextResponse.json({ error: 'השמירה נכשלה' }, { status: 500 });

  const { data: area } = await supabaseAdmin.from('business_areas').select('id').eq('name', 'תפעול וטכנולוגיה').maybeSingle();
  const { data: task } = await supabaseAdmin.from('tasks').insert({
    title: `${agent.name}: ${KIND_LABEL[kind]} - ${clean.slice(0, 80)}`,
    description: `שירן כתבה ל"${agent.name}" (${KIND_LABEL[kind]}): ${clean}\n\nליישם בהוראות של הסוכן (משימה מתוזמנת) או בקוד שלו, ואז לעדכן: update agent_notes set status='applied', result='<מה נעשה>', updated_at=now() where id=${note.id}; אם אי אפשר או שזה סותר כלל קשיח - status נשאר open ולכתוב ב-claude_note למה.`,
    business_area_id: area?.id || null, owner_name: 'Claude', status: 'new', priority: kind === 'pause' ? 'high' : 'medium',
    source_ref: `agent_notes:${note.id}`, claude_status: 'queued', claude_requested_at: new Date().toISOString(),
  }).select('id').single();
  if (task) await supabaseAdmin.from('agent_notes').update({ task_id: task.id }).eq('id', note.id);
  return NextResponse.json({ ok: true, id: note.id });
}
