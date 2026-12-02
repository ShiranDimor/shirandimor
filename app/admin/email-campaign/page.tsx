'use client';

// קמפיין מיילים - מייל "הדלת פתוחה" לשלוש קבוצות במאנדיי. נשלח רק בלחיצה של שירן.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

type Data = { subject: string; html: string; totalInGroups: number; perGroup: Record<string, number>; skipped: Record<string, number>; sentBefore: number; recipients: { email: string; first: string; group: string; fixedFrom?: string }[]; removedList?: { name: string; email: string; group: string; why: string }[] };
const SKIP_LABELS: Record<string, string> = { noEmail: 'בלי מייל תקין', removeStatus: 'מופיעים ב"הסר" (קבוצה או סטטוס)', activeSubscriber: 'מנויים פעילים', blocked: 'חסומים', optedOut: 'ביקשו הסרה', usedBothTrials: 'ניצלו ₪1 פעמיים', duplicate: 'כפולים', alreadySent: 'כבר קיבלו' };

async function token() { const { data: { session } } = await supabase.auth.getSession(); return session?.access_token || ''; }

export default function EmailCampaignPage() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [armed, setArmed] = useState(false);

  async function load() {
    setErr('');
    const res = await fetch('/api/admin/email-campaign', { headers: { Authorization: `Bearer ${await token()}` } });
    const j = await res.json();
    if (!res.ok) { setErr(j.error || 'שגיאה'); return; }
    setData(j);
  }
  useEffect(() => { load(); }, []);

  async function post(body: Record<string, unknown>, label: string) {
    setBusy(label); setMsg('');
    const res = await fetch('/api/admin/email-campaign', { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await res.json();
    setBusy(''); setArmed(false);
    if (!res.ok) { setMsg(`❌ ${j.error || 'שגיאה'}`); return; }
    setMsg(body.test ? '✓ מייל בדיקה נשלח אלייך' : `✓ נשלח ל-${j.sent} נמענים${j.failed?.length ? ` · ${j.failed.length} נכשלו` : ''}. במאנדיי סומן "שלחתי ווטסאפ" עם התאריך של היום.`);
    if (!body.test) load();
  }

  const list = useMemo(() => (data?.recipients || []).filter((r) => (!group || r.group === group) && (!q || r.email.includes(q.toLowerCase()) || r.first.includes(q))), [data, q, group]);

  return (
    <div className="wrap" style={{ maxWidth: 1100 }}>
      <header><Link href="/" className="brand">מסחר <span>אחראי</span> במניות</Link><Link href="/admin" className="nav-link">לוח בקרה</Link></header>
      <h1 style={{ fontSize: 22, margin: '8px 0 4px' }}>✉️ קמפיין מיילים: "הדלת פתוחה"</h1>
      <p style={{ color: 'var(--text-secondary)', fontSize: 13.5, marginBottom: 16 }}>רק לקבוצות במאנדיי: קבוצת עדכונים, נרשם וביטל, לידים לא רלוונטים. כל נמען מקבל מייל נפרד, אף אחד לא רואה כתובות של אחרים. לא יוצא כלום עד שתלחצי.</p>
      {err && <p style={{ color: 'var(--loss)' }}>{err}</p>}
      {!data && !err && <p style={{ color: 'var(--text-tertiary)' }}>טוענים את הרשימה ממאנדיי...</p>}
      {data && (
        <div className="ec-grid">
          <div>
            <div className="ec-card">
              <div className="ec-k">נושא</div><div style={{ fontWeight: 700, marginBottom: 10 }}>{data.subject}</div>
              <iframe title="תצוגת המייל" srcDoc={data.html} style={{ width: '100%', height: 760, border: 0, borderRadius: 10, background: '#121013' }} />
            </div>
          </div>
          <div>
            <div className="ec-card">
              <div className="ec-big">{data.recipients.length}<span>נמענים יקבלו את המייל</span></div>
              <div className="ec-row">{Object.entries(data.perGroup).map(([g, n]) => <button key={g} className={`ec-chip ${group === g ? 'on' : ''}`} onClick={() => setGroup(group === g ? '' : g)}>{g} <b>{n}</b></button>)}</div>
              <div className="ec-k" style={{ marginTop: 10 }}>לא יקבלו (מתוך {data.totalInGroups} בקבוצות)</div>
              <div className="ec-skip">{Object.entries(data.skipped).filter(([, n]) => n).map(([k, n]) => <span key={k}>{SKIP_LABELS[k] || k}: <b>{n}</b></span>)}</div>
              <div className="ec-actions">
                <button className="ec-btn ghost" disabled={!!busy} onClick={() => post({ test: true }, 'test')}>{busy === 'test' ? 'שולחת...' : 'לשלוח לי מייל בדיקה'}</button>
                {!armed ? (
                  <button className="ec-btn" disabled={!!busy || !data.recipients.length} onClick={() => setArmed(true)}>לשלוח ל-{data.recipients.length} נמענים</button>
                ) : (
                  <button className="ec-btn danger" disabled={!!busy} onClick={() => post({ send: true, expected: data.recipients.length }, 'send')}>{busy === 'send' ? 'שולחת... (עד 3 דקות)' : `בטוחה? לחיצה נוספת שולחת ל-${data.recipients.length}`}</button>
                )}
              </div>
              {armed && !busy && <button className="ec-cancel" onClick={() => setArmed(false)}>ביטול</button>}
              {msg && <p className="ec-msg">{msg}</p>}
            </div>
            <div className="ec-card">
              <input className="ec-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש לפי שם או מייל" />
              <div className="ec-list">
                {list.map((r) => <div key={r.email}><span>{r.first || '—'}</span><span dir="ltr" title={r.fixedFrom ? `תוקן מ-${r.fixedFrom}` : undefined}>{r.email}{r.fixedFrom ? ' ✎' : ''}</span><em>{r.group}</em></div>)}
              </div>
              {!!data.removedList?.length && (
                <details style={{ marginTop: 10 }}>
                  <summary style={{ cursor: 'pointer', fontSize: 13 }}>לא יקבלו בגלל "הסר" ({data.removedList.length})</summary>
                  <div className="ec-list">{data.removedList.map((r) => <div key={r.email + r.name}><span>{r.name}</span><span dir="ltr">{r.email}</span><em>{r.why}</em></div>)}</div>
                </details>
              )}
              <p style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 8 }}>✎ = מייל שתוקן (למשל gmal → gmail). מוצגים {list.length}. מי שלא אמור לקבל - להעביר אותו במאנדיי לקבוצה אחרת ולרענן.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
