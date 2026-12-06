'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo, statusBadge, priorityBadge, formatHeDate, formatHeDateTime } from '@/lib/ceoTheme';
import { logActivity } from '@/lib/ceoActivityLog';

type Area = { id: string; name: string };
type Project = { id: string; name: string; description: string | null; status: string; progress_pct: number; due_at: string | null; owner_name: string; business_area_id: string | null };
type Task = { id: string; title: string; description?: string | null; status: string; priority: string; due_at: string | null; owner_name: string | null; business_area_id: string | null; project_id: string | null; claude_status?: string | null; claude_note?: string | null };

// סדר חשיבות: קודם עדיפות, אחר כך באיחור / תאריך יעד קרוב, ומשימות שהסתיימו בסוף
const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const CLAUDE_LABEL: Record<string, string> = { queued: 'הועבר ל-Claude - ממתין לתור', working: 'Claude עובד על זה', done: 'Claude סיים', needs_shiran: 'Claude צריך ממך משהו' };
type Decision = { id: string; title: string; description: string | null; status: string; requested_by: string | null; created_at: string; decided_at: string | null };
type ProcessStep = { id: string; process_id: string; title: string; order_index: number };
type ProcessRun = { id: string; process_id: string; started_at: string; completed_at: string | null; completed_step_ids: string[]; notes: string | null };
type Process = { id: string; name: string; description: string | null; business_area_id: string | null; frequency: string; owner_name: string; status: string; last_run_at: string | null };

const PROJECT_STATUSES = ['planned', 'in_progress', 'at_risk', 'blocked', 'completed', 'cancelled'];
const TASK_STATUSES = ['new', 'planned', 'in_progress', 'waiting', 'blocked', 'review', 'done', 'cancelled'];
const FREQUENCY_LABELS: Record<string, string> = { one_time: 'חד-פעמי', weekly: 'שבועי', monthly: 'חודשי', quarterly: 'רבעוני', as_needed: 'לפי צורך' };

