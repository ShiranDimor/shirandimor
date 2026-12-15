'use client';

// קמפיין מיילים - מייל "הדלת פתוחה" לשלוש קבוצות במאנדיי. נשלח רק בלחיצה של שירן.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

type SeriesItem = { id: string; sendOn: string; subject: string; approvedAt: string | null; sentCount: number; html: string };
type Data = { series?: SeriesItem[]; budgetLeft?: number; subject: string; html: string; totalInGroups: number; perGroup: Record<string, number>; skipped: Record<string, number>; sentBefore: number; recipients: { email: string; first: string; group: string; fixedFrom?: string }[]; removedList?: { name: string; email: string; group: string; why: string }[] };
const DELIV_LABELS: Record<string, string> = { delivered: '✓ נמסר', bounced: '✗ חזר (כתובת לא תקינה)', complained: '⚠ סימן כספאם', delivery_delayed: '⏳ מתעכב', sent: 'יצא, מחכה לאישור', unknown: 'לא נמצא' };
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
  const [openStep, setOpenStep] = useState<string | null>(null);
  const [deliv, setDeliv] = useState<{ total: number; counts: Record<string, number>; rows: { email: string; status: string }[] } | null>(null);
  async function loadDelivery() {
    setBusy('deliv'); setDeliv(null);
    const res = await fetch('/api/admin/email-campaign?delivery=winback', { headers: { Authorization: `Bearer ${await token()}` } });
    const j = await res.json(); setBusy('');
    if (!res.ok) { setMsg(`❌ ${j.error || 'שגיאה'}`); return; }
    setDeliv(j);
  }

  async function load() {
    setErr('');
    // קודם הסדרה (מהיר), ואז כל השאר (רשימות ממאנדיי - לוקח כמה שניות)
    fetch('/api/admin/email-campaign?only=series', { headers: { Authorization: `Bearer ${await token()}` } })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.series) setData((d) => (d ? { ...d, series: j.series, budgetLeft: j.budgetLeft } : ({ series: j.series, budgetLeft: j.budgetLeft } as any))); }).catch(() => {});
    const res = await fetch('/api/admin/email-campaign', { headers: { Authorization: `Bearer ${await token()}` } });
    const j = await res.json();
    if (!res.ok) { setErr(j.error || 'שגיאה'); return; }
    setData(j);
  }
  useEffect(() => { load(); }, []);
  // השהיה (שירן 8.12): כשמושהה הסוכן לא שולח כלום, גם מיילים שאושרו
  const [paused, setPaused] = useState<boolean | null>(null);
  useEffect(() => { supabase.from('admin_kv').select('value').eq('key', 'email_campaigns_paused').maybeSingle().then(({ data }) => setPaused(Boolean(data?.value))); }, []);
  async function togglePause() {
    if (paused) await supabase.from('admin_kv').delete().eq('key', 'email_campaigns_paused');
    else await supabase.from('admin_kv').upsert({ key: 'email_campaigns_paused', value: 'הושהה מהעמוד', updated_at: new Date().toISOString() });
    setPaused(!paused);
  }

  async function post(body: Record<string, unknown>, label: string) {
    setBusy(label); setMsg('');
    const res = await fetch('/api/admin/email-campaign', { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await res.json();
    setBusy(''); setArmed(false);
    if (!res.ok) { setMsg(`❌ ${j.error || 'שגיאה'}`); return; }
    if (body.approveSeries) { load(); return; }
    if (body.testSeries) { setMsg(j.sent ? '✓ מייל בדיקה נשלח אלייך' : `❌ ${j.lastError || 'לא נשלח'}`); return; }
    setMsg(body.test ? '✓ מייל בדיקה נשלח אלייך' : `✓ נשלח ל-${j.sent} נמענים${j.failed?.length ? ` · ${j.failed.length} נכשלו` : ''}. במאנדיי סומן "שלחתי ווטסאפ" עם התאריך של היום.`);
    if (!body.test) load();
  }

  const list = useMemo(() => (data?.recipients || []).filter((r) => (!group || r.group === group) && (!q || r.email.includes(q.toLowerCase()) || r.first.includes(q))), [data, q, group]);

  return (
    <div className="wrap" style={{ maxWidth: 1100 }}>
      <header><Link href="/" className="brand">מסחר <span>אחראי</span> במניות</Link><Link href="/admin" className="nav-link">לוח בקרה</Link></header>
      <div className="ec-card" style={{ marginBottom: 18, borderColor: '#25D366' }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>📣 מייל "עדכון קטן - ממשיכים כרגיל באתר עם ערוץ חדש"</div>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 10 }}>יוצא כל יום ב-17:00 במנה של עד 100, עד שכולם מקבלים. בלי נרשמים לקורסים, לידים כפולים, נרשם ביטל וביקש הסר, הסר - מדברים עסקאות וסטטוס "הסר". עותק ראשון אלייך.</div>
        <button disabled={!!busy} onClick={async () => { setBusy('gc'); setMsg(''); const res = await fetch('/api/admin/email-campaign', { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ groupClosed: true }) }); const j = await res.json(); setBusy(''); setMsg(res.ok ? `✓ נשלח עכשיו ל-${j.sent}. נשארו ${j.left ?? 0} למנות הבאות.${j.log?.length ? ' ' + j.log.join(' · ') : ''}` : `❌ ${j.error || 'שגיאה'}`); }} className="btn-primary" style={{ padding: '10px 16px', cursor: 'pointer' }}>{busy === 'gc' ? 'שולח...' : 'לשלוח מנה עכשיו'}</button>
        {msg && busy === '' && <div style={{ marginTop: 8, fontSize: 14 }}>{msg}</div>}
      </div>
      {paused !== null && (
        <div className="ec-card" style={{ marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderColor: paused ? '#FFB648' : undefined }}>
          <div style={{ fontSize: 14 }}>{paused ? <><b>⏸ השליחה מושהית.</b> סוכן המיילים לא שולח כלום, גם לא מיילים שכבר אישרת. מיילי האתר (כניסה, ברוכים הבאים) ממשיכים כרגיל.</> : <><b>▶ השליחה פעילה.</b> מיילים שאישרת יוצאים בתאריך שלהם ב-10:07.</>}</div>
          <button onClick={togglePause} className="btn-secondary" style={{ padding: '8px 14px', cursor: 'pointer' }}>{paused ? 'לחדש את השליחה' : 'להשהות את השליחה'}</button>
        </div>
      )}
      {data?.series && (
        <div className="ec-card" style={{ marginBottom: 18 }}>
          <h2 style={{ fontSize: 18, margin: '0 0 4px' }}>📬 סדרת מיילים (פעמיים בשבוע, עד 31.12)</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: '0 0 10px' }}>לאותן שלוש קבוצות ובאותם סינונים. כל מייל יוצא בבוקר של התאריך שלו (10:07) - <b>רק אם אישרת אותו</b>. המכסה היומית: נשארו היום {data.budgetLeft ?? '-'} מיילים לקמפיינים (תמיד נשארים 10 לשאר האתר).</p>
          {data.series.map((s) => (
            <div key={s.id} className="ser-row">
              <div className="ser-h" onClick={() => setOpenStep(openStep === s.id ? null : s.id)}>
                <span className="d">{s.sendOn.slice(8)}.{s.sendOn.slice(5, 7)}</span>
                <b>{s.subject.replace('פרסומת | ', '')}</b>
                <em className={s.approvedAt ? 'ok' : ''}>{s.sentCount ? `נשלח ל-${s.sentCount}` : s.approvedAt ? '✓ מאושר' : 'מחכה לאישור'}</em>
                <span className="t">{openStep === s.id ? '▲' : '▼'}</span>
              </div>
              {openStep === s.id && (
                <div className="ser-body">
                  <iframe title={s.subject} srcDoc={s.html} style={{ width: '100%', height: 640, border: 0, borderRadius: 10, background: '#121013' }} />
                  <div className="ec-actions">
                    <button className="ec-btn ghost" disabled={!!busy} onClick={() => post({ testSeries: s.id }, 'test')}>לשלוח לי בדיקה</button>
                    {!s.sentCount && (s.approvedAt
                      ? <button className="ec-btn ghost" disabled={!!busy} onClick={() => post({ approveSeries: s.id, approved: false }, 'appr')}>לבטל אישור</button>
                      : <button className="ec-btn" disabled={!!busy} onClick={() => post({ approveSeries: s.id, approved: true }, 'appr')}>✓ מאשרת את המייל הזה</button>)}
                  </div>
                </div>
              )}
            </div>
          ))}
          {msg && <p className="ec-msg">{msg}</p>}
        </div>
      )}
      <h1 style={{ fontSize: 22, margin: '8px 0 4px' }}>✉️ קמפיין מיילים: "הדלת פתוחה"</h1>
      <p style={{ color: 'var(--text-secondary)', fontSize: 13.5, marginBottom: 16 }}>רק לקבוצות במאנדיי: קבוצת עדכונים, נרשם וביטל, לידים לא רלוונטים. כל נמען מקבל מייל נפרד, אף אחד לא רואה כתובות של אחרים. לא יוצא כלום עד שתלחצי.</p>
      {err && <p style={{ color: 'var(--loss)' }}>{err}</p>}
      {!data?.recipients && !err && <p style={{ color: 'var(--text-tertiary)' }}>טוענים את הרשימה ממאנדיי...</p>}
      {data?.recipients && (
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <b>מי קיבל בפועל?</b>
                <button className="ec-btn ghost" style={{ flex: 'none', minWidth: 0, padding: '8px 14px' }} disabled={!!busy} onClick={loadDelivery}>{busy === 'deliv' ? 'בודקת...' : 'לבדוק סטטוס מסירה'}</button>
              </div>
              {deliv && (<>
                <div className="ec-skip" style={{ marginTop: 10 }}>
                  {Object.entries(deliv.counts).map(([k, n]) => <span key={k}>{DELIV_LABELS[k] || k}: <b>{n}</b></span>)}
                </div>
                <div className="ec-list" style={{ maxHeight: 240, marginTop: 8 }}>
                  {deliv.rows.filter((r) => r.status !== 'delivered').map((r) => <div key={r.email}><span>{DELIV_LABELS[r.status] || r.status}</span><span dir="ltr">{r.email}</span><em /></div>)}
                </div>
                <p style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 6 }}>מוצגים רק מי שלא הגיע אליהם בוודאות. "נמסר" = הגיע לתיבה של הנמען (יכול להיות גם בקידומי מכירות/ספאם).</p>
              </>)}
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
