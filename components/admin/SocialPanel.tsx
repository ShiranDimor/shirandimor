'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

// לוח "מנהל הסושיאל" בתוך "הצוות שלי" (שירן 3.12): בקשה חדשה (טקסט + קובץ), מה מתוכנן ל-7 ימים,
// מה עלה לאחרונה, והבקשות שלך עם מה שנעשה בכל אחת
type Post = { id: string; type: string; platform: string; status: string; at: string | null; text: string; error: string | null };
type Req = { id: number; text: string; file_url: string | null; file_name: string | null; status: string; result: string | null; created_at: string };
type Data = { upcoming: Post[]; recent: Post[]; requests: Req[]; report: { headline: string | null; at: string | null } | null };

const TYPE: Record<string, string> = { reel: 'רילס', story: 'סטורי', feed_post: 'פוסט' };
const PLAT: Record<string, string> = { both: 'פייסבוק + אינסטגרם', facebook: 'פייסבוק', instagram: 'אינסטגרם' };
const fmt = (iso: string | null) => iso ? new Date(iso).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }) : '—';
async function token() { const { data: { session } } = await supabase.auth.getSession(); return session?.access_token || ''; }

export default function SocialPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    const res = await fetch('/api/admin/social', { headers: { Authorization: `Bearer ${await token()}` } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error || 'שגיאה בטעינה'); return; }
    setD(j);
  }
  useEffect(() => { load(); }, []);

  async function send() {
    setMsg('');
    let fileUrl: string | null = null;
    if (file) {
      setBusy('מעלים את הקובץ…');
      const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80);
      const path = `${new Date().toISOString().slice(0, 10)}/${Date.now()}_${safe}`;
      const { error } = await supabase.storage.from('social-uploads').upload(path, file, { contentType: file.type || undefined, upsert: false });
      if (error) { setBusy(''); setMsg(`הקובץ לא עלה (${error.message}). אם הוא גדול מאוד - אפשר להעלות לדרייב ולהדביק כאן את הלינק.`); return; }
      fileUrl = supabase.storage.from('social-uploads').getPublicUrl(path).data.publicUrl;
    }
    setBusy('שולחים…');
    const res = await fetch('/api/admin/social', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ text, fileUrl, fileName: file?.name || null }) });
    const j = await res.json().catch(() => ({}));
    setBusy('');
    if (!res.ok) { setMsg(`לא נשמר: ${j.error || 'שגיאה'}`); return; }
    setText(''); setFile(null);
    setMsg('קיבלתי. מנהל הסושיאל יבצע בריצה הקרובה (עד 3 שעות), ותראי כאן מה נעשה.');
    load();
  }

  const box: React.CSSProperties = { background: ceo.surfaceRaised, borderRadius: 12, padding: 14 };
  const row: React.CSSProperties = { display: 'flex', gap: 8, fontSize: 12.5, padding: '6px 0', borderBottom: `1px solid ${ceo.borderSoft}`, alignItems: 'baseline' };

  return (
    <div style={{ marginTop: 16, display: 'grid', gap: 14 }}>
      <div style={{ ...box, background: ceo.accentSoft, border: `1px solid ${ceo.accent}` }}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>בקשה חדשה לסושיאל</div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3}
          placeholder='למשל: "להעלות את הסרטון הזה כרילס מחר ב-18:30, עם כיתוב על המסלול החדש" או "להזיז את הסטורי של שישי לראשון"'
          style={{ width: '100%', border: `1px solid ${ceo.border}`, borderRadius: 10, padding: 10, fontSize: 13.5, fontFamily: 'inherit', resize: 'vertical', color: ceo.textPrimary, background: ceo.surface }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
          <label style={{ fontSize: 12.5, color: ceo.textSecondary, cursor: 'pointer', border: `1px dashed ${ceo.border}`, borderRadius: 8, padding: '6px 10px', background: ceo.surface }}>
            {file ? `📎 ${file.name}` : '📎 לצרף סרטון או תמונה'}
            <input type="file" accept="video/*,image/*" style={{ display: 'none' }} onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
          {file && <button type="button" onClick={() => setFile(null)} style={{ background: 'none', border: 'none', color: ceo.textTertiary, cursor: 'pointer', fontSize: 12, fontFamily: 'inherit' }}>להסיר קובץ</button>}
          <button type="button" disabled={!!busy || !text.trim()} onClick={send}
            style={{ marginInlineStart: 'auto', background: ceo.accent, color: '#fff', border: 'none', borderRadius: 999, padding: '8px 18px', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', opacity: busy || !text.trim() ? 0.6 : 1 }}>
            {busy || 'שליחה למנהל הסושיאל'}
          </button>
        </div>
        {msg && <div style={{ fontSize: 12.5, color: msg.startsWith('לא') || msg.startsWith('הקובץ') ? ceo.danger : ceo.success, marginTop: 8 }}>{msg}</div>}
      </div>

      {err && <div style={{ color: ceo.danger, fontSize: 13 }}>{err}</div>}
      {d && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <div style={box}>
            <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>מתוכנן ל-7 הימים הקרובים ({d.upcoming.length})</div>
            {!d.upcoming.length && <div style={{ fontSize: 12.5, color: ceo.textTertiary }}>אין עדיין נתונים להצגה</div>}
            {d.upcoming.map((p) => (
              <div key={p.id} style={row}>
                <span style={{ color: ceo.textTertiary, whiteSpace: 'nowrap' }}>{fmt(p.at)}</span>
                <b style={{ whiteSpace: 'nowrap' }}>{TYPE[p.type] || p.type}</b>
                <span style={{ color: ceo.textSecondary, flex: 1 }}>{p.text || '—'}</span>
              </div>
            ))}
          </div>
          <div style={box}>
            <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>עלה ב-3 הימים האחרונים</div>
            {d.report?.headline && <div style={{ fontSize: 12.5, color: ceo.textSecondary, marginBottom: 6 }}>דוח אחרון: {d.report.headline}</div>}
            {!d.recent.length && <div style={{ fontSize: 12.5, color: ceo.textTertiary }}>אין עדיין נתונים להצגה</div>}
            {d.recent.map((p) => (
              <div key={p.id} style={row}>
                <span style={{ color: ceo.textTertiary, whiteSpace: 'nowrap' }}>{fmt(p.at)}</span>
                <b style={{ whiteSpace: 'nowrap' }}>{TYPE[p.type] || p.type}</b>
                <span style={{ color: p.error ? ceo.danger : ceo.textSecondary, flex: 1 }}>{p.error ? `שגיאה בפרסום: ${p.error.slice(0, 80)}` : `${p.text || '—'} · ${PLAT[p.platform] || p.platform}`}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {d && d.requests.length > 0 && (
        <div style={box}>
          <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>הבקשות שלך</div>
          {d.requests.map((r) => (
            <div key={r.id} style={{ fontSize: 13, padding: '8px 0', borderBottom: `1px solid ${ceo.borderSoft}` }}>
              <div>{r.text}{r.file_url && <> · <a href={r.file_url} target="_blank" rel="noopener noreferrer" style={{ color: ceo.accent }}>{r.file_name || 'קובץ'}</a></>} <span style={{ color: ceo.textTertiary, fontSize: 12 }}>· {fmt(r.created_at)}</span></div>
              <div style={{ fontSize: 12.5, marginTop: 2, color: r.status === 'done' ? ceo.success : r.status === 'needs_shiran' ? ceo.warning : ceo.textSecondary }}>
                {r.status === 'done' ? `בוצע${r.result ? `: ${r.result}` : ''}` : r.status === 'needs_shiran' ? `מחכה לך: ${r.result || ''}` : r.status === 'working' ? 'בעבודה עכשיו' : 'בתור - יבוצע בריצה הקרובה'}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
