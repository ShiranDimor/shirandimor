'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo, statusBadge, priorityBadge, formatHeDate, formatHeDateTime } from '@/lib/ceoTheme';
import { logActivity } from '@/lib/ceoActivityLog';

type Area = { id: string; name: string };
type Goal = { id: string; name: string; description: string | null; business_area_id: string | null; target_value: number | null; current_value: number | null; unit: string | null; period: string; end_at: string | null; data_source: string | null };
type Idea = { id: string; title: string; description: string | null; domain: string | null; potential: string | null; complexity: string | null; priority: string; status: string; owner_name: string | null; created_at: string };

const IDEA_STATUSES = ['new', 'evaluating', 'approved', 'in_progress', 'done', 'rejected'];

export default function GoalsPage() {
  const [tab, setTab] = useState<'metrics' | 'goals' | 'ideas' | 'reports'>('goals');
  const [areas, setAreas] = useState<Area[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [live, setLive] = useState<Record<string, { current: number | null; sort: number }>>({});
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [approvedCount, setApprovedCount] = useState<number | null>(null);
  const [revenueTotal, setRevenueTotal] = useState<number | null>(null);
  const [revenueMonth, setRevenueMonth] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const { data: { session } } = await supabase.auth.getSession();
    // 16.12 (שירן: "העמוד לא מדויק"): הערך הנוכחי של כל יעד מגיע מאותו מקור כמו הלוח הראשי (ceo-metrics), לא מעמודה ריקה
    fetch('/api/admin/ceo-metrics', { headers: { Authorization: `Bearer ${session?.access_token}` } }).then((r) => (r.ok ? r.json() : null)).then((m) => {
      if (!m?.goals) return;
      const map: Record<string, { current: number | null; sort: number }> = {};
      (m.goals as { key: string; current: number | null }[]).forEach((x, idx) => { map[x.key] = { current: x.current, sort: idx }; });
      setLive(map);
    }).catch(() => {});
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
      <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
        {(['metrics', 'goals', 'ideas', 'reports'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} style={{ padding: '8px 16px', borderRadius: '8px', border: `1px solid ${tab === t ? ceo.accent : ceo.border}`, background: tab === t ? ceo.accentSoft : ceo.surface, fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}>
            {t === 'metrics' ? 'מדדי ליבה חיים' : t === 'goals' ? `יעדים (${goals.length})` : t === 'ideas' ? `רעיונות (${ideas.length})` : 'דוחות ויומן פעילות'}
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
              <div style={{ fontSize: '28px', fontWeight: 800 }}>{live.paying?.current ?? approvedCount ?? '—'}</div>
              <div style={{ fontSize: '11px', color: ceo.textTertiary, marginTop: '4px' }}>כולל מנויי ₪1 · אותו מספר כמו בלוח</div>
            </div>
            <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '13px', padding: '18px 20px' }}>
              <div style={{ fontSize: '12px', color: ceo.textTertiary, fontWeight: 600, marginBottom: '8px' }}>הכנסה חודשית חוזרת</div>
              <div style={{ fontSize: '28px', fontWeight: 800 }}>{live.mrr?.current != null ? `₪${Math.round(live.mrr.current).toLocaleString('he-IL')}` : revenueTotal != null ? `₪${revenueTotal.toLocaleString('he-IL')}` : '—'}</div>
              <div style={{ fontSize: '11px', color: ceo.textTertiary, marginTop: '4px' }}>אותו מספר כמו בלוח{revenueMonth ? ` · ${revenueMonth}` : ''}</div>
            </div>
          </div>
        </div>
      )}

      {!loading && tab === 'goals' && <GoalsTab goals={goals} live={live} areas={areas} areaName={areaName} reload={load} />}
      {!loading && tab === 'ideas' && <IdeasTab ideas={ideas} reload={load} />}
      {!loading && tab === 'reports' && <ReportsTab />}
    </CeoShell>
  );
}

