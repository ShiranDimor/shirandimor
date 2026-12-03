'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';
import { logActivity } from '@/lib/ceoActivityLog';

type Kind = 'task' | 'project' | 'decision' | 'idea';

const KIND_LABELS: Record<Kind, string> = { task: 'משימה', project: 'פרויקט', decision: 'החלטה', idea: 'רעיון' };

export default function QuickCreateModal({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<Kind>('task');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [areas, setAreas] = useState<{ id: string; name: string }[]>([]);
  const [areaId, setAreaId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('business_areas').select('id, name').order('name').then(({ data }) => setAreas(data || []));
  }, []);

  async function create() {
    if (!title.trim()) { setError('חובה שם/כותרת'); return; }
    setSaving(true);
    setError('');
    let result;
    if (kind === 'task') {
      result = await supabase.from('tasks').insert({ title: title.trim(), business_area_id: areaId || null }).select('id').single();
    } else if (kind === 'project') {
      result = await supabase.from('projects').insert({ name: title.trim(), description: description.trim() || null, business_area_id: areaId || null }).select('id').single();
    } else if (kind === 'decision') {
      result = await supabase.from('decisions').insert({ title: title.trim(), description: description.trim() || null, business_area_id: areaId || null, requested_by: 'שירן דימור' }).select('id').single();
    } else {
      result = await supabase.from('ideas').insert({ title: title.trim(), description: description.trim() || null }).select('id').single();
    }
    setSaving(false);
    if (result.error) { setError('שגיאה: ' + result.error.message); return; }
    if (result.data) logActivity(`יצירה מהירה - ${KIND_LABELS[kind]}`, kind, result.data.id, { title: title.trim() });
    onClose();
  }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '14px', padding: '22px', width: '100%', maxWidth: '440px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '15px', fontWeight: 700, color: ceo.textPrimary }}>יצירה מהירה</h3>

        <div style={{ display: 'flex', gap: '6px', marginBottom: '14px' }}>
          {(Object.keys(KIND_LABELS) as Kind[]).map((k) => (
            <button key={k} onClick={() => setKind(k)} style={{ flex: 1, padding: '7px', borderRadius: '7px', border: `1px solid ${kind === k ? ceo.accent : ceo.border}`, background: kind === k ? ceo.accentSoft : ceo.surface, color: ceo.textPrimary, fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>

        <input autoFocus placeholder={kind === 'task' ? 'שם המשימה' : kind === 'project' ? 'שם הפרויקט' : kind === 'decision' ? 'כותרת ההחלטה' : 'שם הרעיון'} value={title} onChange={(e) => setTitle(e.target.value)} style={inputStyle} />

        {kind !== 'task' && (
          <textarea placeholder="תיאור (לא חובה)" value={description} onChange={(e) => setDescription(e.target.value)} style={{ ...inputStyle, minHeight: '70px', resize: 'vertical', marginTop: '8px' }} />
        )}

        {kind !== 'idea' && (
          <select value={areaId} onChange={(e) => setAreaId(e.target.value)} style={{ ...inputStyle, marginTop: '8px' }}>
            <option value="">תחום עסק (לא חובה)</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        )}

        {error && <p style={{ color: ceo.danger, fontSize: '12px', margin: '8px 0 0' }}>{error}</p>}

        <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
          <button onClick={create} disabled={saving} style={{ flex: 1, padding: '10px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}>{saving ? 'שומרים...' : 'יצירה'}</button>
          <button onClick={onClose} style={{ padding: '10px 16px', borderRadius: '8px', border: `1px solid ${ceo.border}`, background: ceo.surface, color: ceo.textPrimary, fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}>ביטול</button>
        </div>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = { width: '100%', padding: '10px 12px', borderRadius: '8px', border: `1px solid ${ceo.border}`, fontSize: '13px', fontFamily: 'inherit', background: ceo.surfaceRaised, color: ceo.textPrimary, colorScheme: 'light' };
