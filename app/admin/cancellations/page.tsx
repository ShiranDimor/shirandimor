'use client';

// ביטולים (שירן 17.12: במקום אירוע "ביטולים" ביומן). מוסיפים כאן מי שביקש לבטל → יום לפני החיוב קופצת משימת שיחת
// שימור → "נשמר" או "ביטל סופית". ביטל סופית: הגישה נשארת עד התאריך, ואז מאנדיי והאתר מתעדכנים לבד (lib/cancellations.ts).
import { useEffect, useMemo, useState } from 'react';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type C = { id: string; userId: string | null; name: string; phone: string; date: string; reason: string; status: 'pending' | 'kept' | 'cancelled' | 'done'; createdAt: string; closedAt?: string };
type Mem = { id: string; name: string; phone: string; price: number; next: string };

const todayIL = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const days = (d: string) => Math.round((new Date(d).getTime() - new Date(todayIL()).getTime()) / 864e5);
const he = (d: string) => d.split('-').reverse().slice(0, 2).map(Number).join('.');

export default function CancellationsPage() {
  const [items, setItems] = useState<C[] | null>(null);
  const [members, setMembers] = useState<Mem[]>([]);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Mem | null>(null);
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function tok() { const { data: { session } } = await supabase.auth.getSession(); return session?.access_token || ''; }
  async function load() {
    const r = await fetch('/api/admin/cancellations', { headers: { Authorization: `Bearer ${await tok()}` }, cache: 'no-store' }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    if (!j) { setErr('לא הצלחנו לטעון'); setItems([]); return; }
    setItems(j.items); setMembers(j.members);
  }
  useEffect(() => { load(); }, []);
  async function post(body: object) {
    setBusy(true);
    const r = await fetch('/api/admin/cancellations', { method: 'POST', headers: { Authorization: `Bearer ${await tok()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { const j = await r?.json().catch(() => null); setErr(j?.error || 'לא נשמר - כדאי לנסות שוב'); return false; }
    setErr(''); await load(); return true;
  }

  const matches = useMemo(() => (q.trim().length < 2 || pick ? [] : members.filter((m) => m.name.includes(q.trim()) || m.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '~')).slice(0, 6)), [q, members, pick]);
  const pending = (items || []).filter((c) => c.status === 'pending').sort((a, b) => a.date.localeCompare(b.date));
  const leaving = (items || []).filter((c) => c.status === 'cancelled').sort((a, b) => a.date.localeCompare(b.date));
  const closed = (items || []).filter((c) => c.status === 'kept' || c.status === 'done').sort((a, b) => (b.closedAt || '').localeCompare(a.closedAt || ''));
  const kept = (items || []).filter((c) => c.status === 'kept').length;
  const lost = (items || []).filter((c) => c.status === 'cancelled' || c.status === 'done').length;
  const priceOf = (c: C) => members.find((m) => m.id === c.userId)?.price ?? 400;
  const atRisk = pending.reduce((s, c) => s + priceOf(c), 0);
  const saveRate = kept + lost ? Math.round((kept / (kept + lost)) * 100) : null;

  const card: React.CSSProperties = { background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 26, padding: 20, marginBottom: 14 };
  const input: React.CSSProperties = { border: `1px solid ${ceo.border}`, borderRadius: 14, padding: '11px 14px', fontSize: 15, fontFamily: 'inherit', background: ceo.surfaceRaised, width: '100%', boxSizing: 'border-box' };
  const pill = (bg: string, color: string, border = 'transparent'): React.CSSProperties => ({ background: bg, color, border: `1px solid ${border}`, borderRadius: 999, padding: '8px 15px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' });

  const Row = ({ c }: { c: C }) => {
    const d = days(c.date);
    const urgent = c.status === 'pending' && d <= 1;
    // 18.12: הודעת שימור מוכנה - שירן לוחצת ושולחת בעצמה מהווטסאפ שלה (רק לינק wa.me, שום חיבור)
    const ph = (c.phone || members.find((m) => m.id === c.userId)?.phone || '').replace(/\D/g, '');
    const intl = ph.startsWith('0') ? `972${ph.slice(1)}` : ph;
    const first = c.name.trim().split(/\s+/)[0] || '';
    const waText = `היי ${first}, מה שלומך?\nראיתי שביקשת לעצור את המנוי, וזה לגמרי בסדר. רציתי רק לשאול מה לא התאים לך - זה באמת עוזר לי.\nואם זה עניין של זמן או תקציב: אפשר להישאר עוד חודש ב-₪200 במקום ₪400, בלי התחייבות, ולהחליט אחר כך. מה אומר לך?`;
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 0', borderTop: `1px solid ${ceo.borderSoft}`, flexWrap: 'wrap' }}>
        <div style={{ width: 56, height: 56, borderRadius: 28, flexShrink: 0, display: 'grid', placeItems: 'center', textAlign: 'center', color: '#fff', background: c.status === 'cancelled' ? '#7A8091' : urgent ? 'linear-gradient(135deg,#FF3E8C,#FF7A45)' : 'linear-gradient(135deg,#7B2FF7,#A23BEA)' }}>
          <div><div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1 }}>{d <= 0 ? 'היום' : d}</div>{d > 0 && <div style={{ fontSize: 10.5, opacity: 0.85 }}>ימים</div>}</div>
        </div>
        <div style={{ flex: 1, minWidth: 160 }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{c.name}</div>
          <div style={{ fontSize: 13, color: ceo.textSecondary, marginTop: 3 }}>
            {c.status === 'cancelled' ? `גישה עד ${he(c.date)} · אז הכול מתעדכן לבד` : `חיוב ${he(c.date)} · שיחת שימור ${he(new Date(new Date(c.date).getTime() - 864e5).toISOString().slice(0, 10))}`}
            {c.reason ? ` · ${c.reason}` : ''}
          </div>
        </div>
        {c.status === 'pending' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {intl.length >= 11 && <a href={`https://wa.me/${intl}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer" style={{ ...pill('#25D366', '#0B2E17'), textDecoration: 'none' }}>💬 הודעת שימור (₪200)</a>}
            <button disabled={busy} onClick={() => post({ id: c.id, action: 'kept' })} style={pill('#0F9D58', '#fff')}>💚 נשמר</button>
            <button disabled={busy} onClick={() => post({ id: c.id, action: 'cancel' })} style={pill(ceo.surface, ceo.danger, ceo.border)}>ביטל סופית</button>
            <button disabled={busy} onClick={() => post({ id: c.id, action: 'remove' })} title="נרשם בטעות" style={pill('transparent', ceo.textTertiary)}>✕</button>
          </div>
        )}
        {c.status === 'cancelled' && <button disabled={busy} onClick={() => post({ id: c.id, action: 'reopen' })} style={pill('transparent', ceo.textSecondary, ceo.border)}>חזר בו</button>}
      </div>
    );
  };

  return (
    <CeoShell title="ביטולים">
      <div style={{ maxWidth: 820, margin: '0 auto' }}>
        {/* המספרים */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 14 }}>
          {[
            { n: String(pending.length), l: 'ביקשו לבטל', c: '#E0186A' },
            { n: `₪${atRisk.toLocaleString('he-IL')}`, l: 'בסיכון בחודש', c: '#D97706' },
            { n: saveRate === null ? '—' : `${saveRate}%`, l: `נשמרו (${kept} מתוך ${kept + lost})`, c: '#0F9D58' },
            { n: String(leaving.length), l: 'עוזבים בסוף התקופה', c: '#7A8091' },
          ].map((x) => (
            <div key={x.l} style={{ ...card, marginBottom: 0 }}>
              <div style={{ fontSize: 34, fontWeight: 800, color: x.c, lineHeight: 1 }}>{x.n}</div>
              <div style={{ fontSize: 13, color: ceo.textSecondary, marginTop: 8 }}>{x.l}</div>
            </div>
          ))}
        </div>

        {/* להוסיף */}
        <div style={card}>
          <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 12 }}>מישהו ביקש לבטל</div>
          <div style={{ position: 'relative' }}>
            <input style={input} placeholder="שם או טלפון של המנוי" value={pick ? pick.name : q} onChange={(e) => { setPick(null); setQ(e.target.value); }} />
            {matches.length > 0 && (
              <div style={{ position: 'absolute', zIndex: 5, top: '100%', insetInline: 0, background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 16, marginTop: 6, boxShadow: '0 12px 30px -12px rgba(0,0,0,0.2)', overflow: 'hidden' }}>
                {matches.map((m) => (
                  <button key={m.id} onClick={() => { setPick(m); setDate(m.next); }} style={{ all: 'unset', display: 'flex', justifyContent: 'space-between', width: '100%', boxSizing: 'border-box', padding: '11px 14px', cursor: 'pointer', fontSize: 14.5 }}>
                    <b>{m.name}</b><span style={{ color: ceo.textTertiary, fontSize: 13 }}>₪{m.price} · חיוב {he(m.next)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginTop: 10 }}>
            <label style={{ fontSize: 12.5, color: ceo.textTertiary }}>החיוב הבא (ממלא לבד)<input type="date" style={{ ...input, marginTop: 4 }} value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label style={{ fontSize: 12.5, color: ceo.textTertiary }}>סיבה (לא חובה)<input style={{ ...input, marginTop: 4 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="למשל: אין זמן" /></label>
          </div>
          <button disabled={busy || !(pick || q.trim()) || !date} onClick={async () => {
            if (await post({ action: 'add', name: pick?.name || q.trim(), userId: pick?.id || null, phone: pick?.phone || '', date, reason })) { setQ(''); setPick(null); setDate(''); setReason(''); }
          }} style={{ ...pill('linear-gradient(135deg,#FF3E8C,#7B2FF7)', '#fff'), marginTop: 14, padding: '12px 22px', fontSize: 15, opacity: busy || !(pick || q.trim()) || !date ? 0.5 : 1 }}>להוסיף לרשימה</button>
          {err && <div style={{ color: ceo.danger, fontSize: 13.5, marginTop: 8 }}>{err}</div>}
        </div>

        {items === null && <div style={{ ...card, color: ceo.textTertiary }}>טוען…</div>}
        {pending.length > 0 && <div style={card}><div style={{ fontSize: 15, fontWeight: 800 }}>ביקשו לבטל · {pending.length}</div>{pending.map((c) => <Row key={c.id} c={c} />)}</div>}
        {leaving.length > 0 && <div style={card}><div style={{ fontSize: 15, fontWeight: 800 }}>ביטלו סופית - עד סוף התקופה · {leaving.length}</div>{leaving.map((c) => <Row key={c.id} c={c} />)}</div>}
        {closed.length > 0 && (
          <div style={card}>
            <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 10 }}>היסטוריה</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {closed.map((c) => <span key={c.id} style={{ borderRadius: 999, padding: '6px 13px', fontSize: 13.5, fontWeight: 600, background: c.status === 'kept' ? 'rgba(15,157,88,0.10)' : ceo.neutralBg }}>{c.status === 'kept' ? '💚' : '👋'} {c.name}</span>)}
            </div>
          </div>
        )}
      </div>
    </CeoShell>
  );
}