function GoalsTab({ goals, live, areas, areaName, reload }: { goals: Goal[]; live: Record<string, { current: number | null; sort: number }>; areas: Area[]; areaName: (id: string | null) => string; reload: () => void }) {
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
    const { data } = await supabase.from('goals').insert({
      name: name.trim(), business_area_id: areaId || null, period,
      target_value: targetValue ? Number(targetValue) : null,
      current_value: currentValue ? Number(currentValue) : null,
      unit: unit.trim() || null, data_source: 'הוזן ידנית',
    }).select('id').single();
    if (data) logActivity('יצירת יעד', 'goal', data.id, { name: name.trim() });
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
        {[...goals].sort((a, b) => (live[(a.data_source || '').replace('business_goals:', '')]?.sort ?? 99) - (live[(b.data_source || '').replace('business_goals:', '')]?.sort ?? 99)).map((g) => {
          const key = (g.data_source || '').startsWith('business_goals:') ? (g.data_source as string).slice('business_goals:'.length) : null;
          const cur = key ? live[key]?.current ?? null : g.current_value;
          const fmtN = (n: number) => (g.unit === '₪' ? `₪${Math.round(n).toLocaleString('he-IL')}` : `${Math.round(n * 10) / 10}${g.unit === '%' ? '%' : ''}`);
          const down = key === 'churn' || key === 'cost_per_sub';
          const pct = !down && g.target_value && cur != null ? Math.max(0, Math.min(100, (cur / Number(g.target_value)) * 100)) : null;
          const source = key === 'channel_followers' ? 'מתעדכן ידנית בעמוד הערוץ' : key ? 'מחושב אוטומטית מהאתר' : 'הוזן ידנית';
          return (
            <div key={g.id} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '14px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginBottom: '6px' }}>
                <div style={{ fontSize: '14px', fontWeight: 700 }}>{g.name}</div>
                <div style={{ fontSize: '14px', fontWeight: 700, color: down && cur != null ? (cur <= Number(g.target_value) ? ceo.success : ceo.danger) : undefined }}>{cur != null ? fmtN(cur) : <span style={{ fontSize: 12.5, fontWeight: 400, color: ceo.textTertiary }}>אין עדיין נתונים להצגה</span>}<span style={{ fontSize: 12.5, fontWeight: 400, color: ceo.textTertiary }}> · {down ? 'לא יותר מ-' : 'יעד '}{g.target_value != null ? fmtN(Number(g.target_value)) : '—'}</span></div>
              </div>
              <div style={{ fontSize: '11.5px', color: ceo.textTertiary, marginBottom: '8px' }}>{source}{g.end_at ? ` · עד ${new Date(g.end_at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' })}` : ''}</div>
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
    const { data } = await supabase.from('ideas').insert({ title: title.trim(), domain: domain.trim() || null, potential: potential.trim() || null, priority }).select('id').single();
    if (data) logActivity('יצירת רעיון', 'idea', data.id, { title: title.trim() });
    setSaving(false);
    setTitle(''); setDomain(''); setPotential(''); setShowForm(false);
    reload();
  }

  async function updateStatus(id: string, status: string) {
    await supabase.from('ideas').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    logActivity('שינוי סטטוס רעיון', 'idea', id, { status });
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
              <select value={idea.status} onChange={(e) => updateStatus(idea.id, e.target.value)} style={{ fontSize: '11.5px', padding: '5px 8px', borderRadius: '6px', border: `1px solid ${ceo.border}`, cursor: 'pointer', flexShrink: 0, background: ceo.surfaceRaised, color: ceo.textPrimary, colorScheme: 'light' }}>
                {IDEA_STATUSES.map((s) => <option key={s} value={s}>{statusBadge(s).label}</option>)}
              </select>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type ActivityEntry = { id: string; actor_type: string; actor_name: string; action: string; entity_type: string | null; created_at: string };

function ReportsTab() {
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [loading, setLoading] = useState(true);
  const [tasksDone, setTasksDone] = useState(0);
  const [projectsCompleted, setProjectsCompleted] = useState(0);
  const [decisionsDecided, setDecisionsDecided] = useState(0);
  const [processRunsDone, setProcessRunsDone] = useState(0);
  const [log, setLog] = useState<ActivityEntry[]>([]);

  useEffect(() => { load(); }, [period]);

  async function load() {
    setLoading(true);
    const since = new Date();
    if (period === 'week') since.setDate(since.getDate() - 7);
    else since.setMonth(since.getMonth() - 1);
    const sinceIso = since.toISOString();

    const [t, p, d, pr, l] = await Promise.all([
      supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('status', 'done').gte('updated_at', sinceIso),
      supabase.from('projects').select('id', { count: 'exact', head: true }).eq('status', 'completed').gte('updated_at', sinceIso),
      supabase.from('decisions').select('id', { count: 'exact', head: true }).not('decided_at', 'is', null).gte('decided_at', sinceIso),
      supabase.from('process_runs').select('id', { count: 'exact', head: true }).not('completed_at', 'is', null).gte('completed_at', sinceIso),
      supabase.from('ceo_activity_log').select('*').order('created_at', { ascending: false }).limit(50),
    ]);
    setTasksDone(t.count ?? 0);
    setProjectsCompleted(p.count ?? 0);
    setDecisionsDecided(d.count ?? 0);
    setProcessRunsDone(pr.count ?? 0);
    setLog(l.data || []);
    setLoading(false);
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
        {(['week', 'month'] as const).map((p) => (
          <button key={p} onClick={() => setPeriod(p)} style={{ padding: '7px 14px', borderRadius: '7px', border: `1px solid ${period === p ? ceo.accent : ceo.border}`, background: period === p ? ceo.accentSoft : ceo.surface, fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>
            {p === 'week' ? '7 ימים אחרונים' : '30 יום אחרונים'}
          </button>
        ))}
      </div>

      {loading && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>טוענים...</p>}

      {!loading && (
        <>
          <div style={{ fontSize: '12.5px', fontWeight: 700, color: ceo.textSecondary, margin: '6px 0' }}>סיכום התקופה - נספר אמיתי ממה שנסגר בפועל</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '22px' }}>
            {[
              { label: 'משימות שהושלמו', value: tasksDone },
              { label: 'פרויקטים שהושלמו', value: projectsCompleted },
              { label: 'החלטות שהוכרעו', value: decisionsDecided },
              { label: 'הרצות תהליך שהושלמו', value: processRunsDone },
            ].map((s) => (
              <div key={s.label} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '12px', padding: '14px 16px' }}>
                <div style={{ fontSize: '22px', fontWeight: 800 }}>{s.value}</div>
                <div style={{ fontSize: '11.5px', color: ceo.textTertiary, marginTop: '4px' }}>{s.label}</div>
              </div>
            ))}
          </div>

          <div style={{ fontSize: '12.5px', fontWeight: 700, color: ceo.textSecondary, margin: '6px 0' }}>יומן פעילות אחרון</div>
          {log.length === 0 && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>אין עדיין נתונים להצגה - שום פעולה לא נרשמה עדיין.</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: ceo.borderSoft, borderRadius: '10px', overflow: 'hidden' }}>
            {log.map((e) => (
              <div key={e.id} style={{ background: ceo.surface, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '12.5px' }}>
                <div><span style={{ fontWeight: 600 }}>{e.actor_name}</span> · {e.action}</div>
                <div style={{ color: ceo.textTertiary, flexShrink: 0 }}>{formatHeDateTime(e.created_at)}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = { padding: '9px 12px', borderRadius: '8px', border: `1px solid ${ceo.border}`, fontSize: '13px', fontFamily: 'inherit', background: ceo.surfaceRaised, color: ceo.textPrimary, colorScheme: 'light' };
