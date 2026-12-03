'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo, statusBadge } from '@/lib/ceoTheme';
import { logActivity } from '@/lib/ceoActivityLog';

type Area = {
  id: string;
  name: string;
  description: string | null;
  owner_name: string;
  status: string;
  openTasks: number;
  overdueTasks: number;
  activeProjects: number;
};

export default function BusinessAreasPage() {
  const [areas, setAreas] = useState<Area[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [ownerName, setOwnerName] = useState('שירן דימור');
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const [areasRes, tasksRes, projectsRes] = await Promise.all([
      supabase.from('business_areas').select('*').order('created_at'),
      supabase.from('tasks').select('business_area_id, status, due_at'),
      supabase.from('projects').select('business_area_id, status'),
    ]);
    const rawAreas = areasRes.data || [];
    const tasks = tasksRes.data || [];
    const projects = projectsRes.data || [];

    setAreas(rawAreas.map((a) => ({
      ...a,
      openTasks: tasks.filter((t) => t.business_area_id === a.id && !['done', 'cancelled'].includes(t.status)).length,
      overdueTasks: tasks.filter((t) => t.business_area_id === a.id && t.due_at && new Date(t.due_at).getTime() < Date.now() && !['done', 'cancelled'].includes(t.status)).length,
      activeProjects: projects.filter((p) => p.business_area_id === a.id && !['completed', 'cancelled'].includes(p.status)).length,
    })));
    setLoading(false);
  }

  async function createArea() {
    if (!name.trim()) return;
    setSaving(true);
    const { data } = await supabase.from('business_areas').insert({ name: name.trim(), description: description.trim() || null, owner_name: ownerName.trim() || 'שירן דימור' }).select('id').single();
    if (data) logActivity('יצירת תחום עסק', 'business_area', data.id, { name: name.trim() });
    setSaving(false);
    setName(''); setDescription(''); setShowForm(false);
    load();
  }

  async function toggleStatus(area: Area) {
    const next = area.status === 'active' ? 'paused' : 'active';
    await supabase.from('business_areas').update({ status: next, updated_at: new Date().toISOString() }).eq('id', area.id);
    logActivity(next === 'paused' ? 'השהיית תחום עסק' : 'הפעלת תחום עסק', 'business_area', area.id, { name: area.name });
    load();
  }

  return (
    <CeoShell
      title="מבנה העסק"
      subtitle="תחומי האחריות בעסק, מי אחראי/ת על כל תחום, ומה המצב שלו"
      headerActions={
        <button onClick={() => setShowForm((v) => !v)} style={{ display: 'flex', alignItems: 'center', gap: '7px', background: ceo.accent, border: 'none', borderRadius: '9px', padding: '9px 16px', fontSize: '12.5px', fontWeight: 700, color: '#fff', cursor: 'pointer' }}>
          + תחום עסק חדש
        </button>
      }
    >
      {showForm && (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '14px', padding: '18px 20px', marginBottom: '20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
            <input placeholder="שם התחום" value={name} onChange={(e) => setName(e.target.value)} style={inputStyle} />
            <input placeholder="אחראי/ת" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} style={inputStyle} />
          </div>
          <textarea placeholder="תיאור (לא חובה)" value={description} onChange={(e) => setDescription(e.target.value)} style={{ ...inputStyle, width: '100%', minHeight: '70px', marginBottom: '10px', resize: 'vertical' }} />
          <button onClick={createArea} disabled={saving || !name.trim()} style={{ padding: '9px 18px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>
            {saving ? 'שומרים...' : 'יצירה'}
          </button>
        </div>
      )}

      {loading && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>טוענים...</p>}
      {!loading && areas.length === 0 && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>אין עדיין נתונים להצגה.</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
        {areas.map((a) => {
          const atRisk = a.overdueTasks > 0;
          return (
            <div key={a.id} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '14px', padding: '18px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                <div style={{ fontSize: '15px', fontWeight: 700 }}>{a.name}</div>
                <span style={{ fontSize: '11px', fontWeight: 700, color: a.status === 'active' ? ceo.success : ceo.neutral, background: a.status === 'active' ? ceo.successBg : ceo.neutralBg, padding: '3px 9px', borderRadius: '6px' }}>
                  {a.status === 'active' ? 'פעיל' : a.status === 'paused' ? 'מושהה' : 'בארכיון'}
                </span>
              </div>
              {a.description && <p style={{ fontSize: '12.5px', color: ceo.textSecondary, margin: '0 0 12px', lineHeight: 1.6 }}>{a.description}</p>}
              <div style={{ fontSize: '12px', color: ceo.textTertiary, marginBottom: '12px' }}>אחראי/ת: {a.owner_name}</div>
              <div style={{ display: 'flex', gap: '16px', fontSize: '12px', marginBottom: '14px' }}>
                <div><span style={{ fontWeight: 700 }}>{a.openTasks}</span> משימות פתוחות</div>
                <div style={{ color: atRisk ? ceo.danger : ceo.textTertiary, fontWeight: atRisk ? 700 : 400 }}>{a.overdueTasks} באיחור</div>
                <div><span style={{ fontWeight: 700 }}>{a.activeProjects}</span> פרויקטים פעילים</div>
              </div>
              <button onClick={() => toggleStatus(a)} style={{ fontSize: '11.5px', padding: '6px 12px', borderRadius: '7px', border: `1px solid ${ceo.border}`, background: ceo.surface, cursor: 'pointer' }}>
                {a.status === 'active' ? 'השהיה' : 'הפעלה מחדש'}
              </button>
            </div>
          );
        })}
      </div>
    </CeoShell>
  );
}

const inputStyle: React.CSSProperties = { padding: '9px 12px', borderRadius: '8px', border: `1px solid ${ceo.border}`, fontSize: '13px', fontFamily: 'inherit', background: ceo.surfaceRaised, color: ceo.textPrimary, colorScheme: 'light' };
