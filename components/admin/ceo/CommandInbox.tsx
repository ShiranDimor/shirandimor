'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

// ראש לוח המנכ"לית (שירן 3.12): תיבה אחת "מה לעשות?" לכל בקשה, ו"מחכה לך" - כל מה שהסוכנים
// צריכים ממנך במקום אחד, עם "מאשרת" / "לתקן" / "ראיתי". כך לא צריך לפתוח שיחות נפרדות
type Item = { id: string; title: string; from: string; note: string | null; status: string; at: string; file: string | null };
type Data = { waiting: Item[]; done: Item[]; working: Item[] };
const fmt = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
async function token() { const { data: { session } } = await supabase.auth.getSession(); return session?.access_token || ''; }

function Linkified({ text }: { text: string }) {
  return <>{text.split(/(https?:\/\/\S+)/g).map((p, i) => /^https?:\/\//.test(p)
    ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" style={{ color: ceo.accent, fontWeight: 600 }}>{p.includes('wa.me') ? 'לפתוח בווטסאפ (את שולחת)' : 'קישור'}</a>
    : <span key={i}>{p}</span>)}</>;
}

// extras: דברים שמחכים לה ושלא עוברים דרך התור (למשל עסקאות של תלמידי ליווי שמחכות לניתוח) - לינק בלבד
export default function CommandInbox({ extras = [] }: { extras?: { text: string; href: string }[] }) {
  const [d, setD] = useState<Data | null>(null);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [fixId, setFixId] = useState<string | null>(null);
  const [fixText, setFixText] = useState('');
  const [showWorking, setShowWorking] = useState(false);

  async function load() {
    const res = await fetch('/api/admin/inbox', { headers: { Authorization: `Bearer ${await token()}` } });
    if (res.ok) setD(await res.json());
  }
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []);

  async function post(body: object) {
    const res = await fetch('/api/admin/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    return res.ok ? null : (j.error || 'שגיאה');
  }

  async function ask() {
    setMsg('');
    let fileUrl: string | null = null;
    if (file) {
      setBusy('מעלים את הקובץ…');
      const path = `requests/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_').slice(-80)}`;
      const { error } = await supabase.storage.from('social-uploads').upload(path, file, { contentType: file.type || undefined });
      if (error) { setBusy(''); setMsg(`הקובץ לא עלה (${error.message}). אפשר להדביק לינק מהדרייב במקום.`); return; }
      fileUrl = supabase.storage.from('social-uploads').getPublicUrl(path).data.publicUrl;
    }
    setBusy('שולחים…');
    const err = await post({ action: 'ask', text, fileUrl });
    setBusy('');
    if (err) { setMsg(`לא נשלח: ${err}`); return; }
    setText(''); setFile(null); setMsg('קיבלתי. הצוות מטפל בריצה הקרובה (עד שעה), והתשובה תופיע כאן.');
    load();
  }

  async function act(id: string, action: 'approve' | 'fix' | 'seen', t = '') {
    setBusy(id);
    const err = await post({ action, id, text: t });
    setBusy('');
    if (err) { setMsg(`לא נשמר: ${err}`); return; }
    setFixId(null); setFixText('');
    load();
  }

  const box: React.CSSProperties = { background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: 16 };
  const btn = (primary: boolean): React.CSSProperties => ({ border: primary ? 'none' : `1px solid ${ceo.border}`, background: primary ? ceo.accent : ceo.surface, color: primary ? '#fff' : ceo.textPrimary, borderRadius: 999, padding: '6px 14px', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' });

  return (
    <div style={{ display: 'grid', gap: 14, marginBottom: 18 }}>
      {/* 1. מה שמחכה לה - תמיד ראשון. כשאין כלום: שורה אחת שקטה, בלי רעש (שירן 4.12) */}
      {d && d.waiting.length === 0 && extras.length === 0 && (
        <div style={{ ...box, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10, borderColor: ceo.borderSoft }}>
          <span style={{ color: ceo.success, fontWeight: 800 }}>✓</span>
          <span style={{ fontSize: 14, fontWeight: 600 }}>אין כרגע שום דבר שמחכה לך</span>
          <span style={{ fontSize: 12.5, color: ceo.textTertiary }}>· כשיהיה, תקבלי התראה לנייד</span>
        </div>
      )}
      {d && (d.waiting.length > 0 || extras.length > 0) && (
        <div style={{ ...box, borderColor: ceo.danger }}>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 8 }}>מחכה לך <span style={{ color: ceo.danger }}>({d.waiting.length + extras.length})</span></div>
          {extras.map((x) => (
            <a key={x.href + x.text} href={x.href} style={{ display: 'block', padding: '10px 0', borderBottom: `1px solid ${ceo.borderSoft}`, fontSize: 13.5, fontWeight: 600, color: ceo.textPrimary, textDecoration: 'none' }}>
              {x.text} <span style={{ color: ceo.accent, fontWeight: 600 }}>← לפתוח</span>
            </a>
          ))}
          {d.waiting.map((w) => (
            <div key={w.id} style={{ padding: '10px 0', borderBottom: `1px solid ${ceo.borderSoft}` }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{w.title} <span style={{ fontSize: 11.5, fontWeight: 400, color: ceo.textTertiary }}>· {w.from} · {fmt(w.at)}</span></div>
              {w.note && <div style={{ fontSize: 13, color: ceo.textSecondary, whiteSpace: 'pre-line', lineHeight: 1.55, margin: '4px 0 8px' }}><Linkified text={w.note} /></div>}
              {fixId === w.id ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input value={fixText} onChange={(e) => setFixText(e.target.value)} placeholder="מה לתקן / להוסיף?" style={{ flex: 1, minWidth: 200, border: `1px solid ${ceo.border}`, borderRadius: 8, padding: '6px 10px', fontSize: 13, fontFamily: 'inherit', color: ceo.textPrimary, background: ceo.surface }} />
                  <button type="button" disabled={busy === w.id || !fixText.trim()} onClick={() => act(w.id, 'fix', fixText)} style={btn(true)}>שליחה</button>
                  <button type="button" onClick={() => setFixId(null)} style={btn(false)}>ביטול</button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" disabled={busy === w.id} onClick={() => act(w.id, 'approve')} style={btn(true)}>✓ מאשרת</button>
                  <button type="button" onClick={() => { setFixId(w.id); setFixText(''); }} style={btn(false)}>✏️ לתקן</button>
                  <button type="button" disabled={busy === w.id} onClick={() => act(w.id, 'seen')} style={{ ...btn(false), border: 'none', color: ceo.textTertiary }}>לא צריך</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <div style={{ ...box, borderColor: ceo.accent, background: ceo.accentSoft }}>
        <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>מה לעשות?</div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2}
          placeholder='כל בקשה לצוות, במילים שלך: "תעלה את הסרטון הזה כרילס מחר", "למה ירדו הלידים השבוע?", "תוסיף לדור תשובה על..."'
          style={{ width: '100%', border: `1px solid ${ceo.border}`, borderRadius: 10, padding: 10, fontSize: 14, fontFamily: 'inherit', resize: 'vertical', color: ceo.textPrimary, background: ceo.surface }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
          <label style={{ fontSize: 12.5, color: ceo.textSecondary, cursor: 'pointer', border: `1px dashed ${ceo.border}`, borderRadius: 8, padding: '6px 10px', background: ceo.surface }}>
            {file ? `📎 ${file.name}` : '📎 לצרף קובץ'}
            <input type="file" style={{ display: 'none' }} onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
          {d && (d.working.length > 0) && (
            <button type="button" onClick={() => setShowWorking(!showWorking)} style={{ background: 'none', border: 'none', color: ceo.textTertiary, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>
              {d.working.length} בטיפול עכשיו {showWorking ? '⌃' : '⌄'}
            </button>
          )}
          <button type="button" disabled={!!busy || !text.trim()} onClick={ask} style={{ ...btn(true), marginInlineStart: 'auto', padding: '8px 20px', fontSize: 13.5, opacity: busy || !text.trim() ? 0.6 : 1 }}>{busy && !busy.match(/^[0-9a-f-]{36}$/) ? busy : 'שליחה לצוות'}</button>
        </div>
        {msg && <div style={{ fontSize: 12.5, marginTop: 8, color: msg.startsWith('לא') || msg.startsWith('הקובץ') ? ceo.danger : ceo.success }}>{msg}</div>}
        {showWorking && d && (
          <div style={{ marginTop: 10 }}>
            {d.working.map((w) => <div key={w.id} style={{ fontSize: 12.5, color: ceo.textSecondary, padding: '4px 0' }}>{w.status === 'working' ? '⏳ עובדים על זה:' : '🕐 בתור:'} {w.title} <span style={{ color: ceo.textTertiary }}>· {w.from}</span></div>)}
          </div>
        )}
      </div>

      {/* 3. מה שבוצע - לידיעה בלבד, מקופל. בלי לחייב "ראיתי" על כל שורה */}
      {d && d.done.length > 0 && (
        <details style={{ ...box, padding: '10px 16px' }}>
          <summary style={{ cursor: 'pointer', fontSize: 13.5, fontWeight: 600, color: ceo.textSecondary }}>הצוות סיים {d.done.length} דברים לאחרונה · לפירוט</summary>
          <div style={{ marginTop: 6 }}>
          {d.done.map((w) => (
            <div key={w.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0', borderBottom: `1px solid ${ceo.borderSoft}` }}>
              <div style={{ flex: 1, fontSize: 13 }}>
                <b>{w.title}</b> <span style={{ fontSize: 11.5, color: ceo.textTertiary }}>· {w.from} · {fmt(w.at)}</span>
                {w.note && <div style={{ color: ceo.success, whiteSpace: 'pre-line', marginTop: 2 }}><Linkified text={w.note} /></div>}
              </div>
              <button type="button" disabled={busy === w.id} onClick={() => act(w.id, 'seen')} style={btn(false)}>ראיתי</button>
            </div>
          ))}
          </div>
          <button type="button" disabled={busy === 'מסמנים…'} onClick={async () => { setBusy('מסמנים…'); await post({ action: 'seen_all' }); setBusy(''); load(); }} style={{ ...btn(false), marginTop: 10 }}>ראיתי הכל</button>
        </details>
      )}
    </div>
  );
}
