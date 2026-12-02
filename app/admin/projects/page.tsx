'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo, statusBadge, priorityBadge, formatHeDate } from '@/lib/ceoTheme';

type Area = { id: string; name: string };
type Project = { id: string; name: string; description: string | null; status: string; progress_pct: number; due_at: string | null; owner_name: string; business_area_id: string | null };
type Task = { id: string; title: string; status: string; priority: string; due_at: string | null; owner_name: string | null; business_area_id: string | null; project_id: string | null };
type Decision = { id: string; title: string; description: string | null; status: string; requested_by: string | null; created_at: string; decided_at: string | null };

const PROJECT_STATUSES = ['planned', 'in_progress', 'at_risk', 'blocked', 'completed', 'cancelled'];
const TASK_STATUSES = ['new', 'planned', 'in_progress', 'waiting', 'blocked', 'review', 'done', 'cancelled'];

export default function ProjectsPage() {
  const [tab, setTab] = useState<'projects' | 'tasks' | 'decisions'>('projects');
  const [areas, setAreas] = useState<Area[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const [a, p, t, d] = await Promise.all([
      supabase.from('business_areas').select('id, name').order('name'),
      supabase.from('projects').select('*').order('created_at', { ascending: false }),
      supabase.from('tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('decisions').select('*').order('created_at', { ascending: false }),
    ]);
    setAreas(a.data || []);
    setProjects(p.data || []);
    setTasks(t.data || []);
    setDecisions(d.data || []);
    setLoading(false);
  }

  const areaName = (id: string | null) => areas.find((a) => a.id === id)?.name || '—';

  return (
    <CeoShell title="ביצוע וניהול פרויקטים" subtitle="פרויקטים, משימות והחלטות שממתינות לאישור">
      <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
        {(['projects', 'tasks', 'decisions'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} style={{ padding: '8px 16px', borderRadius: '8px', border: `1px solid ${tab === t ? ceo.accent : ceo.border}`, background: tab === t ? ceo.accentSoft : ceo.surface, fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}>
            {t === 'projects' ? `פרויקטים (${projects.length})` : t === 'tasks' ? `משימות (${tasks.length})` : `החלטות (${decisions.filter((d) => d.status === 'pending').length} ממתינות)`}
          </button>
        ))}
      </div>

      {loading && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>טוענים...</p>}

      {!loading && tab === 'projects' && <ProjectsTab projects={projects} areas={areas} areaName={areaName} reload={load} />}
      {!loading && tab === 'tasks' && <TasksTab tasks={tasks} areas={areas} projects={projects} areaName={areaName} reload={load} />}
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
    await supabase.from('projects').insert({ name: name.trim(), business_area_id: areaId || null, owner_name: owner.trim() || 'שירן דימור', due_at: dueAt ? new Date(dueAt).toISOString() : null });
    setSaving(false);
    setName(''); setAreaId(''); setDueAt(''); setShowForm(false);
    reload();
  }

  async function updateField(id: string, updates: Partial<Project>) {
    await supabase.from('projects').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id);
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
          <input placeholder="מנהל/ת" value={owner} onChange={(e) => setOwner(e.target.value)} style={inputStyle} />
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
                {areaName(p.business_area_id)} · מנהל/ת: {p.owner_name}{p.due_at ? ` · יעד: ${formatHeDate(p.due_at)}` : ''}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ flex: 1, height: '6px', background: ceo.borderSoft, borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${p.progress_pct}%`, background: b.color }} />
                </div>
                <input type="number" min={0} max={100} value={p.progress_pct} onChange={(e) => updateField(p.id, { progress_pct: Math.max(0, Math.min(100, Number(e.target.value))) })} style={{ width: '50px', fontSize: '11.5px', padding: '4px 6px', borderRadius: '6px', border: `1px solid ${ceo.border}` }} />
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

  async function create() {
    if (!title.trim()) return;
    setSaving(true);
    await supabase.from('tasks').insert({ title: title.trim(), business_area_id: areaId || null, project_id: projectId || null, owner_name: owner.trim() || null, priority, due_at: dueAt ? new Date(dueAt).toISOString() : null });
    setSaving(false);
    setTitle(''); setOwner(''); setDueAt(''); setShowForm(false);
    reload();
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from('tasks').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    reload();
  }

  const visible = filter === 'open' ? tasks.filter((t) => !['done', 'cancelled'].includes(t.status)) : tasks;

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
          <input placeholder="אחראי/ת" value={owner} onChange={(e) => setOwner(e.target.value)} style={inputStyle} />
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
            <div key={t.id} style={{ background: ceo.surface, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.title}</div>
                <div style={{ fontSize: '11px', color: overdue ? ceo.danger : ceo.textTertiary, fontWeight: overdue ? 700 : 400, marginTop: '2px' }}>
                  {areaName(t.business_area_id)} · {t.owner_name || 'ללא אחראי/ת'}{t.due_at ? ` · יעד: ${formatHeDate(t.due_at)}${overdue ? ' (באיחור)' : ''}` : ''}
                </div>
              </div>
              <span style={{ fontSize: '10.5px', fontWeight: 700, color: pb.color, background: pb.bg, padding: '3px 9px', borderRadius: '6px', flexShrink: 0 }}>{pb.label}</span>
              <select value={t.status} onChange={(e) => updateStatus(t.id, e.target.value)} style={{ fontSize: '11.5px', padding: '5px 8px', borderRadius: '6px', border: `1px solid ${ceo.border}`, cursor: 'pointer', flexShrink: 0 }}>
                {TASK_STATUSES.map((s) => <option key={s} value={s}>{statusBadge(s).label}</option>)}
              </select>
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
              {d.requested_by ? `מבקש/ת: ${d.requested_by} · ` : ''}{formatHeDate(d.created_at)}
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

const inputStyle: React.CSSProperties = { padding: '9px 12px', borderRadius: '8px', border: `1px solid ${ceo.border}`, fontSize: '13px', fontFamily: 'inherit' };
