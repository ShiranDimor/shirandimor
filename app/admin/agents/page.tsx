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

const KIND: Record<string, string> = { note: 'הערה', add: 'להוסיף', remove: 'להוריד', pause: 'להשהות' };
const fmt = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });

function health(a: Agent): { label: string; color: string; bg: string } {
  if (!a.runKey) return { label: 'לא מדווח ללוח', color: ceo.neutral, bg: ceo.neutralBg };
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
  const card: React.CSSProperties = { background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: 14, textAlign: 'right', cursor: 'pointer', fontFamily: 'inherit', color: ceo.textPrimary, width: '100%' };

  return (
    <CeoShell title="הצוות שלי" subtitle="כל הסוכנים שעובדים בשבילך, לפי מחלקות. לחיצה על סוכן מראה מה הוא עושה, ואפשר לכתוב לו הערות">
      {err && <div style={{ color: ceo.danger, marginBottom: 12 }}>{err}</div>}
      {!agents && !err && <div style={{ color: ceo.textTertiary }}>טוענים…</div>}

      {agents && (() => {
        const bad = agents.filter((a) => ([ceo.danger, ceo.warning] as string[]).includes(health(a).color));
        return (
          <section style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: 16, marginBottom: 22 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
              <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>📣 בקשה לכל הצוות</h2>
              <span style={{ fontSize: 13, color: bad.length ? ceo.warning : ceo.textTertiary }}>
                {agents.length} סוכנים · {bad.length ? `${bad.length} צריכים תשומת לב: ${bad.map((a) => a.name).join(', ')}` : 'כולם תקינים'}
              </span>
            </div>
            <div style={{ fontSize: 13, color: ceo.textSecondary, marginBottom: 10 }}>
              כותבים פעם אחת - והעוזר הביצועי מעביר את זה לכל סוכן ומיישם. בנוסף, כל יום ראשון בבוקר כל סוכן עובר אוטומטית על השבוע שלו ומשתפר לבד - אין צורך להיכנס לכאן.
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              {['כל סוכן: לבדוק את כל מה שהוא עושה ולשפר', 'לבדוק שאף סוכן לא מפספס משימות או נכשל בשקט', 'לקצר את מה שמגיע אליי - רק מה שבאמת צריך אותי'].map((q) => (
                <button key={q} type="button" onClick={() => setAllText(q)} style={{ fontSize: 12, padding: '6px 10px', borderRadius: 999, border: `1px solid ${ceo.border}`, background: 'transparent', color: ceo.textSecondary, cursor: 'pointer', fontFamily: 'inherit' }}>{q}</button>
              ))}
            </div>
            <textarea value={allText} onChange={(e) => setAllText(e.target.value)} rows={2} placeholder="מה לבקש מכל הסוכנים?" style={{ width: '100%', boxSizing: 'border-box', background: ceo.bg, color: ceo.textPrimary, border: `1px solid ${ceo.border}`, borderRadius: 10, padding: 10, fontFamily: 'inherit', fontSize: 14, resize: 'vertical' }} />
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
              <button type="button" disabled={saving || !allText.trim()} onClick={() => sendAll(allText)} style={{ padding: '8px 18px', borderRadius: 10, border: 'none', background: ceo.accent, color: '#fff', fontWeight: 600, cursor: 'pointer', opacity: saving || !allText.trim() ? 0.5 : 1, fontFamily: 'inherit' }}>שליחה לכל הצוות</button>
              {allSaved && <span style={{ fontSize: 13, color: ceo.textSecondary }}>{allSaved}</span>}
            </div>
            {allNotes.length > 0 && (
              <div style={{ marginTop: 12, display: 'grid', gap: 6 }}>
                {allNotes.slice(0, 4).map((n) => (
                  <div key={n.id} style={{ fontSize: 13, color: ceo.textSecondary }}>
                    <span style={{ color: n.status === 'applied' ? ceo.success : ceo.warning }}>{n.status === 'applied' ? '✓ בוצע' : '⏳ בעבודה'}</span> · {n.text}{n.result ? ` - ${n.result}` : ''}
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })()}

      {agents && DEPTS.map((d) => {
        const list = agents.filter((a) => a.dept === d);
        if (!list.length) return null;
        return (
          <section key={d} style={{ marginBottom: 22 }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, color: ceo.textSecondary, margin: '0 0 10px' }}>{d}</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
              {list.map((a) => {
                const h = health(a);
                const openNotes = a.notes.filter((n) => n.status === 'open').length;
                return (
                  <button key={a.key} type="button" style={{ ...card, borderColor: openKey === a.key ? ceo.accent : ceo.border }} onClick={() => { setOpenKey(openKey === a.key ? null : a.key); setSaved(''); setText(''); setKind('note'); }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <b style={{ fontSize: 15 }}>{a.name}</b>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: h.color, background: h.bg, borderRadius: 999, padding: '2px 9px', whiteSpace: 'nowrap' }}>{h.label}</span>
                    </div>
                    <div style={{ fontSize: 13, color: ceo.textSecondary, lineHeight: 1.5, marginBottom: 8 }}>{a.oneLine}</div>
                    <div style={{ fontSize: 12, color: ceo.textTertiary }}>{a.when}{openNotes ? ` · ${openNotes} הערות בטיפול` : ''}</div>
                  </button>
                );
              })}
            </div>

            {open && open.dept === d && (
              <div style={{ background: ceo.surface, border: `1px solid ${ceo.accent}`, borderRadius: 14, padding: 18, marginTop: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                  <h3 style={{ fontSize: 18, margin: 0 }}>{open.name}</h3>
                  <div style={{ display: 'flex', gap: 10 }}>
                    {open.link && <Link href={open.link.href} style={{ color: ceo.accent, fontWeight: 600, fontSize: 13, textDecoration: 'none' }}>{open.link.label}</Link>}
                    <button type="button" onClick={() => setOpenKey(null)} style={{ background: 'none', border: 'none', color: ceo.textTertiary, cursor: 'pointer', fontSize: 13, fontFamily: 'inherit' }}>סגירה</button>
                  </div>
                </div>
                <p style={{ margin: '0 0 4px', color: ceo.textSecondary, fontSize: 14 }}>{open.oneLine}</p>
                <p style={{ margin: '0 0 14px', color: ceo.textTertiary, fontSize: 13 }}>מתי: {open.when}</p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>מה הוא עושה</div>
                    {open.duties.map((t) => (
                      <div key={t} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, padding: '6px 0', borderBottom: `1px solid ${ceo.borderSoft}`, fontSize: 13 }}>
                        <span>{t}</span>
                        <button type="button" disabled={saving} onClick={() => { if (window.confirm(`לבקש להוריד מ"${open.name}": ${t}?`)) send(open.key, 'remove', `להפסיק: ${t}`); }}
                          style={{ background: 'none', border: 'none', color: ceo.textTertiary, cursor: 'pointer', fontSize: 12, whiteSpace: 'nowrap', fontFamily: 'inherit' }}>להוריד</button>
                      </div>
                    ))}
                    <div style={{ fontWeight: 600, fontSize: 13.5, margin: '14px 0 6px' }}>מה הוא אף פעם לא עושה</div>
                    {open.never.map((t) => <div key={t} style={{ fontSize: 13, color: ceo.textSecondary, padding: '3px 0' }}>{t}</div>)}
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>ריצות אחרונות</div>
                    {!open.runKey && <div style={{ fontSize: 13, color: ceo.textTertiary }}>הסוכן הזה לא מדווח ללוח.</div>}
                    {open.runKey && !open.runs.length && <div style={{ fontSize: 13, color: ceo.textTertiary }}>אין עדיין ריצות להצגה.</div>}
                    {open.runs.map((r, i) => (
                      <div key={i} style={{ fontSize: 12.5, padding: '6px 0', borderBottom: `1px solid ${ceo.borderSoft}` }}>
                        <span style={{ color: ceo.textTertiary }}>{fmt(r.ran_at)}</span> · <span style={{ color: r.status === 'error' ? ceo.danger : r.status === 'warn' ? ceo.warning : ceo.textSecondary }}>{r.summary || '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {open.key === 'social' && <SocialPanel />}

                <div style={{ marginTop: 18, paddingTop: 14, borderTop: `1px solid ${ceo.border}` }}>
                  <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 8 }}>לכתוב לסוכן</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                    {(['note', 'add', 'remove', 'pause'] as const).map((k) => (
                      <button key={k} type="button" onClick={() => setKind(k)} style={{ border: `1px solid ${kind === k ? ceo.accent : ceo.border}`, background: kind === k ? ceo.accentSoft : ceo.surface, borderRadius: 999, padding: '5px 12px', fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit', color: ceo.textPrimary }}>
                        {k === 'note' ? 'הערה' : k === 'add' ? 'להוסיף לו משימה' : k === 'remove' ? 'להוריד ממנו משהו' : 'להשהות אותו'}
                      </button>
                    ))}
                  </div>
                  <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3}
                    placeholder={kind === 'add' ? 'מה עוד הוא צריך לעשות?' : kind === 'remove' ? 'מה הוא צריך להפסיק לעשות?' : kind === 'pause' ? 'למה ולכמה זמן להשהות? (אפשר להשאיר ריק)' : 'מה חשוב לך שהוא ידע או ישנה?'}
                    style={{ width: '100%', border: `1px solid ${ceo.border}`, borderRadius: 10, padding: 10, fontSize: 13.5, fontFamily: 'inherit', resize: 'vertical', color: ceo.textPrimary, background: ceo.surface }} />
                  <button type="button" disabled={saving || (!text.trim() && kind !== 'pause')} onClick={() => send(open.key, kind, text.trim() || 'להשהות את הסוכן עד שאגיד אחרת')}
                    style={{ marginTop: 8, background: ceo.accent, color: '#fff', border: 'none', borderRadius: 999, padding: '8px 18px', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', opacity: saving ? 0.6 : 1 }}>
                    {saving ? 'שומרים…' : 'שליחה לסוכן'}
                  </button>
                  {saved && <div style={{ fontSize: 12.5, color: saved.startsWith('לא') ? ceo.danger : ceo.success, marginTop: 8 }}>{saved}</div>}

                  {open.notes.length > 0 && (
                    <div style={{ marginTop: 14 }}>
                      <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>ההערות שלך לסוכן</div>
                      {open.notes.map((n) => (
                        <div key={n.id} style={{ fontSize: 13, padding: '8px 0', borderBottom: `1px solid ${ceo.borderSoft}` }}>
                          <div><b>{KIND[n.kind] || n.kind}:</b> {n.text} <span style={{ color: ceo.textTertiary, fontSize: 12 }}>· {fmt(n.created_at)}</span></div>
                          <div style={{ fontSize: 12.5, marginTop: 2, color: n.status === 'applied' ? ceo.success : n.status === 'dismissed' ? ceo.textTertiary : ceo.warning }}>
                            {n.status === 'applied' ? `בוצע${n.result ? `: ${n.result}` : ''}` : n.status === 'dismissed' ? 'לא בוצע' : 'בטיפול - העוזר הביצועי ייישם בריצה הקרובה'}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        );
      })}
    </CeoShell>
  );
}
