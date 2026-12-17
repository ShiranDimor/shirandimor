'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import DailyChecklist from '@/components/admin/DailyChecklist';
import BusinessPulse from '@/components/admin/ceo/BusinessPulse';
import CeoShell from '@/components/admin/ceo/CeoShell';
import GlobalSearch from '@/components/admin/ceo/GlobalSearch';
import QuickCreateModal from '@/components/admin/ceo/QuickCreateModal';
import CeoCharts from '@/components/admin/ceo/CeoCharts';
import { ceo, statusBadge, formatHeDate, formatHeDateTime } from '@/lib/ceoTheme';

type AttentionItem = {
  id: string;
  text: string;
  source: string;
  owner: string | null;
  createdAt: string;
  badge: string;
  badgeColor: string;
  badgeBg: string;
  href: string;
};

export default function AdminDashboard() {
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [showQuickCreate, setShowQuickCreate] = useState(false);

  // מדדי ליבה חדשים - משימות/פרויקטים/החלטות/תחומים/אוטומציות (ר' migrations/20261202_ceo_dashboard_core.sql)
  const [openTasksCount, setOpenTasksCount] = useState(0);
  const [overdueTasksCount, setOverdueTasksCount] = useState(0);
  const [activeProjectsCount, setActiveProjectsCount] = useState(0);
  const [atRiskProjectsCount, setAtRiskProjectsCount] = useState(0);
  const [pendingDecisionsCount, setPendingDecisionsCount] = useState(0);
  const [attentionAreasCount, setAttentionAreasCount] = useState(0);
  const [totalAreasCount, setTotalAreasCount] = useState(0);
  const [staleAutomationsCount, setStaleAutomationsCount] = useState(0);
  const [attentionItems, setAttentionItems] = useState<AttentionItem[]>([]);
  const [areaHealth, setAreaHealth] = useState<Record<string, { metric: string; state: 'good' | 'warn' | 'bad' }>>({});
  // הסקירה של הבוקר (סוכן "סקירה יומית", כל בוקר 07:41) ודוח השיווק האחרון
  const [review, setReview] = useState<{ review_date: string; headline: string | null; numbers: string | null; decision: string | null; calendar: string | null; agents_did: string | null; social_ads: string | null; weekly: string | null } | null>(null);
  const [areaRows, setAreaRows] = useState<{ id: string; name: string; owner_name: string; open: number; overdue: number; activeProjects: number; status: string }[]>([]);
  const [projectRows, setProjectRows] = useState<{ id: string; name: string; status: string; progress_pct: number; due_at: string | null; areaName: string }[]>([]);

  // נתוני "שאר האתר" - בדיוק מה שהיה קיים בלוח הניהול הישן, רק מוצג עכשיו כקיצורי דרך
  const [approvedCount, setApprovedCount] = useState(0);
  const [openTradesCount, setOpenTradesCount] = useState(0);
  const [abandonedTotal, setAbandonedTotal] = useState(0);
  const [abandonedUnread, setAbandonedUnread] = useState(0);
  const [livesCount, setLivesCount] = useState(0);
  const [liveRegistrationsTotal, setLiveRegistrationsTotal] = useState(0);
  const [revenueTotal, setRevenueTotal] = useState(0);
  const [mentoringPending, setMentoringPending] = useState(0);
  // מנויים פעילים שעוד לא אישרו את ההסכם (שירן 5.12: במקום משימה ביומן - הלוח מזכיר לבד).
  // רק מי שהצטרף לפני יותר מיומיים - קודם לזה סביר שעוד לא נכנס לאתר בכלל
  const [termsMissing, setTermsMissing] = useState(0);
  const [tasksCount, setTasksCount] = useState<number | null>(null);
  const [enabledAutomationsCount, setEnabledAutomationsCount] = useState(0);

  const [sendingSummary, setSendingSummary] = useState(false);
  const [summaryMessage, setSummaryMessage] = useState('');
  const [summaryMonth, setSummaryMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [summaryAudience, setSummaryAudience] = useState<'traders' | 'updates'>('traders');
  const [sendingStopLossTest, setSendingStopLossTest] = useState(false);
  const [stopLossTestMessage, setStopLossTestMessage] = useState('');
  const [sendingPushReminder, setSendingPushReminder] = useState(false);
  const [pushReminderMessage, setPushReminderMessage] = useState('');

  async function handleSendMonthlySummary() {
    setSendingSummary(true);
    setSummaryMessage('');
    const waWindow = window.open('', '_blank');
    const { data: { session } } = await supabase.auth.getSession();
    try {
      const res = await fetch('/api/admin/send-monthly-summary', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: summaryMonth, audience: summaryAudience }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSummaryMessage('שגיאה: ' + (data.error || 'לא הצלחנו לשלוח'));
        waWindow?.close();
      } else {
        setSummaryMessage(`נשלח למייל, התמונה ירדה למכשיר ונפתח וואטסאפ עם טקסט מוכן · ${data.openedThisWeekStillOpen} עסקאות פתוחות · ${data.closedThisWeek} נסגרו החודש`);
        if (data.imageBase64) {
          const link = document.createElement('a');
          link.href = `data:image/png;base64,${data.imageBase64}`;
          link.download = 'סיכום-החודש.png';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
        if (data.whatsappText && waWindow) {
          waWindow.location.href = `https://wa.me/972529115377?text=${encodeURIComponent(data.whatsappText)}`;
        } else if (data.whatsappText) {
          setSummaryMessage((prev) => `${prev} · הדפדפן חסם את פתיחת הטאב - נסי שוב או אשרי חלונות קופצים לאתר`);
        }
      }
    } catch (e) {
      waWindow?.close();
      setSummaryMessage('שגיאה בשליחת הסיכום');
    }
    setSendingSummary(false);
  }

  async function handleSendStopLossTest() {
    setSendingStopLossTest(true);
    setStopLossTestMessage('');
    const { data: { session } } = await supabase.auth.getSession();
    try {
      const res = await fetch('/api/admin/test-stop-loss-alert', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}` } });
      const data = await res.json();
      setStopLossTestMessage(res.ok ? 'נשלחו 2 דוגמאות לכתובת הבדיקה' : 'שגיאה: ' + (data.error || 'לא הצלחנו לשלוח'));
    } catch (e) {
      setStopLossTestMessage('שגיאה בשליחת הדוגמה');
    }
    setSendingStopLossTest(false);
  }

  async function handleSendPushReminder() {
    setSendingPushReminder(true);
    setPushReminderMessage('');
    const { data: { session } } = await supabase.auth.getSession();
    try {
      const res = await fetch('/api/admin/send-push-reminder', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}` } });
      const data = await res.json();
      setPushReminderMessage(
        res.ok
          ? `נשלח ל-${data.sent} מנויים שעדיין לא הפעילו התראות (${data.skipped} כבר הפעילו - לא קיבלו שוב)`
          : 'שגיאה: ' + (data.error || 'לא הצלחנו לשלוח')
      );
    } catch (e) {
      setPushReminderMessage('שגיאה בשליחת התזכורת');
    }
    setSendingPushReminder(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    const { data: { session } } = await supabase.auth.getSession();
    const nowIso = new Date().toISOString();

    const [tasksRes, projectsRes, decisionsRes, areasRes, automationRes, agentRunsRes] = await Promise.all([
      supabase.from('tasks').select('id, title, owner_name, status, priority, due_at, business_area_id, project_id, created_at'),
      supabase.from('projects').select('id, name, status, progress_pct, due_at, owner_name, business_area_id'),
      supabase.from('decisions').select('id, title, owner_name:requested_by, status, created_at, business_area_id').eq('status', 'pending'),
      supabase.from('business_areas').select('id, name, owner_name, status'),
      supabase.from('automation_rules').select('key, name, enabled, last_run_at, created_at').eq('is_sequence_step', false),
      // דיווחי הסוכנים (כל סוכן רושם שורה בסוף כל ריצה) - 4 הימים האחרונים
      supabase.from('agent_runs').select('agent_key, status, summary, ran_at').gte('ran_at', new Date(Date.now() - 4 * 864e5).toISOString()).order('ran_at', { ascending: false }),
    ]);

    const tasks = tasksRes.data || [];
    const projects = projectsRes.data || [];
    const decisions = decisionsRes.data || [];
    const areas = areasRes.data || [];
    const automations = automationRes.data || [];

    const areaNameById = new Map(areas.map((a) => [a.id, a.name]));

    const openTasks = tasks.filter((t) => !['done', 'cancelled'].includes(t.status));
    const overdueTasks = openTasks.filter((t) => t.due_at && new Date(t.due_at).getTime() < Date.now());
    setOpenTasksCount(openTasks.length);
    setOverdueTasksCount(overdueTasks.length);

    const activeProjects = projects.filter((p) => !['completed', 'cancelled'].includes(p.status));
    const atRiskProjects = projects.filter((p) => ['at_risk', 'blocked'].includes(p.status));
    setActiveProjectsCount(activeProjects.length);
    setAtRiskProjectsCount(atRiskProjects.length);

    setPendingDecisionsCount(decisions.length);

    // אוטומציה חדשה שעוד לא רצה נמדדת מיום יצירתה (לא "תקלה" ביום הראשון); חד-פעמית/ידנית לא נבדקת;
    // תזכורת "מסלול הסוחר שלי" רצה כל שבועיים ורק אחרי ההשקה - סף של 16 יום (שירן 3.12)
    const MANUAL_AUTOMATIONS = ['path-launch-announcement', 'path-reminder'];
    // תזכורות לייב רצות רק כשיש לייב שפורסם - כשהלייבים בוטלו זה לא תקלה (שירן 16.12: התרעת שווא)
    const { count: livesLately } = await supabase.from('lives').select('id', { count: 'exact', head: true }).eq('published', true).gte('scheduled_at', new Date(Date.now() - 3 * 864e5).toISOString()).lte('scheduled_at', new Date().toISOString());
    const staleAutomations = automations.filter((a: any) => {
      if (!a.enabled || MANUAL_AUTOMATIONS.includes(a.key)) return false;
      if (/^live-/.test(a.key) && !livesLately) return false;
      const base = a.last_run_at || a.created_at;
      return !base || Date.now() - new Date(base).getTime() > 8 * 24 * 60 * 60 * 1000;
    });
    // סוכנים: האחרון שדיווח נכשל, או סוכן קבוע שלא דיווח בזמן
    const AGENT_EXPECT: { key: string; name: string; maxHours: number }[] = [
      { key: 'daily_review', name: 'הסקירה היומית', maxHours: 50 },
      { key: 'monday_sync', name: 'סנכרון מנויים ממאנדיי', maxHours: 28 },
      { key: 'content', name: 'תוכן יומי לסושיאל', maxHours: 74 },
      { key: 'campaigns', name: 'הקמפיינר', maxHours: 28 },
      { key: 'marketing_report', name: 'בקרת הסושיאל', maxHours: 28 },
      { key: 'comments', name: 'בדיקת תגובות והודעות', maxHours: 14 },
      { key: 'claude_tasks', name: 'משימות ל-Claude', maxHours: 26 },
      { key: 'retention', name: 'סוכן השימור', maxHours: 50 },
    ];
    const runs = (agentRunsRes.data || []) as { agent_key: string; status: string; summary: string | null; ran_at: string }[];
    const latestRun = new Map<string, (typeof runs)[number]>();
    runs.forEach((r) => { if (!latestRun.has(r.agent_key)) latestRun.set(r.agent_key, r); });
    const agentIssues: { key: string; text: string; at: string }[] = [];
    latestRun.forEach((r) => { if (r.status === 'error') agentIssues.push({ key: r.agent_key, text: `סוכן נכשל: ${r.summary || r.agent_key}`, at: r.ran_at }); });
    const ilDay = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' })).getDay();
    // הסוכנים רצים גם בשבת (שירן 5.12) - בודקים כל יום
    if (ilDay >= 0) {
      AGENT_EXPECT.forEach((a) => {
        const r = latestRun.get(a.key);
        // סוכן שעוד לא רץ אף פעם (חדש) - לא תקלה; רק מי שרץ בעבר והפסיק
        if (r && Date.now() - new Date(r.ran_at).getTime() > a.maxHours * 3600e3) agentIssues.push({ key: a.key, text: a.key === 'comments' ? `${a.name} לא רצה מאז ${formatHeDateTime(r.ran_at)} - היא רצה רק כשהמחשב הנייח דלוק וכרום פתוח` : `${a.name} לא דיווח בזמן`, at: r?.ran_at || nowIso });
      });
    }
    setStaleAutomationsCount(staleAutomations.length + agentIssues.length);
    setEnabledAutomationsCount(automations.filter((a) => a.enabled).length);

    // תחומי עסק "דורשים תשומת לב" - יש להם פרויקט בסיכון/חסום, או משימה באיחור
    const areasNeedingAttention = new Set<string>();
    atRiskProjects.forEach((p) => p.business_area_id && areasNeedingAttention.add(p.business_area_id));
    overdueTasks.forEach((t) => t.business_area_id && areasNeedingAttention.add(t.business_area_id));
    setAttentionAreasCount(areasNeedingAttention.size);
    setTotalAreasCount(areas.length);

    setAreaRows(areas.map((a) => ({
      id: a.id,
      name: a.name,
      owner_name: a.owner_name,
      open: openTasks.filter((t) => t.business_area_id === a.id).length,
      overdue: overdueTasks.filter((t) => t.business_area_id === a.id).length,
      activeProjects: activeProjects.filter((p) => p.business_area_id === a.id).length,
      status: areasNeedingAttention.has(a.id) ? 'at_risk' : (activeProjects.some((p) => p.business_area_id === a.id) || openTasks.some((t) => t.business_area_id === a.id)) ? 'active' : 'no_data',
    })));

    setProjectRows(
      activeProjects.slice(0, 5).map((p) => ({
        id: p.id, name: p.name, status: p.status, progress_pct: p.progress_pct, due_at: p.due_at,
        areaName: p.business_area_id ? areaNameById.get(p.business_area_id) || '—' : '—',
      }))
    );

    // "מה דורש את תשומת הלב שלי" - מאוחד מכל המקורות האמיתיים, 5 הכי דחופים
    const items: AttentionItem[] = [];
    overdueTasks.forEach((t) => items.push({
      id: `task-${t.id}`, text: `משימה "${t.title}" באיחור`, source: 'ביצוע וניהול פרויקטים',
      owner: t.owner_name, createdAt: t.created_at, badge: 'באיחור', badgeColor: ceo.danger, badgeBg: ceo.dangerBg, href: '/admin/projects',
    }));
    decisions.forEach((d: any) => items.push({
      id: `decision-${d.id}`, text: `החלטה ממתינה: "${d.title}"`, source: 'ביצוע וניהול פרויקטים',
      owner: d.owner_name, createdAt: d.created_at, badge: 'ממתין לאישור', badgeColor: ceo.warning, badgeBg: ceo.warningBg, href: '/admin/projects',
    }));
    atRiskProjects.forEach((p) => items.push({
      id: `project-${p.id}`, text: `פרויקט "${p.name}" מסומן ${p.status === 'blocked' ? 'חסום' : 'בסיכון'}`, source: 'ביצוע וניהול פרויקטים',
      owner: p.owner_name, createdAt: nowIso, badge: p.status === 'blocked' ? 'חסום' : 'בסיכון', badgeColor: ceo.warning, badgeBg: ceo.warningBg, href: '/admin/projects',
    }));
    staleAutomations.forEach((a) => items.push({
      id: `auto-${a.key}`, text: `אוטומציה "${a.name}" לא רצה מעל שבוע`, source: 'בינה מלאכותית ואוטומציות',
      owner: 'שירן דימור', createdAt: a.last_run_at || nowIso, badge: 'דורש בדיקה', badgeColor: ceo.danger, badgeBg: ceo.dangerBg, href: '/admin/automations',
    }));
    agentIssues.forEach((a) => items.push({
      id: `agent-${a.key}`, text: a.text, source: 'בינה מלאכותית ואוטומציות',
      owner: 'שירן דימור', createdAt: a.at, badge: 'דורש בדיקה', badgeColor: ceo.danger, badgeBg: ceo.dangerBg, href: '/admin/agents',
    }));
    openTasks.filter((t: any) => t.priority === 'critical' && !overdueTasks.includes(t)).forEach((t) => items.push({
      id: `urgent-${t.id}`, text: `דחוף: ${t.title}`, source: 'ביצוע וניהול פרויקטים',
      owner: t.owner_name, createdAt: t.created_at, badge: 'דחוף', badgeColor: ceo.danger, badgeBg: ceo.dangerBg, href: '/admin/projects',
    }));
    openTasks.filter((t) => !t.owner_name).forEach((t) => items.push({
      id: `noowner-${t.id}`, text: `משימה "${t.title}" ללא אחראי`, source: 'מבנה העסק',
      owner: null, createdAt: t.created_at, badge: 'חסר אחראי', badgeColor: ceo.neutral, badgeBg: ceo.neutralBg, href: '/admin/projects',
    }));
    items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    // "✓ טופל" (שירן 6.12) - פריט שסומן מוסתר עד שמופיע מקרה חדש שלו
    const { data: dis } = await supabase.from('admin_dismissals').select('item_id, dismissed_at');
    const dismissed = new Map((dis || []).map((d: any) => [d.item_id, new Date(d.dismissed_at).getTime()]));
    setAttentionItems(items.filter((it) => !(dismissed.has(it.id) && new Date(it.createdAt).getTime() <= dismissed.get(it.id)!)).slice(0, 5));

    const { data: rev } = await supabase.from('daily_reviews').select('review_date, headline, numbers, decision, calendar, agents_did, social_ads, weekly').order('review_date', { ascending: false }).limit(1).maybeSingle();
    setReview(rev || null);

    fetch('/api/admin/ceo-metrics', { headers: { Authorization: `Bearer ${session?.access_token}` } })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.areas) setAreaHealth(j.areas); }).catch(() => {});

    // --- נתוני "שאר האתר" - בדיוק כמו שהיה בלוח הישן ---
    const [approved, openTrades, abandonedRes, livesRes, revenueRes] = await Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'subscriber').eq('subscription_status', 'active').or('excluded_from_subscriber_list.is.null,excluded_from_subscriber_list.eq.false'),
      supabase.from('trades').select('id', { count: 'exact', head: true }).eq('status', 'open'),
      fetch('/api/admin/trading-plan-abandoned/count', { headers: { Authorization: `Bearer ${session?.access_token}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/admin/lives', { headers: { Authorization: `Bearer ${session?.access_token}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/admin/revenue-projection', { headers: { Authorization: `Bearer ${session?.access_token}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);

    setApprovedCount(approved.count || 0);
    setOpenTradesCount(openTrades.count || 0);
    setAbandonedTotal(abandonedRes?.total || 0);
    setAbandonedUnread(abandonedRes?.unread || 0);
    const lives: { registrationsCount: number; scheduled_at: string }[] = livesRes?.lives || [];
    const upcomingLives = lives.filter((l) => new Date(l.scheduled_at).getTime() >= Date.now());
    setLivesCount(upcomingLives.length);
    setLiveRegistrationsTotal(upcomingLives.reduce((sum, l) => sum + (l.registrationsCount || 0), 0));
    setRevenueTotal(revenueRes?.totalAmount || 0);

    const [mTrades, mTasks] = await Promise.all([
      supabase.from('mentoring_trades').select('id', { count: 'exact', head: true }).is('reviewed_at', null),
      supabase.from('mentoring_tasks').select('id', { count: 'exact', head: true }).eq('status', 'done'),
    ]);
    setMentoringPending((mTrades.count || 0) + (mTasks.count || 0));

    const { count: tm } = await supabase.from('profiles').select('id', { count: 'exact', head: true })
      .eq('role', 'subscriber').eq('subscription_status', 'active').eq('excluded_from_subscriber_list', false)
      .is('terms_accepted_at', null).lt('subscription_started_at', new Date(Date.now() - 2 * 86400000).toISOString());
    setTermsMissing(tm || 0);

    setLoadedAt(new Date());
  }

  const card = (label: string, value: number | string, sub: string, color?: string, href?: string) => {
    const content = (
      <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '13px', padding: '16px 18px', cursor: href ? 'pointer' : 'default', height: '100%' }}>
        <div style={{ fontSize: '12px', color: ceo.textTertiary, fontWeight: 600, marginBottom: '10px' }}>{label}</div>
        <div style={{ fontSize: '27px', fontWeight: 800, color: color || ceo.textPrimary }}>{value}</div>
        <div style={{ fontSize: '11.5px', color: color || ceo.textTertiary, fontWeight: 600, marginTop: '4px' }}>{sub}</div>
      </div>
    );
    return href ? <Link href={href} style={{ textDecoration: 'none', color: 'inherit' }}>{content}</Link> : content;
  };

  return (
    <CeoShell
      title="שלום שירן"
      subtitle={loadedAt ? `${loadedAt.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Asia/Jerusalem' })} · ${loadedAt.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })} · עודכן עכשיו` : 'טוענים...'}
      headerActions={
        <>
          <GlobalSearch />
          <Link href="/admin/ceo-assistant" style={{ display: 'flex', alignItems: 'center', gap: '7px', background: ceo.accent, border: 'none', borderRadius: '9px', padding: '9px 16px', fontSize: '12.5px', fontWeight: 700, color: '#fff', textDecoration: 'none' }}>
            שאלי את העוזרת
          </Link>
        </>
      }
    >
      {/* 16.12 (שירן: "הכי נכון לי כמנכ"לית להסתכל ולעבוד מתחילת היום"): קודם המספרים והכותרת של היום - מבט אחד, ואז הצ'קליסט */}
      {/* "היום שלך" (שירן 6.12, אחרי 11 שאלות): הדבר הכי חשוב היום, 4 מספרים בלבד (מנויים, כסף, לידים),
          ומה לעשות היום - עם ווטסאפ מוכן (בלי היומן - שירן 6.12: "לא צריך את היומן שלי בבורד"). כל השאר מקופל ב"עוד" למטה */}
      {/* 17.12 (שירן: "פחות מילים ויותר סטטיסטיקות"): קודם הדופק של העסק - מספרים ומגמות, בלי משפטים */}
      {/* 17.12 (שירן): הלוח הראשי = מבט מלמעלה. ריבוע לכל מחלקה, לחיצה = העמוד שלה. המשימות כולן בעמוד "משימות היום" */}
      <DailyChecklist hidden onCount={setTasksCount} />
      <BusinessPulse tasksCount={tasksCount} />

      {/* 17.12 (שירן: "גם כל מה שיש פה זה עוד בורד"): ה'עוד' הישן (סקירה מלאה, יעדים, תחומים, קיצורי דרך) הוסר - הכול בריבועים ובתפריט */}


      {showQuickCreate && <QuickCreateModal onClose={() => { setShowQuickCreate(false); loadAll(); }} />}
    </CeoShell>
  );
}

function ShortcutTile({ href, title, count, alert }: { href: string; title: string; count: string; alert?: boolean }) {
  return (
    <Link href={href} style={{ textDecoration: 'none', color: 'inherit', display: 'block', border: `1px solid ${alert ? ceo.danger : ceo.borderSoft}`, borderRadius: '10px', padding: '13px 14px' }}>
      <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '4px' }}>{title}</div>
      <div style={{ fontSize: '11.5px', color: alert ? ceo.danger : ceo.textTertiary, fontWeight: alert ? 700 : 400 }}>{count}</div>
    </Link>
  );
}
