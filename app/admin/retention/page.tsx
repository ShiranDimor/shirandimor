'use client';

import { ACTIVATION_KIND_LABEL } from '@/lib/activationLabels';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo } from '@/lib/ceoTheme';
import { RETENTION_TEMPLATES, type RetentionKind } from '@/lib/retentionTemplates';
import { GOAL_LABEL } from '@/lib/memberGoals';
import { personalWaText, waLinkFor } from '@/lib/retentionWhatsApp';

type Row = { id: string; name: string; phone: string | null; dayN: number; goals: string[]; level: 'green' | 'orange' | 'red'; reasons: string[]; daysSinceSeen: number | null; pushOk: boolean; firstChargeDate: string | null; lastMessage: { kind: string; created_at: string; seen_at: string | null; clicked_at: string | null } | null; lastWa: string | null; did?: { lesson: boolean; live: boolean; path: number; pathTotal: number } };
type Board = { autoSend: boolean; lastRun: { summary: string; ran_at: string } | null; planned: { name: string; kind: string }[]; rows: Row[] };
const LEVEL: Record<string, { label: string; color: string; bg: string }> = {
  red: { label: 'דורש טיפול', color: ceo.danger, bg: 'rgba(220,38,38,0.10)' },
  orange: { label: 'לשים לב', color: ceo.warning, bg: 'rgba(180,83,9,0.10)' },
  green: { label: 'תקין', color: ceo.success, bg: ceo.successBg },
};
const KIND_LABEL: Record<string, string> = { after_losses: 'אחרי הפסדים', checkin: 'איך מרגיש לך', vanished: 'נעלם מהאתר', feedback: 'שאלה אישית', ...ACTIVATION_KIND_LABEL };
// "למה" בשפה קצרה - מה חסר כבר מופיע ב"מה עשה", אז כאן רק מה מדליק את הנורה
const shortReason = (t: string) => t.startsWith('בחודש הראשון') ? 'מאחר בצעדי הפתיחה של החודש הראשון' : t;
const Chip = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => (
  <span style={{ display: 'inline-block', margin: '0 0 4px 4px', padding: '2px 8px', borderRadius: 999, fontSize: 12, whiteSpace: 'nowrap', background: ok ? 'rgba(22,163,74,0.10)' : 'rgba(220,38,38,0.08)', color: ok ? ceo.success : ceo.danger }}>{ok ? '✓' : '✗'} {children}</span>
);
const fmtD = (iso: string) => { const d = new Date(iso); return `${d.getDate()}.${d.getMonth() + 1}`; };

