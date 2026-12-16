'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo } from '@/lib/ceoTheme';
import { DEPTS, type AgentDef } from '@/lib/agents';
import SocialPanel from '@/components/admin/SocialPanel';

// "הצוות שלי" - כל הסוכנים במקום אחד (שירן 3.12). לחיצה על סוכן: מה הוא עושה, מתי, מה הוא אף פעם
// לא עושה, הריצות האחרונות - ואפשר לכתוב לו הערה, להוסיף או להוריד משימה, או לבקש להשהות
type Run = { agent_key: string; status: string; summary: string | null; ran_at: string };
type Note = { id: number; kind: string; text: string; status: string; result: string | null; created_at: string };
type Agent = AgentDef & { runs: Run[]; notes: Note[] };

// שירן 14.12: "תעצב את זה אולי בעיגולים עם צבעים" - כל סוכן עיגול בצבע המחלקה, טבעת = 5 הריצות האחרונות
const ICON: Record<string, string> = { swing_scanner: '📈', retention: '💗', monday_sync: '🔄', daily_review: '🧭', claude_tasks: '⚡', qa: '🛡️', receipts: '🧾', lessons: '📚', dor: '💬', social: '📱', content: '☀️', live_reels: '🎬', comments: '✉️', areas: '🗺️', lives_agent: '🎙️', competitors: '🔭', measurement: '📏', campaigns: '🎯', email_campaigns: '📧', weekly_calendar: '🗓️', mentoring: '🎓' };
const DEPT_C: Record<string, [string, string]> = { 'מנויים ושימור': ['#FF5C9A', '#E0186A'], 'שיווק ותוכן': ['#9B7BFF', '#6D4AFF'], 'תפעול ושירות': ['#3CC8D8', '#1479B8'], 'מסחר': ['#FFC24B', '#E07A10'] };
const RUN_C: Record<string, string> = { ok: '#12A150', warn: '#D97706', error: '#DC2626' };
function ring(runs: { status: string }[]) {
  const seg = 360 / 5, gap = 6, slots = Array.from({ length: 5 }, (_, i) => runs[i]?.status);
  return `conic-gradient(${slots.map((st, i) => { const a = i * seg + gap / 2, b = (i + 1) * seg - gap / 2; return `transparent ${i * seg}deg ${a}deg, ${st ? RUN_C[st] || '#A3A8B5' : 'rgba(21,24,33,.10)'} ${a}deg ${b}deg, transparent ${b}deg ${(i + 1) * seg}deg`; }).join(', ')})`;
}
const KIND: Record<string, string> = { note: 'הערה', add: 'להוסיף', remove: 'להוריד', pause: 'להשהות' };
const fmt = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });

function health(a: Agent): { label: string; color: string; bg: string } {
  if (!a.runKey) return { label: 'עובד תמיד', color: ceo.success, bg: ceo.successBg };
  const r = a.runs[0];
  // סוכן שעובד לפי בקשה (מנהל הסושיאל) מדווח רק כשיש בקשה - בלי בקשות זה לא תקלה
  if (!r) return a.key === 'social' ? { label: 'מחכה לבקשה', color: ceo.success, bg: ceo.successBg } : { label: 'עוד לא רץ', color: ceo.neutral, bg: ceo.neutralBg };
  if (r.status === 'error') return { label: 'נכשל', color: ceo.danger, bg: ceo.dangerBg };
  if (r.status === 'warn') return { label: 'יש הערה', color: ceo.warning, bg: ceo.warningBg };
  return { label: 'תקין', color: ceo.success, bg: ceo.successBg };
}

