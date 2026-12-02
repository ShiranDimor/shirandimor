'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo, statusBadge, priorityBadge, formatHeDate } from '@/lib/ceoTheme';

type Area = { id: string; name: string };
type Goal = { id: string; name: string; description: string | null; business_area_id: string | null; target_value: number | null; current_value: number | null; unit: string | null; period: string; end_at: string | null; data_source: string | null };
type Idea = { id: string; title: string; description: string | null; domain: string | null; potential: string | null; complexity: string | null; priority: string; status: string; owner_name: string | null; created_at: string };

const IDEA_STATUSES = ['new', 'evaluating', 'approved', 'in_progress', 'done', 'rejected'];

export default function GoalsPage() {
  const [tab, setTab] = useState<'metrics' | 'goals' | 'ideas'>('metrics');
  const [areas, setAreas] = useState<Area[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [approvedCount, setApprovedCount] = useState<number | null>(null);
  const [revenueTotal, setRevenueTotal] = useState<number | null>(null);
  const [revenueMonth, setRevenueMonth] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const { data: { session } } = await supabase.auth.getSession();
    const [a, g, i, approved, revenueRes] = await Promise.all([
      supabase.from('business_areas').select('id, name').order('name'),
      supabase.from('goals').select('*').order('created_at', { ascending: false }),
      supabase.from('ideas').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'subscriber').eq('subscription_status', 'active'),
      fetch('/api/admin/revenue-projection', { headers: { Authorization: `Bearer ${session?.access_token}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    setAreas(a.data || []);
    setGoals(g.data || []);
    setIdeas(i.data || []);
    setApprovedCount(approved.count ?? null);
    setRevenueTotal(revenueRes?.totalAmount ?? null);
    setRevenueMonth(revenueRes?.month || '');
    setLoading(false);
  }

  const areaName = (id: string | null) => areas.find((x) => x.id === id)?.name || '—';

  return (
    <CeoShell title="יעדים, ביצועים ופיתוח עסקי" subtitle="מדדים אמיתיים מהמערכת, יעדים מותאמים אישית ורעיונות לפיתוח העסק">
      <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
        {(['metrics', 'goals', 'ideas'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} style={{ padding: '8px 16px', borderRadius: '8px', border: `1px solid ${tab === t ? ceo.accent : ceo.border}`, background: tab === t ? ceo.accentSoft : ceo.surface, fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}>
            {t === 'metrics' ? 'מדדי ליבה חיים' : t === 'goals' ? `יעדים (${goals.length})` : `רעיונות (${ideas.length})`}
          </button>
        ))}
      </div>

      {loading && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>טוענים...</p>}

      {!loading && tab === 'metrics' && (
        <div>
          <p style={{ fontSize: '12px', color: ceo.textTertiary, marginBottom: '14px' }}>נשלף ישירות ממסד הנתונים האמיתי של האתר - לא יעד שהוגדר ידנית.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '13px', padding: '18px 20px' }}>
              <div style={{ fontSize: '12px', color: ceo.textTertiary, fontWeight: 600, marginBottom: '8px' }}>מנויים פעילים כרגע</div>
              <div style={{ fontSize: '28px', fontWeight: 800 }}>{approvedCount ?? '—'}</div>
              <div style={{ fontSize: '11px', color: ceo.textTertiary, marginTop: '4px' }}>מקור: טבלת המנויים · עכשיו</div>
            </div>
            <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '13px', padding: '18px 20px' }}>
              <div style={{ fontSize: '12px', color: ceo.textTertiary, fontWeight: 600, marginBottom: '8px' }}>הכנסה חודשית משוערת</div>
              <div style={{ fontSize: '28px', fontWeight: 800 }}>{revenueTotal != null ? `₪${revenueTotal.toLocaleString('he-IL')}` : '—'}</div>
              <div style={{ fontSize: '11px', color: ceo.textTertiary, marginTop: '4px' }}>מקור: דוח ההכנסות {revenueMonth ? `· ${revenueMonth}` : ''}</div>
            </div>
          </div>
        </div>
      )}

      {!loading && tab === 'goals' && <GoalsTab goals={goals} areas={areas} areaName={areaName} reload={load} />}
      {!loading && tab === 'ideas' && <IdeasTab ideas={ideas} reload={load} />}
    </CeoShell>
  );
}

function GoalsTab({ goals, areas, areaName, reload }: { goals: Goal[]; areas: Area[]; areaName: (id: string | null) => string; reload: () => void }) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [areaId, setAreaId] = useState('');
  const [targetValue, setTargetValue] = useState('');
  const [currentValue, setCurrentValue] = useState('');
  const [unit, setUnit] = useState('');
  const [period, setPeriod] = useState('quarterly');
  const [saving, setSaving] = useState(false);

  async function create() {
    if (!name.trim()) return;
    setSaving(true);
    await supabase.from('goals').insert({
      name: name.trim(), business_area_id: areaId || null, period,
      target_value: targetValue ? Number(targetValue) : null,
      current_value: currentValue ? Number(currentValue) : null,
      unit: unit.trim() || null, data_source: 'הוזן ידנית',
    });
    setSaving(false);
    setName(''); setTargetValue(''); setCurrentValue(''); setUnit(''); setShowForm(false);
    reload();
  }

  return (
    <div>
      <button onClick={() => setShowForm((v) => !v)} style={{ marginBottom: '14px', padding: '8px 16px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>+ יעד חדש</button>
      {showForm && (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '16px', marginBottom: '16px', display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px' }}>
          <input placeholder="שם היעד" value={name} onChange={(e) => setName(e.target.value)} style={{ ...inputStyle, gridColumn: 'span 3' }} />
          <select value={areaId} onChange={(e) => setAreaId(e.target.value)} style={inputStyle}>
            <option value="">תחום עסק</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <select value={period} onChange={(e) => setPeriod(e.target.value)} style={inputStyle}>
            <option value="monthly">חודשי</option>
            <option value="quarterly">רבעוני</option>
            <option value="yearly">שנתי</option>
          </select>
          <input placeholder="יחידת מידה (למשל מנויים, ₪)" value={unit} onChange={(e) => setUnit(e.target.value)} style={inputStyle} />
          <input placeholder="ערך נוכחי" type="number" value={currentValue} onChange={(e) => setCurrentValue(e.target.value)} style={inputStyle} />
          <input placeholder="ערך יעד" type="number" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} style={inputStyle} />
          <button onClick={create} disabled={saving || !name.trim()} style={{ padding: '9px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>{saving ? 'שומרים...' : 'יצירה'}</button>
        </div>
      )}

      {goals.length === 0 && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>אין עדיין נתונים להצגה.</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {goals.map((g) => {
          const pct = g.target_value && g.current_value != null ? Math.max(0, Math.min(100, (g.current_value / g.target_value) * 100)) : null;
          return (
            <div key={g.id} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '14px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <div style={{ fontSize: '14px', fontWeight: 700 }}>{g.name}</div>
                {pct != null && <div style={{ fontSize: '12px', color: ceo.textTertiary }}>{g.current_value} / {g.target_value} {g.unit || ''}</div>}
              </div>
              <div style={{ fontSize: '11.5px', color: ceo.textTertiary, marginBottom: '8px' }}>{areaName(g.business_area_id)} · {g.period === 'monthly' ? 'חודשי' : g.period === 'quarterly' ? 'רבעוני' : 'שנתי'}{g.data_source ? ` · מקור: ${g.data_source}` : ''}</div>
              {pct != null && (
                <div style={{ height: '7px', background: ceo.borderSoft, borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${pct}%`, background: ceo.accent }} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function IdeasTab({ ideas, reload }: { ideas: Idea[]; reload: () => void }) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [domain, setDomain] = useState('');
  const [potential, setPotential] = useState('');
  const [priority, setPriority] = useState('medium');
  const [saving, setSaving] = useState(false);

  async function create() {
    if (!title.trim()) return;
    setSaving(true);
    await supabase.from('ideas').insert({ title: title.trim(), domain: domain.trim() || null, potential: potential.trim() || null, priority });
    setSaving(false);
    setTitle(''); setDomain(''); setPotential(''); setShowForm(false);
    reload();
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from('ideas').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    reload();
  }

  return (
    <div>
      <button onClick={() => setShowForm((v) => !v)} style={{ marginBottom: '14px', padding: '8px 16px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>+ רעיון חדש</button>
      {showForm && (
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '16px', marginBottom: '16px', display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px' }}>
          <input placeholder="שם הרעיון" value={title} onChange={(e) => setTitle(e.target.value)} style={{ ...inputStyle, gridColumn: 'span 3' }} />
          <input placeholder="תחום" value={domain} onChange={(e) => setDomain(e.target.value)} style={inputStyle} />
          <input placeholder="פוטנציאל" value={potential} onChange={(e) => setPotential(e.target.value)} style={inputStyle} />
          <select value={priority} onChange={(e) => setPriority(e.target.value)} style={inputStyle}>
            {['critical', 'high', 'medium', 'low'].map((p) => <option key={p} value={p}>{priorityBadge(p).label}</option>)}
          </select>
          <button onClick={create} disabled={saving || !title.trim()} style={{ padding: '9px', borderRadius: '8px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>{saving ? 'שומרים...' : 'יצירה'}</button>
        </div>
      )}

      {ideas.length === 0 && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>אין עדיין נתונים להצגה.</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: ceo.borderSoft, borderRadius: '10px', overflow: 'hidden' }}>
        {ideas.map((idea) => {
          const pb = priorityBadge(idea.priority);
          return (
            <div key={idea.id} style={{ background: ceo.surface, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 600 }}>{idea.title}</div>
                <div style={{ fontSize: '11px', color: ceo.textTertiary, marginTop: '2px' }}>{idea.domain || 'ללא תחום'}{idea.potential ? ` · ${idea.potential}` : ''} · {formatHeDate(idea.created_at)}</div>
              </div>
              <span style={{ fontSize: '10.5px', fontWeight: 700, color: pb.color, background: pb.bg, padding: '3px 9px', borderRadius: '6px', flexShrink: 0 }}>{pb.label}</span>
              <select value={idea.status} onChange={(e) => updateStatus(idea.id, e.target.value)} style={{ fontSize: '11.5px', padding: '5px 8px', borderRadius: '6px', border: `1px solid ${ceo.border}`, cursor: 'pointer', flexShrink: 0 }}>
                {IDEA_STATUSES.map((s) => <option key={s} value={s}>{statusBadge(s).label}</option>)}
              </select>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = { padding: '9px 12px', borderRadius: '8px', border: `1px solid ${ceo.border}`, fontSize: '13px', fontFamily: 'inherit' };