// סוכן השימור (3.12) - שלב ראשון: שירן רואה ובודקת על עצמה את ההודעות שמנויים יקבלו
export default function RetentionPage() {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [board, setBoard] = useState<Board | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<'all' | 'red' | 'orange' | 'green' | 'new'>('all');
  // ?q=שם - הגעה מכרטיס משימה "לדבר עם X" (3.12): מציגים רק את המנוי הזה
  const [q, setQ] = useState('');
  useEffect(() => { try { setQ(new URLSearchParams(window.location.search).get('q') || ''); } catch { /* */ } }, []);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/admin/retention/board', { headers: { Authorization: `Bearer ${session?.access_token}` } });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error || 'שגיאה בטעינה'); return; }
      setBoard(j);
    })();
  }, []);

  const rows = (board?.rows || []).filter((r) => (!q || r.name.includes(q.trim())) && (filter === 'all' || (filter === 'new' ? r.dayN < 30 : r.level === filter)))
    .sort((a, b) => ({ red: 0, orange: 1, green: 2 }[a.level] - { red: 0, orange: 1, green: 2 }[b.level]) || a.dayN - b.dayN);
  const count = (l: string) => (board?.rows || []).filter((r) => r.level === l).length;
  const cell: React.CSSProperties = { padding: '10px 8px', borderBottom: `1px solid ${ceo.borderSoft}`, fontSize: 13, verticalAlign: 'top', textAlign: 'right' };

  // "✓ שלחתי" - נרשם אצלנו ובעמודת "שלחתי ווטסאפ" במאנדיי (השרת לא שולח כלום בווטסאפ)
  async function markSent(r: Row) {
    setBusy(r.id);
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/admin/trial-watch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify({ id: r.id }),
    });
    setBusy(null);
    if (!res.ok) { setErr('הסימון לא נשמר - כדאי לנסות שוב'); return; }
    const now = new Date().toISOString();
    setBoard((b) => b && { ...b, rows: b.rows.map((x) => (x.id === r.id ? { ...x, lastWa: now } : x)) });
  }

  async function sendTest(kind: RetentionKind) {
    setBusy(kind); setMsg('');
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/admin/retention/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify({ kind }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok || !j.ok) { setMsg(`השליחה נכשלה: ${j.error || 'שגיאה'}`); return; }
    setMsg(j.pushed
      ? 'נשלח אלייך: התראה לטלפון, והודעה אישית שמופיעה בעמוד הבית של האתר (shirandimor.com).'
      : 'ההודעה מופיעה בעמוד הבית של האתר. התראה לא יצאה - כנראה שההתראות לא מופעלות במכשיר הזה.');
  }

  return (
    <CeoShell title="סוכן השימור" subtitle="כל המנויים הפעילים - מי בסדר, מי צריך תשומת לב ולמה. מתחת: ההודעות האישיות, עם ניסיון שליחה אלייך">
      {err && <div style={{ color: ceo.danger, marginBottom: 12 }}>{err}</div>}
      {!board && !err && <div style={{ color: ceo.textTertiary, marginBottom: 16 }}>טוענים את המנויים…</div>}
      {board && (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            {([['all', `כולם (${board.rows.length})`], ['red', `דורש טיפול (${count('red')})`], ['orange', `לשים לב (${count('orange')})`], ['green', `תקין (${count('green')})`], ['new', `בחודש הראשון (${board.rows.filter((r) => r.dayN < 30).length})`]] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setFilter(k)}
                style={{ border: `1px solid ${filter === k ? ceo.accent : ceo.border}`, background: filter === k ? ceo.accentSoft : ceo.surface, color: ceo.textPrimary, borderRadius: 999, padding: '6px 14px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>{label}</button>
            ))}
          </div>
          <div style={{ background: board.autoSend ? ceo.successBg : 'rgba(180,83,9,0.08)', color: board.autoSend ? ceo.success : ceo.warning, borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 13 }}>
            {board.autoSend ? 'שליחה אוטומטית פעילה: הסוכן שולח הודעות אישיות לבד, פעם ביום בשעות המותרות.' : `שליחה אוטומטית עדיין כבויה - מחכה לאישור שלך על הנוסחים למטה. ${board.planned.length ? `היום היו מקבלים הודעה: ${board.planned.map((p) => `${p.name} (${KIND_LABEL[p.kind] || p.kind})`).join(', ')}.` : 'היום אף אחד לא היה מקבל הודעה.'}`}
            {board.lastRun && <div style={{ color: ceo.textTertiary, marginTop: 4 }}>ריצה אחרונה {fmtD(board.lastRun.ran_at)}: {board.lastRun.summary}</div>}
          </div>
          <div style={{ fontSize: 12.5, color: ceo.textSecondary, marginBottom: 10, lineHeight: 1.7 }}>
            <b style={{ color: ceo.danger }}>אדום</b> = בחודש הראשון בלי התראות או מאחר בכמה צעדי פתיחה, או לא נכנס שבועיים וגם לא מקבל התראות · <b style={{ color: ceo.warning }}>כתום</b> = דבר אחד חסר (ההתראות לא מגיעות, לא נכנס שבועיים, או לא עושה את מה שאמר שחשוב לו) · <b style={{ color: ceo.success }}>ירוק</b> = בסדר, או בשבוע הראשון (שם הוא מטופל ב"לידים חדשים")
          </div>
          {q && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, fontSize: 13 }}>
              <span>מציג רק את: <b>{q}</b></span>
              <button type="button" onClick={() => { setQ(''); try { window.history.replaceState(null, '', '/admin/retention'); } catch { /* */ } }} style={{ background: 'none', border: `1px solid ${ceo.border}`, borderRadius: 999, padding: '4px 12px', cursor: 'pointer', fontFamily: 'inherit', color: ceo.textSecondary }}>להציג את כולם</button>
            </div>
          )}
          <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, overflowX: 'auto', marginBottom: 28 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
              <thead><tr style={{ background: ceo.surfaceRaised }}>
                {['מנוי', 'מצב', 'מה עשה עד עכשיו', 'מה מדליק את הנורה', 'הודעה אחרונה מהאתר', ''].map((h) => <th key={h} style={{ ...cell, fontWeight: 600, color: ceo.textSecondary, fontSize: 12 }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((r) => {
                  const L = LEVEL[r.level];
                  const link = r.level !== 'green' ? waLinkFor(r.phone, personalWaText({ firstName: r.name.trim().split(/\s+/)[0] || '', pushOk: r.pushOk, daysSinceSeen: r.daysSinceSeen, did: r.did })) : null;
                  return (
                    <tr key={r.id}>
                      <td style={cell}><b>{r.name}</b><div style={{ color: ceo.textTertiary, fontSize: 12 }}>{r.dayN < 30 ? `יום ${r.dayN} בחודש הראשון${r.firstChargeDate ? ` · חיוב ${fmtD(r.firstChargeDate)}` : ''}` : `${Math.round(r.dayN / 30)} חודשים`}</div></td>
                      <td style={cell}><span style={{ background: L.bg, color: L.color, borderRadius: 999, padding: '3px 10px', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>{L.label}</span></td>
                      <td style={{ ...cell, maxWidth: 300 }}>
                        <Chip ok={r.pushOk}>התראות</Chip>
                        <Chip ok={!!r.did?.lesson}>שיעור</Chip>
                        <Chip ok={!!r.did?.live}>לייב</Chip>
                        <Chip ok={(r.did?.path || 0) > 0}>מסלול {r.did?.path || 0}/{r.did?.pathTotal || 10}</Chip>
                        <div style={{ color: ceo.textTertiary, fontSize: 12 }}>נכנס לאתר: {r.daysSinceSeen === null ? 'לא ידוע' : r.daysSinceSeen === 0 ? 'היום' : r.daysSinceSeen === 1 ? 'אתמול' : `לפני ${r.daysSinceSeen} ימים`}{r.goals.length ? ` · חשוב לו: ${r.goals.map((g) => GOAL_LABEL[g] || g).join(', ')}` : ''}</div>
                      </td>
                      <td style={{ ...cell, color: ceo.textSecondary, maxWidth: 240 }}>{r.reasons.length ? r.reasons.map(shortReason).join(' · ') : '—'}</td>
                      <td style={{ ...cell, color: ceo.textSecondary }}>{r.lastMessage ? `${KIND_LABEL[r.lastMessage.kind] || r.lastMessage.kind} · ${fmtD(r.lastMessage.created_at)}${r.lastMessage.clicked_at ? ' · לחץ' : r.lastMessage.seen_at ? ' · ראה' : ''}` : '—'}</td>
                      <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                        {r.lastWa && <div style={{ color: ceo.success, fontSize: 12, fontWeight: 600, marginBottom: 4 }}>✓ כתבת {fmtD(r.lastWa)}</div>}
                        {link && <a href={link} target="_blank" rel="noopener noreferrer" style={{ color: ceo.accent, fontWeight: 600, textDecoration: 'none' }}>לכתוב בווטסאפ</a>}
                        {link && (
                          <button type="button" onClick={() => markSent(r)} disabled={busy !== null}
                            style={{ display: 'block', marginTop: 6, background: 'none', border: `1px solid ${ceo.border}`, borderRadius: 999, padding: '3px 10px', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit', color: ceo.textSecondary }}>
                            {busy === r.id ? 'שומרים…' : '✓ שלחתי'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td style={{ ...cell, textAlign: 'center', color: ceo.textTertiary }} colSpan={6}>אין עדיין נתונים להצגה</td></tr>}
              </tbody>
            </table>
          </div>
          <h3 style={{ fontSize: 16, margin: '0 0 10px', color: ceo.textPrimary }}>ההודעות שהסוכן שולח</h3>
        </>
      )}
      {msg && <div style={{ background: ceo.successBg, color: ceo.success, borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 13.5 }}>{msg}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
        {(Object.keys(RETENTION_TEMPLATES) as RetentionKind[]).map((k) => {
          const t = RETENTION_TEMPLATES[k];
          return (
            <div key={k} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 12, color: ceo.accent, fontWeight: 600, marginBottom: 6 }}>{t.label}</div>
              <div style={{ fontSize: 12, color: ceo.textTertiary, marginBottom: 4 }}>ההתראה לטלפון:</div>
              <div style={{ fontSize: 13, color: ceo.textPrimary, background: ceo.surfaceRaised, borderRadius: 8, padding: '8px 10px', marginBottom: 10 }}><b>{t.title}</b><br />{t.push}</div>
              <div style={{ fontSize: 12, color: ceo.textTertiary, marginBottom: 4 }}>ההודעה באתר:</div>
              <div style={{ fontSize: 13, color: ceo.textSecondary, lineHeight: 1.6, whiteSpace: 'pre-line', flex: 1, marginBottom: 10 }}>{t.body}</div>
              <div style={{ fontSize: 12, color: ceo.textTertiary, marginBottom: 12 }}>כפתור: {t.ctaLabel}</div>
              <button type="button" onClick={() => sendTest(k)} disabled={busy !== null}
                style={{ background: ceo.accent, color: '#fff', border: 'none', borderRadius: 999, padding: '9px 14px', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                {busy === k ? 'שולחים…' : 'לשלוח ניסיון אליי'}
              </button>
            </div>
          );
        })}
      </div>
    </CeoShell>
  );
}
