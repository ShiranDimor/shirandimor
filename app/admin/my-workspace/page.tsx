'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo, priorityBadge, formatHeDate } from '@/lib/ceoTheme';

type Task = { id: string; title: string; status: string; priority: string; due_at: string | null; project_id: string | null };
type Decision = { id: string; title: string; status: string };

export default function MyWorkspacePage() {
  const [todayTasks, setTodayTasks] = useState<Task[]>([]);
  const [overdueTasks, setOverdueTasks] = useState<Task[]>([]);
  const [upcomingTasks, setUpcomingTasks] = useState<Task[]>([]);
  const [pendingDecisions, setPendingDecisions] = useState<Decision[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const [tasksRes, decisionsRes] = await Promise.all([
      supabase.from('tasks').select('id, title, description, status, priority, due_at, project_id').not('status', 'in', '(done,cancelled)').order('due_at', { ascending: true, nullsFirst: false }),
      supabase.from('decisions').select('id, title, status').eq('status', 'pending'),
    ]);
    const tasks = tasksRes.data || [];
    const now = new Date();
    const endOfToday = new Date(now); endOfToday.setHours(23, 59, 59, 999);

    setOverdueTasks(tasks.filter((t) => t.due_at && new Date(t.due_at) < now));
    setTodayTasks(tasks.filter((t) => t.due_at && new Date(t.due_at) >= now && new Date(t.due_at) <= endOfToday));
    setUpcomingTasks(tasks.filter((t) => !t.due_at || new Date(t.due_at) > endOfToday).slice(0, 10));
    setPendingDecisions(decisionsRes.data || []);
    setLoading(false);
  }

  const renderTaskRow = (t: Task) => {
    const pb = priorityBadge(t.priority);
    return (
      <div key={t.id} style={{ background: ceo.surface, padding: '11px 14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '13px', fontWeight: 600 }}>{t.title}</div>
          {/* הסיבה בשורה אחת (3.12: "לדבר עם יאיר בנוגע למה?") + קישור לכרטיס המנוי במשימות "לדבר עם" */}
          {(t as any).description && <div style={{ fontSize: '12px', color: ceo.textSecondary, marginTop: '2px' }}>{String((t as any).description).split('\n')[0].replace(/https?:\/\/\S+/g, '').slice(0, 160)}</div>}
          {/^לדבר עם /.test(t.title) && <a href={`/admin/retention?q=${encodeURIComponent(t.title.replace(/^לדבר עם /, '').replace(/\s+-\s+.*$/, '').trim())}`} style={{ fontSize: '12px', color: ceo.accent, fontWeight: 600, textDecoration: 'none' }}>לכרטיס המנוי ולנוסח מוכן לווטסאפ</a>}
        </div>
        {t.due_at && <span style={{ fontSize: '11px', color: ceo.textTertiary }}>{formatHeDate(t.due_at)}</span>}
        <span style={{ fontSize: '10.5px', fontWeight: 700, color: pb.color, background: pb.bg, padding: '3px 9px', borderRadius: '6px' }}>{pb.label}</span>
      </div>
    );
  };

  return (
    <CeoShell title="סביבת העבודה שלי" subtitle="רק מה שדורש את תשומת הלב שלך - לא כל מה שקיים בעסק">
      {loading && <p style={{ fontSize: '13px', color: ceo.textTertiary }}>טוענים...</p>}

      {!loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

          <Section title={`משימות באיחור (${overdueTasks.length})`} empty="אין משימות באיחור." rows={overdueTasks.map(renderTaskRow)} />
          <Section title={`המשימות שלי להיום (${todayTasks.length})`} empty="אין משימות עם יעד להיום." rows={todayTasks.map(renderTaskRow)} />

          <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '14px', padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
              <h2 style={{ margin: 0, fontSize: '14.5px', fontWeight: 700 }}>החלטות שממתינות לי ({pendingDecisions.length})</h2>
              <Link href="/admin/projects" style={{ fontSize: '12px', fontWeight: 600, color: ceo.accent }}>לכל ההחלטות ←</Link>
            </div>
            {pendingDecisions.length === 0 && <p style={{ fontSize: '12.5px', color: ceo.textTertiary }}>אין החלטות הממתינות לאישור.</p>}
            {pendingDecisions.map((d) => <div key={d.id} style={{ fontSize: '13px', padding: '8px 0', borderTop: `1px solid ${ceo.borderSoft}` }}>{d.title}</div>)}
          </div>

          <Section title="משימות קרובות" empty="אין משימות נוספות כרגע." rows={upcomingTasks.map(renderTaskRow)} />

        </div>
      )}
    </CeoShell>
  );
}

function Section({ title, empty, rows }: { title: string; empty: string; rows: React.ReactNode[] }) {
  return (
    <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '14px', padding: '18px 20px' }}>
      <h2 style={{ margin: '0 0 10px', fontSize: '14.5px', fontWeight: 700 }}>{title}</h2>
      {rows.length === 0 && <p style={{ fontSize: '12.5px', color: ceo.textTertiary }}>{empty}</p>}
      {rows.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: ceo.borderSoft, borderRadius: '8px', overflow: 'hidden' }}>{rows}</div>}
    </div>
  );
}