export default function ProjectsPage() {
  const [tab, setTab] = useState<'projects' | 'tasks' | 'decisions' | 'processes'>('tasks');
  const [areas, setAreas] = useState<Area[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [processes, setProcesses] = useState<Process[]>([]);
  const [processSteps, setProcessSteps] = useState<ProcessStep[]>([]);
  const [processRuns, setProcessRuns] = useState<ProcessRun[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const [a, p, t, d, pr, ps, runs] = await Promise.all([
      supabase.from('business_areas').select('id, name').order('name'),
      supabase.from('projects').select('*').order('created_at', { ascending: false }),
      supabase.from('tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('decisions').select('*').order('created_at', { ascending: false }),
      supabase.from('processes').select('*').order('created_at', { ascending: false }),
      supabase.from('process_steps').select('*').order('order_index'),
      supabase.from('process_runs').select('*').order('started_at', { ascending: false }),
    ]);
    setAreas(a.data || []);
    setProjects(p.data || []);
    setTasks(t.data || []);
    setDecisions(d.data || []);
    setProcesses(pr.data || []);
    setProcessSteps(ps.data || []);
    setProcessRuns(runs.data || []);
    setLoading(false);
  }

  const areaName = (id: string | null) => areas.find((a) => a.id === id)?.name || '—';

  return (
    <CeoShell title="ביצוע וניהול פרויקטים" subtitle="פרויקטים, משימות, תהליכים עסקיים והחלטות שממתינות לאישור">
      <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
        {(['tasks', 'projects', 'processes', 'decisions'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} style={{ padding: '8px 16px', borderRadius: '8px', border: `1px solid ${tab === t ? ceo.accent : ceo.border}`, background: tab === t ? ceo.accentSoft : ceo.surface, fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}>
            {t === 'projects' ? `פרויקטים (${projects.length})` : t === 'tasks' ? `משימות פתוחות (${tasks.filter((x) => !['done', 'cancelled'].includes(x.status)).length})` : t === 'processes' ? `תהליכים עסקיים (${processes.length})` : `החלטות (${decisions.filter((d) => d.status === 'pending').length} ממתינות)`}
          </button>
        ))}
      </div>

      {loading && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>טוענים...</p>}

      {!loading && tab === 'projects' && <ProjectsTab projects={projects} areas={areas} areaName={areaName} reload={load} />}
      {!loading && tab === 'tasks' && <TasksTab tasks={tasks} areas={areas} projects={projects} areaName={areaName} reload={load} />}
      {!loading && tab === 'processes' && <ProcessesTab processes={processes} steps={processSteps} runs={processRuns} areas={areas} areaName={areaName} reload={load} />}
      {!loading && tab === 'decisions' && <DecisionsTab decisions={decisions} reload={load} />}
    </CeoShell>
  );
}

function ProjectsTab({ projects, areas, areaName, reload }: { projects: Project[]; areas: Area[]; areaName: (id: string | null) => string; reload: () => void }) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [areaId, setAreaId] = useState('');
  const [owner, setOwner] = useState('שירן דימור');
  const [dueAt, setDueAt] = useState('');
  const [saving, setSaving] = useState(false);

  async function create() {
    if (!name.trim()) return;
    setSaving(true);
    const { data } = await supabase.from('projects').insert({ name: name.trim(), business_area_id: areaId || null, owner_name: owner.trim() || 'שירן דימור', due_at: dueAt ? new Date(dueAt).toISOString() : null }).select('id').single();
    if (data) logActivity('יצירת פרויקט', 'project', data.id, { name: name.trim() });
    setSaving(false);
    setName(''); setAreaId(''); setDueAt(''); setShowForm(false);
    reload();
  }

  async function updateField(id: string, updates: Partial<Project>) {
    await supabase.from('projects').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id);
    if (updates.status) logActivity('שינוי סטטוס פרויקט', 'project', id, { status: updates.status });
    reload();
  }

  return (
    <div>
      <button onClick={() => setShowForm((v) => !v)} style={{ marginBottom: '14px', padding: '8px 16px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>+ פרויקט חדש</button>
      {showForm && (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '16px', marginBottom: '16px', display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '8px', alignItems: 'end' }}>
          <input placeholder="שם הפרויקט" value={name} onChange={(e) => setName(e.target.value)} style={inputStyle} />
          <select value={areaId} onChange={(e) => setAreaId(e.target.value)} style={inputStyle}>
            <option value="">תחום עסק</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <input placeholder="מנהל" value={owner} onChange={(e) => setOwner(e.target.value)} style={inputStyle} />
          <input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} style={inputStyle} />
          <button onClick={create} disabled={saving || !name.trim()} style={{ gridColumn: 'span 1', padding: '9px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>{saving ? 'שומרים...' : 'יצירה'}</button>
        </div>
      )}

      {projects.length === 0 && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>אין עדיין נתונים להצגה.</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {projects.map((p) => {
          const b = statusBadge(p.status);
          return (
            <div key={p.id} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '14px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <div style={{ fontSize: '14px', fontWeight: 700 }}>{p.name}</div>
                <select value={p.status} onChange={(e) => updateField(p.id, { status: e.target.value })} style={{ fontSize: '11px', fontWeight: 700, color: b.color, background: b.bg, border: 'none', borderRadius: '6px', padding: '3px 8px', cursor: 'pointer' }}>
                  {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{statusBadge(s).label}</option>)}
                </select>
              </div>
              <div style={{ fontSize: '11.5px', color: ceo.textTertiary, marginBottom: '8px' }}>
                {areaName(p.business_area_id)} · מנהל: {p.owner_name}{p.due_at ? ` · יעד: ${formatHeDate(p.due_at)}` : ''}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ flex: 1, height: '6px', background: ceo.borderSoft, borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${p.progress_pct}%`, background: b.color }} />
                </div>
                <input type="number" min={0} max={100} value={p.progress_pct} onChange={(e) => updateField(p.id, { progress_pct: Math.max(0, Math.min(100, Number(e.target.value))) })} style={{ width: '50px', fontSize: '11.5px', padding: '4px 6px', borderRadius: '6px', border: `1px solid ${ceo.border}`, background: ceo.surfaceRaised, color: ceo.textPrimary }} />
                <span style={{ fontSize: '11.5px', color: ceo.textTertiary }}>%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TasksTab({ tasks, areas, projects, areaName, reload }: { tasks: Task[]; areas: Area[]; projects: Project[]; areaName: (id: string | null) => string; reload: () => void }) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [areaId, setAreaId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [owner, setOwner] = useState('');
  const [priority, setPriority] = useState('medium');
  const [dueAt, setDueAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [openTask, setOpenTask] = useState<string | null>(null);

  async function create() {
    if (!title.trim()) return;
    setSaving(true);
    const { data } = await supabase.from('tasks').insert({ title: title.trim(), business_area_id: areaId || null, project_id: projectId || null, owner_name: owner.trim() || null, priority, due_at: dueAt ? new Date(dueAt).toISOString() : null }).select('id').single();
    if (data) logActivity('יצירת משימה', 'task', data.id, { title: title.trim() });
    setSaving(false);
    setTitle(''); setOwner(''); setDueAt(''); setShowForm(false);
    reload();
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from('tasks').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    logActivity('שינוי סטטוס משימה', 'task', id, { status });
    reload();
  }

  async function updatePriority(id: string, priority: string) {
    await supabase.from('tasks').update({ priority, updated_at: new Date().toISOString() }).eq('id', id);
    logActivity('שינוי עדיפות משימה', 'task', id, { priority });
    reload();
  }

  // שירן מעבירה משימה ל-Claude: הסוכן "משימות ל-Claude" אוסף אותה בריצה הבאה, מבצע, ומעדכן כאן
  async function delegate(id: string, undo = false) {
    await supabase.from('tasks').update(undo
      ? { claude_status: null, claude_requested_at: null, updated_at: new Date().toISOString() }
      : { claude_status: 'queued', claude_requested_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', id);
    logActivity(undo ? 'ביטול העברה ל-Claude' : 'העברת משימה ל-Claude', 'task', id, {});
    reload();
  }

  const isClosed = (t: Task) => ['done', 'cancelled'].includes(t.status);
  const dueMs = (t: Task) => (t.due_at ? new Date(t.due_at).getTime() : Number.MAX_SAFE_INTEGER);
  const visible = (filter === 'open' ? tasks.filter((t) => !isClosed(t)) : tasks).slice().sort((a, b) =>
    Number(isClosed(a)) - Number(isClosed(b)) ||
    (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) ||
    dueMs(a) - dueMs(b)
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '14px' }}>
        <button onClick={() => setShowForm((v) => !v)} style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>+ משימה חדשה</button>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button onClick={() => setFilter('open')} style={{ fontSize: '12px', padding: '6px 12px', borderRadius: '7px', border: `1px solid ${filter === 'open' ? ceo.accent : ceo.border}`, background: filter === 'open' ? ceo.accentSoft : ceo.surface, cursor: 'pointer' }}>פתוחות</button>
          <button onClick={() => setFilter('all')} style={{ fontSize: '12px', padding: '6px 12px', borderRadius: '7px', border: `1px solid ${filter === 'all' ? ceo.accent : ceo.border}`, background: filter === 'all' ? ceo.accentSoft : ceo.surface, cursor: 'pointer' }}>הכל</button>
        </div>
      </div>

      {showForm && (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '16px', marginBottom: '16px', display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px' }}>
          <input placeholder="שם המשימה" value={title} onChange={(e) => setTitle(e.target.value)} style={{ ...inputStyle, gridColumn: 'span 3' }} />
          <select value={areaId} onChange={(e) => setAreaId(e.target.value)} style={inputStyle}>
            <option value="">תחום עסק</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} style={inputStyle}>
            <option value="">פרויקט (לא חובה)</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input placeholder="אחראי" value={owner} onChange={(e) => setOwner(e.target.value)} style={inputStyle} />
          <select value={priority} onChange={(e) => setPriority(e.target.value)} style={inputStyle}>
            {['critical', 'high', 'medium', 'low'].map((p) => <option key={p} value={p}>{priorityBadge(p).label}</option>)}
          </select>
          <input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} style={inputStyle} />
          <button onClick={create} disabled={saving || !title.trim()} style={{ padding: '9px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>{saving ? 'שומרים...' : 'יצירה'}</button>
        </div>
      )}

      {visible.length === 0 && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>אין עדיין נתונים להצגה.</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: ceo.borderSoft, borderRadius: '10px', overflow: 'hidden' }}>
        {visible.map((t) => {
          const overdue = t.due_at && new Date(t.due_at).getTime() < Date.now() && !['done', 'cancelled'].includes(t.status);
          const pb = priorityBadge(t.priority);
          return (
            <div key={t.id} style={{ background: ceo.surface }}>
            <div style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => setOpenTask(openTask === t.id ? null : t.id)} title="לחיצה - פרטים">
                <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.title} <span style={{ color: ceo.textTertiary, fontWeight: 400, fontSize: '11px' }}>{openTask === t.id ? '⌃' : '⌄'}</span></div>
                <div style={{ fontSize: '11px', color: overdue ? ceo.danger : ceo.textTertiary, fontWeight: overdue ? 700 : 400, marginTop: '2px' }}>
                  {areaName(t.business_area_id)} · {t.owner_name || 'ללא אחראי'}{t.due_at ? ` · יעד: ${formatHeDate(t.due_at)}${overdue ? ' (באיחור)' : ''}` : ''}
                </div>
                {t.claude_status && (
                  <div style={{ fontSize: '11.5px', marginTop: '4px', color: t.claude_status === 'needs_shiran' ? ceo.warning : t.claude_status === 'done' ? ceo.success : ceo.info, fontWeight: 600 }}>
                    🤖 {CLAUDE_LABEL[t.claude_status] || t.claude_status}{t.claude_note ? ` · ${t.claude_note}` : ''}
                  </div>
                )}
              </div>
              {!isClosed(t) && (
                t.claude_status && t.claude_status !== 'done'
                  ? <button onClick={() => delegate(t.id, true)} title="ביטול ההעברה" style={{ fontSize: '11px', padding: '5px 10px', borderRadius: '6px', border: `1px solid ${ceo.border}`, background: ceo.surfaceRaised, color: ceo.textSecondary, cursor: 'pointer', flexShrink: 0 }}>ביטול</button>
                  : <button onClick={() => delegate(t.id)} style={{ fontSize: '11px', fontWeight: 700, padding: '5px 10px', borderRadius: '6px', border: `1px solid ${ceo.accent}`, background: ceo.accentSoft, color: ceo.textPrimary, cursor: 'pointer', flexShrink: 0 }}>🤖 ש-Claude יעשה</button>
              )}
              <select value={t.priority} onChange={(e) => updatePriority(t.id, e.target.value)} title="עדיפות" style={{ fontSize: '10.5px', fontWeight: 700, color: pb.color, background: pb.bg, padding: '4px 6px', borderRadius: '6px', border: 'none', cursor: 'pointer', flexShrink: 0, colorScheme: 'light' }}>
                {['critical', 'high', 'medium', 'low'].map((p) => <option key={p} value={p} style={{ color: ceo.textPrimary, background: ceo.surfaceRaised }}>{priorityBadge(p).label}</option>)}
              </select>
              <select value={t.status} onChange={(e) => updateStatus(t.id, e.target.value)} style={{ fontSize: '11.5px', padding: '5px 8px', borderRadius: '6px', border: `1px solid ${ceo.border}`, cursor: 'pointer', flexShrink: 0, background: ceo.surfaceRaised, color: ceo.textPrimary, colorScheme: 'light' }}>
                {TASK_STATUSES.map((s) => <option key={s} value={s}>{statusBadge(s).label}</option>)}
              </select>
            </div>
            {openTask === t.id && <TaskDetails t={t} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const PROCESS_STATUSES = ['active', 'paused', 'archived'];

function ProcessesTab({ processes, steps, runs, areas, areaName, reload }: { processes: Process[]; steps: ProcessStep[]; runs: ProcessRun[]; areas: Area[]; areaName: (id: string | null) => string; reload: () => void }) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [areaId, setAreaId] = useState('');
  const [frequency, setFrequency] = useState('as_needed');
  const [owner, setOwner] = useState('שירן דימור');
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [newStepTitle, setNewStepTitle] = useState('');

  async function create() {
    if (!name.trim()) return;
    setSaving(true);
    const { data } = await supabase.from('processes').insert({ name: name.trim(), business_area_id: areaId || null, frequency, owner_name: owner.trim() || 'שירן דימור' }).select('id').single();
    if (data) logActivity('יצירת תהליך עסקי', 'process', data.id, { name: name.trim() });
    setSaving(false);
    setName(''); setAreaId(''); setShowForm(false);
    reload();
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from('processes').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    logActivity('שינוי סטטוס תהליך', 'process', id, { status });
    reload();
  }

  async function addStep(processId: string) {
    if (!newStepTitle.trim()) return;
    const order = steps.filter((s) => s.process_id === processId).length;
    await supabase.from('process_steps').insert({ process_id: processId, title: newStepTitle.trim(), order_index: order });
    setNewStepTitle('');
    reload();
  }

  async function removeStep(stepId: string) {
    await supabase.from('process_steps').delete().eq('id', stepId);
    reload();
  }

  function activeRun(processId: string) {
    return runs.find((r) => r.process_id === processId && !r.completed_at);
  }

  async function startRun(processId: string) {
    const { data } = await supabase.from('process_runs').insert({ process_id: processId }).select('id').single();
    if (data) logActivity('התחלת הרצת תהליך', 'process', processId);
    reload();
  }

  async function toggleStep(run: ProcessRun, stepId: string) {
    const done = run.completed_step_ids.includes(stepId);
    const next = done ? run.completed_step_ids.filter((id) => id !== stepId) : [...run.completed_step_ids, stepId];
    await supabase.from('process_runs').update({ completed_step_ids: next }).eq('id', run.id);
    reload();
  }

  async function finishRun(run: ProcessRun) {
    const now = new Date().toISOString();
    await supabase.from('process_runs').update({ completed_at: now }).eq('id', run.id);
    await supabase.from('processes').update({ last_run_at: now }).eq('id', run.process_id);
    logActivity('סיום הרצת תהליך', 'process', run.process_id);
    reload();
  }

  return (
    <div>
      <p style={{ fontSize: '11.5px', color: ceo.textTertiary, margin: '0 0 14px' }}>
        תהליך עסקי = פעולה חוזרת עם רשימת שלבים קבועה (למשל "סגירת חודש" או "קליטת מנוי חדש") - בנפרד מפרויקטים/משימות חד-פעמיות.
      </p>
      <button onClick={() => setShowForm((v) => !v)} style={{ marginBottom: '14px', padding: '8px 16px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>+ תהליך חדש</button>
      {showForm && (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '16px', marginBottom: '16px', display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '8px', alignItems: 'end' }}>
          <input placeholder="שם התהליך" value={name} onChange={(e) => setName(e.target.value)} style={inputStyle} />
          <select value={areaId} onChange={(e) => setAreaId(e.target.value)} style={inputStyle}>
            <option value="">תחום עסק</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select value={frequency} onChange={(e) => setFrequency(e.target.value)} style={inputStyle}>
            {Object.entries(FREQUENCY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button onClick={create} disabled={saving || !name.trim()} style={{ padding: '9px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>{saving ? 'שומרים...' : 'יצירה'}</button>
        </div>
      )}

      {processes.length === 0 && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>אין עדיין נתונים להצגה.</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {processes.map((p) => {
          const b = statusBadge(p.status);
          const mySteps = steps.filter((s) => s.process_id === p.id);
          const run = activeRun(p.id);
          const isOpen = expanded === p.id;
          return (
            <div key={p.id} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '14px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '6px' }}>
                <div onClick={() => setExpanded(isOpen ? null : p.id)} style={{ cursor: 'pointer', flex: 1 }}>
                  <div style={{ fontSize: '14px', fontWeight: 700 }}>{p.name}</div>
                  <div style={{ fontSize: '11.5px', color: ceo.textTertiary, marginTop: '2px' }}>
                    {areaName(p.business_area_id)} · {FREQUENCY_LABELS[p.frequency]} · {p.owner_name} · {mySteps.length} שלבים
                    {p.last_run_at ? ` · הרצה אחרונה: ${formatHeDateTime(p.last_run_at)}` : ' · עדיין לא הורץ'}
                  </div>
                </div>
                <select value={p.status} onChange={(e) => updateStatus(p.id, e.target.value)} style={{ fontSize: '11px', fontWeight: 700, color: b.color, background: b.bg, border: 'none', borderRadius: '6px', padding: '3px 8px', cursor: 'pointer' }}>
                  {PROCESS_STATUSES.map((s) => <option key={s} value={s}>{statusBadge(s).label}</option>)}
                </select>
              </div>

              {isOpen && (
                <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: `1px solid ${ceo.borderSoft}` }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: ceo.textSecondary, marginBottom: '6px' }}>שלבי התהליך</div>
                  {mySteps.length === 0 && <p style={{ fontSize: '12px', color: ceo.textTertiary, margin: '0 0 8px' }}>אין עדיין שלבים מוגדרים.</p>}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginBottom: '8px' }}>
                    {mySteps.map((s) => (
                      <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px' }}>
                        {run && (
                          <input type="checkbox" checked={run.completed_step_ids.includes(s.id)} onChange={() => toggleStep(run, s.id)} />
                        )}
                        <span style={{ flex: 1 }}>{s.title}</span>
                        <button onClick={() => removeStep(s.id)} style={{ background: 'none', border: 'none', color: ceo.textTertiary, fontSize: '11px', cursor: 'pointer' }}>הסרה</button>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
                    <input placeholder="שלב חדש" value={newStepTitle} onChange={(e) => setNewStepTitle(e.target.value)} style={{ ...inputStyle, flex: 1 }} />
                    <button onClick={() => addStep(p.id)} style={{ padding: '7px 14px', borderRadius: '7px', border: `1px solid ${ceo.border}`, background: ceo.surface, color: ceo.textPrimary, fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>הוספה</button>
                  </div>

                  {!run && (
                    <button onClick={() => startRun(p.id)} style={{ padding: '7px 16px', borderRadius: '7px', border: 'none', background: ceo.info, color: '#fff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>התחלת הרצה</button>
                  )}
                  {run && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontSize: '11.5px', color: ceo.textTertiary }}>הרצה פעילה מ-{formatHeDateTime(run.started_at)} · {run.completed_step_ids.length}/{mySteps.length} שלבים הושלמו</span>
                      <button onClick={() => finishRun(run)} style={{ padding: '7px 16px', borderRadius: '7px', border: 'none', background: ceo.success, color: '#fff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>סיום ההרצה</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DecisionsTab({ decisions, reload }: { decisions: Decision[]; reload: () => void }) {
  async function decide(id: string, status: 'approved' | 'rejected') {
    await supabase.from('decisions').update({ status, decided_at: new Date().toISOString() }).eq('id', id);
    logActivity(status === 'approved' ? 'אישור החלטה' : 'דחיית החלטה', 'decision', id);
    reload();
  }

  if (decisions.length === 0) return <p style={{ fontSize: '13px', color: ceo.textTertiary }}>אין עדיין נתונים להצגה - אין החלטות הממתינות לאישור.</p>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {decisions.map((d) => {
        const b = statusBadge(d.status);
        return (
          <div key={d.id} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '6px' }}>
              <div style={{ fontSize: '14px', fontWeight: 700 }}>{d.title}</div>
              <span style={{ fontSize: '11px', fontWeight: 700, color: b.color, background: b.bg, padding: '3px 9px', borderRadius: '6px' }}>{b.label}</span>
            </div>
            {d.description && <p style={{ fontSize: '12.5px', color: ceo.textSecondary, margin: '0 0 8px' }}>{d.description}</p>}
            <div style={{ fontSize: '11.5px', color: ceo.textTertiary, marginBottom: d.status === 'pending' ? '10px' : 0 }}>
              {d.requested_by ? `מבקש: ${d.requested_by} · ` : ''}{formatHeDate(d.created_at)}
            </div>
            {d.status === 'pending' && (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => decide(d.id, 'approved')} style={{ fontSize: '12px', fontWeight: 700, padding: '6px 14px', borderRadius: '7px', border: 'none', background: ceo.success, color: '#fff', cursor: 'pointer' }}>אישור</button>
                <button onClick={() => decide(d.id, 'rejected')} style={{ fontSize: '12px', fontWeight: 700, padding: '6px 14px', borderRadius: '7px', border: `1px solid ${ceo.border}`, background: ceo.surface, cursor: 'pointer' }}>דחייה</button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const inputStyle: React.CSSProperties = { padding: '9px 12px', borderRadius: '8px', border: `1px solid ${ceo.border}`, fontSize: '13px', fontFamily: 'inherit', background: ceo.surfaceRaised, color: ceo.textPrimary, colorScheme: 'light' };

// פרטי משימה בלחיצה (שירן 3.12): התיאור המלא, קישורים לחיצים, ולמשימות "לדבר עם X" - קישור לכרטיס
// של המנוי בלוח השימור (מצב, התראות, מתי נכנס/ה לאחרונה, הודעות)
function TaskDetails({ t }: { t: Task }) {
  const desc = (t.description || '').trim();
  const talk = t.title.match(/^לדבר עם (.+?)(?:\s+-\s+.*)?$/);
  const name = talk ? talk[1].trim() : null;
  const parts = desc.split(/(https?:\/\/\S+)/g);
  return (
    <div style={{ padding: '0 14px 14px', fontSize: '12.5px', color: ceo.textSecondary, lineHeight: 1.6 }}>
      {desc ? (
        <div style={{ whiteSpace: 'pre-line', background: ceo.surfaceRaised, borderRadius: '8px', padding: '10px 12px', marginBottom: '10px' }}>
          {parts.map((p, i) => /^https?:\/\//.test(p)
            ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" style={{ color: ceo.accent, fontWeight: 700 }}>{p.includes('wa.me') ? 'לפתוח בווטסאפ (נוסח מוכן - את שולחת)' : 'לפתוח קישור'}</a>
            : <span key={i}>{p.replace(/לשלוח בווטסאפ \(נוסח מוכן, את שולחת\):\s*$/, '')}</span>)}
        </div>
      ) : <div style={{ color: ceo.textTertiary, marginBottom: '10px' }}>אין פרטים נוספים למשימה הזו.</div>}
      {name && (
        <a href={`/admin/retention?q=${encodeURIComponent(name)}`} style={{ display: 'inline-block', background: ceo.accentSoft, border: `1px solid ${ceo.accent}`, color: ceo.textPrimary, borderRadius: '8px', padding: '7px 12px', fontWeight: 700, textDecoration: 'none' }}>
          👤 לכרטיס של {name} - מצב, התראות, כניסות לאתר
        </a>
      )}
    </div>
  );
}
