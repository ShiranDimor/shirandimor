'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

// "סוכן הלייבים" (שירן 9.12): מקום אחד לכל מה שקשור ללייבים - נושא, מצגת, הכנה. בוחרים לייב (או לא),
// כותבים מה רוצים, והסוכן מכין ומחזיר כאן קישור. לכל לייב קרוב רואים אם כבר יש לו מצגת
type L = { id: string; title: string; scheduled_at: string; open_to_all?: boolean; slides_url: string | null; prep_notes?: string | null };
type Req = { id: number; live_id: string | null; text: string; file_url: string | null; file_name: string | null; status: string; result: string | null; created_at: string };
type Data = { upcoming: L[]; past: L[]; requests: Req[] };

const fmt = (iso: string) => new Date(iso).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
async function token() { const { data: { session } } = await supabase.auth.getSession(); return session?.access_token || ''; }
const linkify = (t: string) => t.split(/(https:\/\/\S+)/g).map((p, i) => p.startsWith('https://') ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" style={{ color: ceo.accent }}>פתיחה</a> : p);

export default function LivesAgentPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [liveId, setLiveId] = useState('');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [reply, setReply] = useState<Record<number, string>>({});

  async function load() {
    const res = await fetch('/api/admin/live-agent', { headers: { Authorization: `Bearer ${await token()}` } });
    if (res.ok) setD(await res.json());
  }
  useEffect(() => { load(); }, []);

  async function send() {
    setMsg('');
    let fileUrl: string | null = null;
    if (file) {
      setBusy('מעלים את הקובץ…');
      const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80);
      const path = `lives/${new Date().toISOString().slice(0, 10)}/${Date.now()}_${safe}`;
      const { error } = await supabase.storage.from('social-uploads').upload(path, file, { contentType: file.type || undefined, upsert: false });
      if (error) { setBusy(''); setMsg(`הקובץ לא עלה (${error.message}). אפשר להעלות לדרייב ולהדביק כאן את הלינק.`); return; }
      fileUrl = supabase.storage.from('social-uploads').getPublicUrl(path).data.publicUrl;
    }
    setBusy('שולחים…');
    const res = await fetch('/api/admin/live-agent', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ text, liveId: liveId || null, fileUrl, fileName: file?.name || null }) });
    const j = await res.json().catch(() => ({}));
    setBusy('');
    if (!res.ok) { setMsg(`לא נשמר: ${j.error || 'שגיאה'}`); return; }
    setText(''); setFile(null);
    setMsg('קיבלתי. סוכן הלייבים מתחיל בריצה הקרובה (עד שעה), והתוצאה תופיע כאן.');
    load();
  }

  async function answer(id: number) {
    const t = (reply[id] || '').trim();
    if (!t) return;
    const res = await fetch('/api/admin/live-agent', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ replyTo: id, text: t }) });
    if (res.ok) { setReply((r) => ({ ...r, [id]: '' })); load(); }
  }

  const box: React.CSSProperties = { background: ceo.surfaceRaised, borderRadius: 12, padding: 14, color: ceo.textPrimary };
  const liveTitle = (id: string | null) => (d?.upcoming.concat(d.past).find((l) => l.id === id)?.title || '').replace(/\s*\(\d{2}\.\d{2}\.\d{4}\)\s*$/, '');

  return (
    <div style={{ display: 'grid', gap: 12, margin: '6px 0 22px' }}>
      <div style={{ ...box, background: ceo.accentSoft, border: `1px solid ${ceo.accent}` }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 2 }}>🎙 סוכן הלייבים</div>
        <div style={{ fontSize: 12.5, color: ceo.textSecondary, marginBottom: 8 }}>נושא, מצגת, מבנה ללייב - כל בקשה על לייבים נשלחת מכאן, והמצגת נשמרת ליד הלייב.</div>
        <select value={liveId} onChange={(e) => setLiveId(e.target.value)}
          style={{ width: '100%', border: `1px solid ${ceo.border}`, borderRadius: 10, padding: 8, fontSize: 13.5, fontFamily: 'inherit', marginBottom: 8, background: ceo.surface, color: ceo.textPrimary }}>
          <option value="">לאיזה לייב? (לא חובה)</option>
          {d?.upcoming.map((l) => <option key={l.id} value={l.id}>{fmt(l.scheduled_at)} · {l.title}</option>)}
        </select>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3}
          placeholder='למשל: "מחר בלייב אני רוצה לסחור יחד עם המצפנים, כולל קווי תמיכה והתנגדות - תכין מצגת קצרה"'
          style={{ width: '100%', border: `1px solid ${ceo.border}`, borderRadius: 10, padding: 10, fontSize: 13.5, fontFamily: 'inherit', resize: 'vertical', color: ceo.textPrimary, background: ceo.surface }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
          <label style={{ fontSize: 12.5, color: ceo.textSecondary, cursor: 'pointer', border: `1px dashed ${ceo.border}`, borderRadius: 8, padding: '6px 10px', background: ceo.surface }}>
            {file ? `📎 ${file.name}` : '📎 לצרף צילום מסך או קובץ'}
            <input type="file" style={{ display: 'none' }} onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
          <button type="button" disabled={!!busy || !text.trim()} onClick={send}
            style={{ marginInlineStart: 'auto', background: ceo.accent, color: '#fff', border: 'none', borderRadius: 999, padding: '8px 18px', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', opacity: busy || !text.trim() ? 0.6 : 1 }}>
            {busy || 'שליחה לסוכן הלייבים'}
          </button>
        </div>
        {msg && <div style={{ fontSize: 12.5, color: msg.startsWith('לא') || msg.startsWith('הקובץ') ? ceo.danger : ceo.success, marginTop: 8 }}>{msg}</div>}
      </div>

      {d && (
        <div style={box}>
          <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>הלייבים הקרובים - מה מוכן</div>
          {!d.upcoming.length && <div style={{ fontSize: 12.5, color: ceo.textTertiary }}>אין עדיין נתונים להצגה</div>}
          {d.upcoming.map((l) => (
            <div key={l.id} style={{ display: 'flex', gap: 8, fontSize: 12.5, padding: '6px 0', borderBottom: `1px solid ${ceo.borderSoft}`, alignItems: 'baseline', flexWrap: 'wrap' }}>
              <span style={{ color: ceo.textTertiary, whiteSpace: 'nowrap' }}>{fmt(l.scheduled_at)}</span>
              <span style={{ flex: 1 }}>{l.title}</span>
              {l.slides_url ? <a href={l.slides_url} target="_blank" rel="noopener noreferrer" style={{ color: ceo.success, fontWeight: 600 }}>✓ מצגת</a> : <span style={{ color: ceo.textTertiary }}>אין מצגת</span>}
              {l.prep_notes && <div style={{ flexBasis: '100%', color: ceo.textSecondary, fontSize: 12, whiteSpace: 'pre-line' }}>{l.prep_notes}</div>}
            </div>
          ))}
          {d.past.length > 0 && (
            <details style={{ marginTop: 8 }}>
              <summary style={{ fontSize: 12.5, color: ceo.textSecondary, cursor: 'pointer' }}>מצגות של לייבים שעברו ({d.past.length})</summary>
              {d.past.map((l) => (
                <div key={l.id} style={{ fontSize: 12.5, padding: '5px 0' }}>
                  <a href={l.slides_url!} target="_blank" rel="noopener noreferrer" style={{ color: ceo.accent }}>{l.title}</a>
                </div>
              ))}
            </details>
          )}
        </div>
      )}

      {d && d.requests.length > 0 && (
        <div style={box}>
          <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>הבקשות שלך</div>
          {d.requests.map((r) => (
            <div key={r.id} style={{ fontSize: 13, padding: '8px 0', borderBottom: `1px solid ${ceo.borderSoft}` }}>
              <div>{r.live_id && <b>{liveTitle(r.live_id)} · </b>}{r.text} <span style={{ color: ceo.textTertiary, fontSize: 12 }}>· {fmt(r.created_at)}</span></div>
              <div style={{ fontSize: 12.5, marginTop: 2, color: r.status === 'done' ? ceo.success : r.status === 'needs_shiran' ? ceo.warning : ceo.textSecondary }}>
                {r.status === 'done' ? <>בוצע{r.result ? <>: {linkify(r.result)}</> : ''}</> : r.status === 'needs_shiran' ? `שאלה אלייך: ${r.result || ''}` : r.status === 'working' ? 'בעבודה עכשיו' : 'בתור - יבוצע בריצה הקרובה'}
              </div>
              {r.status === 'needs_shiran' && (
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <input value={reply[r.id] || ''} onChange={(e) => setReply((x) => ({ ...x, [r.id]: e.target.value }))} placeholder="התשובה שלך…"
                    style={{ flex: 1, border: `1px solid ${ceo.border}`, borderRadius: 8, padding: '6px 10px', fontSize: 13, fontFamily: 'inherit', background: ceo.surface, color: ceo.textPrimary }} />
                  <button type="button" onClick={() => answer(r.id)} disabled={!(reply[r.id] || '').trim()}
                    style={{ background: ceo.accent, color: '#fff', border: 'none', borderRadius: 999, padding: '6px 14px', fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>לענות</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