async function token() { const { data: { session } } = await supabase.auth.getSession(); return session?.access_token || ''; }

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const [allText, setAllText] = useState('');
  const [allSaved, setAllSaved] = useState('');
  const [err, setErr] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [kind, setKind] = useState<'note' | 'add' | 'remove' | 'pause'>('note');
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');
  // 16.12 (שירן: "בניין של העסק - בכל קומה מחלקה, בכל מחלקה עובדים"): המספר של כל קומה
  const [floorKpi, setFloorKpi] = useState<Record<string, string[]>>({});
  const [goalNow, setGoalNow] = useState<number | null>(null);
  const [goalSplit, setGoalSplit] = useState<{ paying: number; trials: number } | null>(null);

  async function load() {
    const res = await fetch('/api/admin/agents', { headers: { Authorization: `Bearer ${await token()}` } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error || 'שגיאה בטעינה'); return; }
    setAgents(j.agents);
    setAllNotes(j.allNotes || []);
  }

  async function sendAll(t: string) {
    setSaving(true); setAllSaved('');
    const res = await fetch('/api/admin/agents', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ agentKey: 'all', kind: 'note', text: t }) });
    const j = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) { setAllSaved(`לא נשמר: ${j.error || 'שגיאה'}`); return; }
    setAllText(''); setAllSaved('נשלח לכל הצוות. העוזר הביצועי יעבור סוכן-סוכן ויכתוב כאן מה השתפר.');
    load();
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    (async () => {
      const m = await fetch('/api/admin/ceo-metrics', { headers: { Authorization: `Bearer ${await token()}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const g = (k: string) => (m?.goals || []).find((x: { key: string }) => x.key === k) as { current: number | null; target: number } | undefined;
      const val = (k: string, unit = '') => { const x = g(k); return x && x.current !== null ? `${x.current}${unit} מתוך ${x.target}${unit}` : 'אין עדיין נתונים'; };
      const { count: openTrades } = await supabase.from('trades').select('id', { count: 'exact', head: true }).eq('status', 'open');
      const kp = m?.kpi?.paying, kt = m?.kpi?.trials;
      if (typeof kp === 'number' && typeof kt === 'number') { setGoalNow(kp + kt); setGoalSplit({ paying: kp, trials: kt }); }
      else setGoalNow(null);
      setFloorKpi({
        'שיווק ותוכן': [`לידים בשבוע: ${val('leads_week')}`, `עוקבים בערוץ: ${val('channel_followers')}`, `מקבלים עדכונים בחינם: ${val('lead_push')}`],
        'מנויים ושימור': [`מנויים פעילים: ${typeof m?.kpi?.paying === 'number' && typeof m?.kpi?.trials === 'number' ? m.kpi.paying + m.kpi.trials : '—'} (${m?.kpi?.paying ?? '—'} מחיר מלא, ${m?.kpi?.trials ?? '—'} ב-₪1)`, `הצטרפו ב-₪1 החודש: ${val('trials_month')}`, `מקבלים התראות: ${val('reach', '%')}`],
        'תפעול ושירות': ['הלוח, הספרייה, דור, הקבלות והבקרה'],
        'מסחר': [`עסקאות פתוחות בתיק: ${openTrades ?? '—'}`],
      });
    })();
  }, []);

  async function send(agentKey: string, k: typeof kind, t: string) {
    setSaving(true); setSaved('');
    const res = await fetch('/api/admin/agents', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ agentKey, kind: k, text: t }) });
    const j = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) { setSaved(`לא נשמר: ${j.error || 'שגיאה'}`); return; }
    setText(''); setSaved('נשמר. העוזר הביצועי ייישם את זה בריצה הקרובה שלו, ותראי כאן מה נעשה.');
    load();
  }

  const open = agents?.find((a) => a.key === openKey) || null;
  const pick = (k: string | null) => { setOpenKey(k); setSaved(''); setText(''); setKind('note'); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenKey(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const tone = (a: Agent) => { const c = health(a).color; return c === ceo.danger ? 'bad' : c === ceo.warning ? 'warn' : c === ceo.success ? 'ok' : 'idle'; };
  const rank: Record<string, number> = { bad: 0, warn: 1, ok: 2, idle: 3 };
  const ago = (iso?: string) => {
    if (!iso) return 'עוד לא דיווח';
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 2) return 'רץ עכשיו';
    if (m < 60) return `רץ לפני ${m} דק׳`;
    const h = Math.round(m / 60);
    if (h < 24) return h === 1 ? 'רץ לפני שעה' : `רץ לפני ${h} שעות`;
    const d = Math.round(h / 24);
    return d === 1 ? 'רץ אתמול' : `רץ לפני ${d} ימים`;
  };

  const counts = agents ? agents.reduce((o, a) => { o[tone(a)]++; return o; }, { ok: 0, warn: 0, bad: 0, idle: 0 } as Record<string, number>) : null;
  const ran24 = agents ? agents.filter((a) => a.runs[0] && Date.now() - new Date(a.runs[0].ran_at).getTime() < 864e5).length : 0;
  const attention = agents ? agents.filter((a) => ['bad', 'warn'].includes(tone(a))) : [];

  return (
    <CeoShell title="הצוות שלי" subtitle="מרכז השליטה של כל הסוכנים שעובדים בשבילך">
      <style>{`
        .ag { --ink:#151821; --mute:#5B6172; --faint:#8A90A0; --pink:#E0186A; --violet:#6D4AFF; --line:rgba(21,24,33,.09);
          --ok:#12A150; --warn:#D97706; --bad:#DC2626; --idle:#A3A8B5; color:var(--ink); }
        .ag-hero { position:relative; overflow:hidden; border-radius:22px; padding:26px 26px 22px; margin-bottom:28px;
          background:
            radial-gradient(900px 260px at 100% 0%, rgba(224,24,106,.10), transparent 60%),
            radial-gradient(700px 240px at 0% 100%, rgba(109,74,255,.10), transparent 60%),
            #fff;
          border:1px solid var(--line); }
        .ag-hero::before { content:''; position:absolute; inset:0; pointer-events:none;
          background-image: radial-gradient(rgba(21,24,33,.10) 1px, transparent 1px); background-size: 18px 18px;
          mask-image: linear-gradient(to bottom, rgba(0,0,0,.55), transparent 85%); }
        .ag-hero > * { position:relative; }
        .ag-top { display:flex; flex-wrap:wrap; gap:24px; align-items:flex-end; justify-content:space-between; margin-bottom:20px; }
        .ag-big { font-size:56px; line-height:.9; font-weight:800; letter-spacing:-.03em; font-variant-numeric:tabular-nums;
          background:linear-gradient(120deg,var(--pink),var(--violet)); -webkit-background-clip:text; background-clip:text; color:transparent; }
        .ag-bigcap { font-size:15px; color:var(--mute); margin-top:6px; }
        .ag-stats { display:flex; gap:22px; flex-wrap:wrap; }
        .ag-stat b { display:block; font-size:22px; font-weight:700; font-variant-numeric:tabular-nums; }
        .ag-stat span { font-size:12.5px; color:var(--faint); }
        .ag-mesh { display:flex; flex-wrap:wrap; gap:7px; margin-bottom:22px; }
        .ag-node { width:30px; height:30px; border-radius:50%; border:1px solid var(--line); background:#fff; display:grid; place-items:center;
          cursor:pointer; padding:0; transition:transform .15s ease, box-shadow .15s ease; }
        .ag-node:hover, .ag-node:focus-visible { transform:scale(1.12); box-shadow:0 0 0 4px rgba(109,74,255,.12); outline:none; }
        .ag-node i { width:10px; height:10px; border-radius:50%; display:block; }
        .ag-dot-ok { background:var(--ok); } .ag-dot-warn { background:var(--warn); } .ag-dot-bad { background:var(--bad); } .ag-dot-idle { background:var(--idle); }
        .ag-pulse { position:relative; }
        .ag-pulse::after { content:''; position:absolute; inset:-5px; border-radius:50%; border:2px solid currentColor; opacity:0; animation:agPing 2.2s ease-out infinite; }
        @keyframes agPing { 0%{transform:scale(.6);opacity:.55} 100%{transform:scale(1.5);opacity:0} }
        .ag-cmd { border-radius:16px; padding:1.5px; background:linear-gradient(120deg,var(--pink),var(--violet),var(--pink)); background-size:200% 100%; animation:agFlow 8s linear infinite; }
        @keyframes agFlow { to { background-position:200% 0; } }
        .ag-cmd-in { background:#fff; border-radius:14.5px; padding:14px 16px; }
        .ag-cmd-row { display:flex; gap:10px; align-items:flex-end; }
        .ag-cmd textarea { flex:1; border:none; outline:none; resize:none; font:inherit; font-size:15.5px; color:var(--ink); background:transparent; min-height:44px; }
        .ag-send { border:none; border-radius:12px; padding:11px 18px; font:inherit; font-weight:700; font-size:14px; color:#fff; cursor:pointer;
          background:linear-gradient(120deg,var(--pink),var(--violet)); white-space:nowrap; }
        .ag-send:disabled { opacity:.4; cursor:default; }
        .ag-send:focus-visible, .ag-chip:focus-visible, .ag-card:focus-visible { outline:2px solid var(--violet); outline-offset:2px; }
        .ag-chips { display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; }
        .ag-chip { font:inherit; font-size:12.5px; padding:6px 12px; border-radius:999px; border:1px solid var(--line); background:rgba(109,74,255,.05); color:var(--mute); cursor:pointer; }
        .ag-chip:hover { border-color:rgba(109,74,255,.35); color:var(--ink); }
        .ag-auto { display:flex; align-items:center; gap:8px; font-size:13px; color:var(--mute); margin-top:14px; }
        .ag-log { margin-top:12px; display:grid; gap:6px; }
        .ag-log div { font-size:13px; color:var(--mute); }
        .ag-alert { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-top:14px; font-size:13px; color:var(--mute); }
        .ag-alert button { font:inherit; font-size:12.5px; border-radius:999px; padding:4px 11px; cursor:pointer; border:1px solid rgba(217,119,6,.35); background:rgba(217,119,6,.08); color:#92400E; }

        .rt-wrap { position:relative; border-radius:32px; padding:28px; margin:6px 0 24px; color:#EDEAF5; overflow:hidden;
          background:radial-gradient(60% 55% at 50% 48%, rgba(109,74,255,.28), transparent 70%), radial-gradient(40% 40% at 85% 10%, rgba(255,45,120,.18), transparent 70%), #0E0C16;
          display:grid; grid-template-columns:1fr 1fr; grid-template-areas:"s0 s1" "core core" "s2 s3"; gap:18px; }
        .rt-wrap::before { content:''; position:absolute; inset:0; background-image:linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px); background-size:28px 28px; pointer-events:none; }
        .rt-core { grid-area:core; justify-self:center; width:190px; height:190px; border-radius:50%; padding:3px; position:relative;
          background:conic-gradient(from 0deg, #FF2D78, #6D4AFF, #22D3EE, #FF2D78); box-shadow:0 0 60px rgba(109,74,255,.45); }
        .rt-core-in { width:100%; height:100%; border-radius:50%; background:#13111D; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; }
        .rt-core-in small { font-size:12px; color:#A49FB8; }
        .rt-core-in b { font-size:46px; font-weight:800; line-height:1; background:linear-gradient(120deg,#fff,#C9B8FF); -webkit-background-clip:text; background-clip:text; color:transparent; }
        .rt-core-in b span { font-size:18px; color:#7E7896; -webkit-text-fill-color:#7E7896; }
        .rt-s0 { grid-area:s0; } .rt-s1 { grid-area:s1; } .rt-s2 { grid-area:s2; } .rt-s3 { grid-area:s3; }
        .rt-seat { position:relative; border-radius:24px; padding:16px; background:rgba(255,255,255,.045); border:1px solid rgba(255,255,255,.09); backdrop-filter:blur(8px); }
        .rt-seat::after { content:''; position:absolute; inset:-1px; border-radius:24px; padding:1px; background:linear-gradient(140deg, var(--c1), transparent 45%); -webkit-mask:linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite:xor; mask-composite:exclude; pointer-events:none; opacity:.8; }
        .rt-seat-head { display:flex; align-items:center; gap:8px; }
        .rt-seat-head h2 { font-size:16px; font-weight:800; margin:0; color:#fff; }
        .rt-seat-head small { margin-inline-start:auto; font-size:12px; color:#A49FB8; }
        .rt-dot { width:10px; height:10px; border-radius:50%; background:linear-gradient(135deg,var(--c1),var(--c2)); box-shadow:0 0 12px var(--c1); }
        .rt-kpi { display:flex; flex-wrap:wrap; gap:6px; margin:10px 0 4px; }
        .rt-kpi span { font-size:12px; color:#D9D4EA; background:rgba(255,255,255,.06); border-radius:999px; padding:4px 10px; }
        .rt-team { display:flex; flex-wrap:wrap; gap:10px 6px; margin-top:12px; }
        .rt-agent { all:unset; cursor:pointer; width:76px; display:flex; flex-direction:column; align-items:center; gap:6px; text-align:center; border-radius:14px; padding:4px 0; }
        .rt-agent:focus-visible { outline:2px solid #C9B8FF; }
        .rt-ring { width:56px; height:56px; border-radius:50%; display:grid; place-items:center; position:relative; transition:transform .18s ease; }
        .rt-agent:hover .rt-ring, .rt-agent.sel .rt-ring { transform:translateY(-3px) scale(1.06); box-shadow:0 0 22px var(--c1); }
        .rt-face { width:46px; height:46px; border-radius:50%; display:grid; place-items:center; font-size:22px; background:radial-gradient(circle at 35% 30%, var(--c1), var(--c2)); }
        .rt-flag { position:absolute; top:-2px; right:-2px; width:18px; height:18px; border-radius:50%; border:2px solid #0E0C16; color:#fff; font-size:11px; font-weight:800; display:grid; place-items:center; }
        .rt-agent em { font-style:normal; font-size:11.5px; line-height:1.25; color:#D9D4EA; }
        @media (max-width: 760px) { .rt-wrap { grid-template-columns:1fr; grid-template-areas:"core" "s0" "s1" "s2" "s3"; padding:18px; } .rt-core { width:150px; height:150px; } .rt-core-in b { font-size:36px; } }
        .ag-dept { margin-bottom:28px; }
        .ag-floor { background:#fff; border:1px solid var(--line); border-radius:22px; padding:16px 18px 18px; margin-bottom:14px; box-shadow:0 6px 18px rgba(20,19,28,.05); }
        .ag-floor-no { font-size:12px; font-weight:700; color:#fff; background:#14131C; border-radius:999px; padding:3px 10px; }
        .ag-floor-kpi { display:flex; flex-wrap:wrap; gap:8px; margin:-4px 0 12px; }
        .ag-floor-kpi span { font-size:12.5px; color:var(--mute); background:rgba(109,74,255,.06); border-radius:999px; padding:4px 11px; }
        .ag-dept h2 { font-size:15px; font-weight:700; margin:0 0 12px; display:flex; align-items:center; gap:10px; }
        .ag-dept h2 small { font-weight:500; color:var(--faint); font-size:12.5px; }
        .ag-dept h2::after { content:''; flex:1; height:1px; background:linear-gradient(to left, var(--line), transparent); }
        .ag-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:12px; }
        .ag-card { position:relative; text-align:right; font:inherit; color:var(--ink); background:#fff; border:1px solid var(--line); border-radius:16px;
          padding:15px 15px 13px; cursor:pointer; display:flex; flex-direction:column; gap:8px; transition:border-color .15s ease, box-shadow .15s ease, transform .15s ease; }
        .ag-card:hover { border-color:rgba(109,74,255,.30); box-shadow:0 8px 24px -14px rgba(109,74,255,.45); transform:translateY(-1px); }
        .ag-card.sel { border-color:var(--violet); box-shadow:0 0 0 3px rgba(109,74,255,.12); }
        .ag-card.warn { border-color:rgba(217,119,6,.40); } .ag-card.bad { border-color:rgba(220,38,38,.45); }
        .ag-card-h { display:flex; align-items:center; gap:9px; }
        .ag-card-h b { font-size:15px; flex:1; }
        .ag-tag { font-size:11.5px; font-weight:600; border-radius:999px; padding:2px 9px; white-space:nowrap; }
        .ag-card p { margin:0; font-size:13px; color:var(--mute); line-height:1.5; }
        .ag-card-f { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:auto; font-size:12px; color:var(--faint); }
        .ag-ticks { display:flex; gap:3px; direction:ltr; }
        .ag-ticks i { width:6px; height:14px; border-radius:2px; background:rgba(21,24,33,.08); display:block; }
        .ag-ticks .t-ok { background:var(--ok); } .ag-ticks .t-warn { background:var(--warn); } .ag-ticks .t-error { background:var(--bad); }
        .ag-orbs { display:grid; grid-template-columns:repeat(auto-fill,minmax(150px,1fr)); gap:18px 12px; }
        .ag-orb { font:inherit; color:var(--ink); background:none; border:none; cursor:pointer; display:flex; flex-direction:column; align-items:center; gap:8px; padding:6px 4px; border-radius:18px; text-align:center; }
        .ag-orb:focus-visible { outline:2px solid var(--violet); outline-offset:2px; }
        .ag-ring { width:108px; height:108px; border-radius:50%; display:grid; place-items:center; position:relative; transition:transform .18s ease; }
        .ag-orb:hover .ag-ring { transform:translateY(-3px) scale(1.04); }
        .ag-core { width:88px; height:88px; border-radius:50%; display:grid; place-items:center; font-size:34px; position:relative;
          box-shadow: inset 0 -10px 18px rgba(0,0,0,.12), inset 0 8px 14px rgba(255,255,255,.35), 0 10px 22px -12px var(--glow); }
        .ag-core::after { content:''; position:absolute; top:10px; left:22px; width:30px; height:14px; border-radius:50%; background:rgba(255,255,255,.35); filter:blur(2px); }
        .ag-orb.sel .ag-ring { box-shadow:0 0 0 4px rgba(109,74,255,.18); }
        .ag-flag { position:absolute; top:2px; right:2px; width:22px; height:22px; border-radius:50%; border:3px solid #fff; display:grid; place-items:center; color:#fff; font-size:12px; font-weight:800; }
        .ag-orb b { font-size:14px; line-height:1.3; }
        .ag-orb small { font-size:12px; color:var(--faint); }
        .ag-legend { display:flex; gap:14px; flex-wrap:wrap; font-size:12.5px; color:var(--mute); margin:0 0 22px; }
        .ag-legend span { display:inline-flex; align-items:center; gap:6px; }
        .ag-legend i { width:12px; height:12px; border-radius:50%; display:block; }
        @media (max-width:640px) { .ag-orbs { grid-template-columns:repeat(3,1fr); gap:14px 4px; } .ag-ring { width:88px; height:88px; } .ag-core { width:72px; height:72px; font-size:28px; } .ag-orb b { font-size:12.5px; } }
        .ag-scrim { position:fixed; inset:0; background:rgba(21,24,33,.28); backdrop-filter:blur(2px); z-index:60; }
        .ag-drawer { position:fixed; top:0; bottom:0; left:0; width:min(600px,100vw); background:#fff; z-index:61; overflow-y:auto;
          box-shadow:24px 0 60px -30px rgba(21,24,33,.45); border-right:1px solid var(--line); animation:agIn .22s ease-out; }
        @keyframes agIn { from { transform:translateX(-24px); opacity:0; } }
        .ag-dr-h { position:sticky; top:0; z-index:1; padding:22px 24px 16px; background:linear-gradient(#fff 80%, rgba(255,255,255,0)); }
        .ag-dr-h h3 { margin:0; font-size:22px; display:flex; align-items:center; gap:10px; }
        .ag-dr-b { padding:0 24px 32px; }
        .ag-sec { font-weight:700; font-size:13.5px; margin:20px 0 8px; }
        .ag-row { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; padding:8px 0; border-bottom:1px solid var(--line); font-size:13.5px; }
        .ag-x { font:inherit; background:none; border:none; color:var(--faint); cursor:pointer; font-size:12.5px; white-space:nowrap; }
        .ag-run { display:grid; grid-template-columns:12px 1fr; gap:10px; padding:8px 0; border-bottom:1px solid var(--line); font-size:13px; }
        .ag-run i { width:8px; height:8px; border-radius:50%; margin-top:6px; display:block; }
        .ag-kinds { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px; }
        .ag-kind { font:inherit; font-size:12.5px; border-radius:999px; padding:5px 12px; cursor:pointer; border:1px solid var(--line); background:#fff; color:var(--ink); }
        .ag-kind.on { border-color:var(--violet); background:rgba(109,74,255,.08); }
        .ag-ta { width:100%; box-sizing:border-box; border:1px solid var(--line); border-radius:12px; padding:11px; font:inherit; font-size:14px; resize:vertical; color:var(--ink); background:#FAFAFC; }
        .ag-ta:focus { outline:none; border-color:var(--violet); box-shadow:0 0 0 3px rgba(109,74,255,.12); }
        @media (max-width:640px) { .ag-hero { padding:20px 16px 18px; } .ag-big { font-size:44px; } .ag-cmd-row { flex-direction:column; align-items:stretch; } }
        @media (prefers-reduced-motion: reduce) { .ag-pulse::after, .ag-cmd, .ag-drawer { animation:none !important; } .ag-card, .ag-node { transition:none; } }
      `}</style>

      <div className="ag">
        {err && <div style={{ color: ceo.danger, marginBottom: 12 }}>{err}</div>}
        {!agents && !err && <div style={{ color: ceo.textTertiary }}>טוענים את הצוות…</div>}

        {agents && counts && (
          <section className="ag-hero" aria-label="מצב הצוות ובקשה לכל הסוכנים">
            <div className="ag-top">
              <div>
                <div className="ag-big">{agents.length}</div>
                <div className="ag-bigcap">סוכנים עובדים בשבילך עכשיו</div>
              </div>
              <div className="ag-stats">
                <div className="ag-stat"><b style={{ color: 'var(--ok)' }}>{counts.ok}</b><span>תקינים</span></div>
                <div className="ag-stat"><b style={{ color: counts.warn + counts.bad ? 'var(--warn)' : 'var(--faint)' }}>{counts.warn + counts.bad}</b><span>צריכים מבט</span></div>
                <div className="ag-stat"><b>{ran24}</b><span>רצו ב-24 השעות האחרונות</span></div>
              </div>
            </div>

            <div className="ag-mesh" role="list" aria-label="כל הסוכנים לפי מצב">
              {[...agents].sort((a, b) => rank[tone(a)] - rank[tone(b)]).map((a) => {
                const t = tone(a);
                return (
                  <button key={a.key} role="listitem" type="button" className="ag-node" title={`${a.name} · ${health(a).label}`} aria-label={`${a.name}: ${health(a).label}`} onClick={() => pick(a.key)}>
                    <i className={t === 'warn' || t === 'bad' ? 'ag-pulse' : ''} style={{ width: 14, height: 14, background: `radial-gradient(circle at 35% 30%, ${(DEPT_C[a.dept] || [])[0]}, ${(DEPT_C[a.dept] || [])[1]})`, color: t === 'bad' ? 'var(--bad)' : 'var(--warn)', boxShadow: t === 'warn' || t === 'bad' ? `0 0 0 2px #fff, 0 0 0 4px ${t === 'bad' ? '#DC2626' : '#D97706'}` : 'none' }} />
                  </button>
                );
              })}
            </div>

            <div className="ag-cmd">
              <div className="ag-cmd-in">
                <div className="ag-cmd-row">
                  <textarea value={allText} onChange={(e) => setAllText(e.target.value)} rows={2} placeholder="מה לבקש מכל הצוות? כותבים פעם אחת, וכל סוכן מיישם אצלו" aria-label="בקשה לכל הסוכנים" />
                  <button type="button" className="ag-send" disabled={saving || !allText.trim()} onClick={() => sendAll(allText)}>{saving ? 'שולחים…' : 'שליחה לכל הצוות'}</button>
                </div>
              </div>
            </div>
            <div className="ag-chips">
              {['כל סוכן: לבדוק את כל מה שהוא עושה ולשפר', 'לבדוק שאף סוכן לא מפספס משימות או נכשל בשקט', 'לקצר את מה שמגיע אליי - רק מה שבאמת צריך אותי'].map((q) => (
                <button key={q} type="button" className="ag-chip" onClick={() => setAllText(q)}>{q}</button>
              ))}
            </div>
            {allSaved && <div className="ag-auto" style={{ color: allSaved.startsWith('לא') ? 'var(--bad)' : 'var(--ok)' }}>{allSaved}</div>}
            <div className="ag-auto"><i className="ag-dot-ok ag-pulse" style={{ width: 8, height: 8, borderRadius: '50%', display: 'block', color: 'var(--ok)' }} />בדיקה עצמית אוטומטית כל יום ראשון ב-07:41: כל סוכן עובר על השבוע שלו ומשתפר לבד.</div>
            {allNotes.length > 0 && (
              <div className="ag-log">
                {allNotes.slice(0, 3).map((n) => (
                  <div key={n.id}><span style={{ color: n.status === 'applied' ? 'var(--ok)' : 'var(--warn)', fontWeight: 600 }}>{n.status === 'applied' ? '✓ בוצע' : '⏳ בעבודה'}</span> · {n.text}{n.result ? ` - ${n.result}` : ''}</div>
                ))}
              </div>
            )}
            {attention.length > 0 && (
              <div className="ag-alert">
                <span>צריכים מבט:</span>
                {attention.map((a) => <button key={a.key} type="button" onClick={() => pick(a.key)}>{a.name}</button>)}
              </div>
            )}
          </section>
        )}

        {agents && (
          <div className="ag-legend" aria-label="מקרא">
            {DEPTS.map((d) => <span key={d}><i style={{ background: `linear-gradient(135deg, ${DEPT_C[d][0]}, ${DEPT_C[d][1]})` }} />{d}</span>)}
            <span style={{ marginInlineStart: 'auto' }}>הטבעת סביב כל עיגול = 5 הריצות האחרונות: <i style={{ background: RUN_C.ok }} />תקין <i style={{ background: RUN_C.warn }} />הערה <i style={{ background: RUN_C.error }} />תקלה</span>
          </div>
        )}

        {/* 16.12 (שירן: "שולחן עגול עם כל המחלקות... עיצוב עתידני"): במרכז המטרה, סביבו 4 המחלקות, ובכל מחלקה העובדים שלה */}
        {agents && (
          <div className="rt-wrap">
            <div className="rt-core">
              <div className="rt-core-in">
                <small>המטרה</small>
                <b>{goalNow ?? '—'}<span>/100</span></b>
                <small>מנויים פעילים</small>
                {goalSplit && <small style={{ opacity: .7, fontSize: '.72em' }}>{goalSplit.paying} מחיר מלא, {goalSplit.trials} ב-₪1</small>}
              </div>
            </div>
            {DEPTS.map((d, i) => {
              const list = agents.filter((a) => a.dept === d).sort((a, b) => rank[tone(a)] - rank[tone(b)]);
              if (!list.length) return null;
              const issues = list.filter((a) => ['warn', 'bad'].includes(tone(a))).length;
              const [c1, c2] = DEPT_C[d] || ['#9B7BFF', '#6D4AFF'];
              return (
                <section key={d} className={`rt-seat rt-s${i}`} style={{ ['--c1' as any]: c1, ['--c2' as any]: c2 }}>
                  <div className="rt-seat-head">
                    <span className="rt-dot" />
                    <h2>{d}</h2>
                    <small>{issues ? `${issues} צריכים מבט` : 'הכול תקין'}</small>
                  </div>
                  {(floorKpi[d] || []).length > 0 && <div className="rt-kpi">{floorKpi[d].map((k) => <span key={k}>{k}</span>)}</div>}
                  <div className="rt-team">
                    {list.map((a) => {
                      const t = tone(a);
                      return (
                        <button key={a.key} type="button" className={`rt-agent${openKey === a.key ? ' sel' : ''}`} onClick={() => pick(openKey === a.key ? null : a.key)} aria-label={`${a.name}: ${health(a).label}`} title={`${a.name} · ${a.runKey ? ago(a.runs[0]?.ran_at) : 'עובד תמיד'}`}>
                          <span className="rt-ring" style={{ background: a.runKey ? ring(a.runs) : `conic-gradient(${c1}, ${c2}, ${c1})` }}>
                            <span className="rt-face" aria-hidden="true">{ICON[a.key] || '🤖'}</span>
                            {(t === 'warn' || t === 'bad') && <span className="rt-flag" style={{ background: t === 'bad' ? '#EF4444' : '#F59E0B' }}>!</span>}
                          </span>
                          <em>{a.name}</em>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {open && (
          <>
            <div className="ag-scrim" onClick={() => setOpenKey(null)} />
            <aside className="ag-drawer" role="dialog" aria-modal="true" aria-label={open.name}>
              <div className="ag-dr-h">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <h3><span style={{ width: 44, height: 44, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 22, background: `radial-gradient(circle at 35% 30%, ${(DEPT_C[open.dept] || [])[0]}, ${(DEPT_C[open.dept] || [])[1]})` }}>{ICON[open.key] || '🤖'}</span>{open.name}</h3>
                  <button type="button" className="ag-x" onClick={() => setOpenKey(null)}>סגירה ✕</button>
                </div>
                <p style={{ margin: '8px 0 2px', color: 'var(--mute)', fontSize: 14 }}>{open.oneLine}</p>
                <p style={{ margin: 0, color: 'var(--faint)', fontSize: 13 }}>מתי: {open.when}</p>
                {open.link && <Link href={open.link.href} style={{ display: 'inline-block', marginTop: 8, color: 'var(--violet)', fontWeight: 600, fontSize: 13, textDecoration: 'none' }}>{open.link.label}</Link>}
              </div>
              <div className="ag-dr-b">
                <div className="ag-sec" style={{ marginTop: 4 }}>לכתוב לסוכן</div>
                <div className="ag-kinds">
                  {(['note', 'add', 'remove', 'pause'] as const).map((k) => (
                    <button key={k} type="button" className={`ag-kind${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}>
                      {k === 'note' ? 'הערה' : k === 'add' ? 'להוסיף לו משימה' : k === 'remove' ? 'להוריד ממנו משהו' : 'להשהות אותו'}
                    </button>
                  ))}
                </div>
                <textarea className="ag-ta" value={text} onChange={(e) => setText(e.target.value)} rows={3}
                  placeholder={kind === 'add' ? 'מה עוד הוא צריך לעשות?' : kind === 'remove' ? 'מה הוא צריך להפסיק לעשות?' : kind === 'pause' ? 'למה ולכמה זמן להשהות? (אפשר להשאיר ריק)' : 'מה חשוב לך שהוא ידע או ישנה?'} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="ag-send" disabled={saving || (!text.trim() && kind !== 'pause')} onClick={() => send(open.key, kind, text.trim() || 'להשהות את הסוכן עד שאגיד אחרת')}>
                    {saving ? 'שומרים…' : 'שליחה לסוכן'}
                  </button>
                  {saved && <span style={{ fontSize: 12.5, color: saved.startsWith('לא') ? 'var(--bad)' : 'var(--ok)' }}>{saved}</span>}
                </div>

                <div className="ag-sec">ריצות אחרונות</div>
                {!open.runKey && <div style={{ fontSize: 13, color: 'var(--faint)' }}>הסוכן הזה עובד לפי בקשה ולא מדווח ריצות.</div>}
                {open.runKey && !open.runs.length && <div style={{ fontSize: 13, color: 'var(--faint)' }}>אין עדיין ריצות להצגה.</div>}
                {open.runs.map((r, i) => (
                  <div key={i} className="ag-run">
                    <i className={`ag-dot-${r.status === 'error' ? 'bad' : r.status === 'warn' ? 'warn' : 'ok'}`} />
                    <div><span style={{ color: 'var(--faint)', fontSize: 12 }}>{fmt(r.ran_at)}</span><div style={{ color: 'var(--ink)', lineHeight: 1.55 }}>{r.summary || '—'}</div></div>
                  </div>
                ))}

                <div className="ag-sec">מה הוא עושה</div>
                {open.duties.map((t) => (
                  <div key={t} className="ag-row">
                    <span>{t}</span>
                    <button type="button" className="ag-x" disabled={saving} onClick={() => { if (window.confirm(`לבקש להוריד מ"${open.name}": ${t}?`)) send(open.key, 'remove', `להפסיק: ${t}`); }}>להוריד</button>
                  </div>
                ))}
                <div className="ag-sec">מה הוא אף פעם לא עושה</div>
                {open.never.map((t) => <div key={t} className="ag-row" style={{ color: 'var(--mute)' }}><span>{t}</span></div>)}

                {open.key === 'social' && <div style={{ marginTop: 20 }}><SocialPanel /></div>}

                {open.notes.length > 0 && (
                  <>
                    <div className="ag-sec">ההערות שלך לסוכן</div>
                    {open.notes.map((n) => (
                      <div key={n.id} className="ag-row" style={{ display: 'block' }}>
                        <div><b>{KIND[n.kind] || n.kind}:</b> {n.text} <span style={{ color: 'var(--faint)', fontSize: 12 }}>· {fmt(n.created_at)}</span></div>
                        <div style={{ fontSize: 12.5, marginTop: 3, color: n.status === 'applied' ? 'var(--ok)' : n.status === 'dismissed' ? 'var(--faint)' : 'var(--warn)' }}>
                          {n.status === 'applied' ? `בוצע${n.result ? `: ${n.result}` : ''}` : n.status === 'dismissed' ? 'לא בוצע' : 'בטיפול - העוזר הביצועי ייישם בריצה הקרובה'}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </aside>
          </>
        )}
      </div>
    </CeoShell>
  );
}
