'use client';

// עמוד הבית של מנוי/ה (שירן 6.12: "תעבור על הכל ותראה מה אתה חושב"). עד עכשיו מנוי/ה שמשלם/ת ₪400
// ראה/תה בעמוד הבית את כל דף המכירה - "חודש ראשון ב-₪1", מחירים, השוואת מסלולים. במקום זה: מה שחשוב
// היום - הלייב הבא (הרשמה בלחיצה), מה קורה בעסקאות הפתוחות, העדכון האחרון, וקיצורים לכל הכלים.
// הכל מהנתונים האמיתיים (/api/lives, /api/portfolio/trades, /api/announcements) - מצב ריק מוצג כריק.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import AlertsSignup from '@/components/AlertsSignup';
import TradeDisclaimer from '@/components/TradeDisclaimer';
import ScannersCard from '@/components/ScannersCard';

type Live = { id: string; title: string; scheduledAt: string; registered: boolean; joinInfo: string | null };
type Trade = { id: string; symbol: string; direction: string; entry_price: number; current_price: number | null; opened_at: string };
type Ann = { id: string; title: string; created_at: string };

const card: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: 14, padding: '16px 16px', marginBottom: 14 };
const label: React.CSSProperties = { fontSize: 12.5, color: 'var(--text-tertiary)', marginBottom: 6 };

function liveWhen(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString('he-IL', { weekday: 'long', timeZone: 'Asia/Jerusalem' });
  const date = d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });
  const time = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
  return `${day}, ${date} ב-${time}`;
}

function cleanTitle(t: string) {
  return t.replace(/\s*-?\s*\(\d{1,2}\.\d{1,2}\.\d{4}\)\s*$/, '');
}

function pnlPct(t: Trade) {
  const cur = t.current_price ?? t.entry_price;
  const dir = t.direction === 'short' ? -1 : 1;
  return ((cur - t.entry_price) / t.entry_price) * 100 * dir;
}

export function MemberGreeting({ firstName }: { firstName: string }) {
  return (
    <div style={{ marginTop: 6 }}>
      <h1 style={{ fontSize: 24, fontWeight: 800, margin: '6px 0 4px' }}>{firstName ? `היי ${firstName} 👋` : 'היי 👋'}</h1>
      <p style={{ fontSize: 14.5, color: 'var(--text-secondary)', margin: '0 0 6px' }}>מה קורה אצלנו עכשיו:</p>
    </div>
  );
}

// הברכה עלתה לראש העמוד (שירן 10.12) - ר' app/page.tsx, MemberGreeting
export default function MemberHome() {
  const [token, setToken] = useState<string | null>(null);
  const [live, setLive] = useState<Live | null | undefined>(undefined);
  const [trades, setTrades] = useState<Trade[] | null>(null);
  const [ann, setAnn] = useState<Ann | null | undefined>(undefined);
  const [regBusy, setRegBusy] = useState(false);
  const [regErr, setRegErr] = useState('');

  async function loadLive(tok: string | null) {
    try {
      const res = await fetch('/api/lives', { cache: 'no-store', headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
      const j = await res.json();
      const upcoming = (j.lives || []).filter((l: Live) => new Date(l.scheduledAt).getTime() > Date.now() - 3 * 3600e3);
      setLive(upcoming[0] || null);
    } catch { setLive(null); }
  }

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const tok = session?.access_token || null;
      setToken(tok);
      loadLive(tok);
      try {
        const res = await fetch(`/api/portfolio/trades?closedLimit=1&_t=${Date.now()}`, { cache: 'no-store', headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
        const j = await res.json();
        setTrades(j.open || []);
      } catch { setTrades([]); }
      try {
        const res = await fetch('/api/announcements', { cache: 'no-store', headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
        const j = await res.json();
        setAnn((j.announcements || [])[0] || null);
      } catch { setAnn(null); }
    })();
  }, []);

  async function register() {
    if (!live) return;
    setRegBusy(true);
    setRegErr('');
    const res = await fetch('/api/lives/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ liveId: live.id }),
    }).catch(() => null);
    setRegBusy(false);
    if (res?.ok) loadLive(token);
    else setRegErr('משהו השתבש - כדאי לנסות שוב בעוד רגע');
  }

  const liveSoon = live && Date.now() > new Date(live.scheduledAt).getTime() - 3600e3;

  return (
    <div style={{ marginTop: 6 }}>

      {/* הלייב הבא */}
      <div style={{ ...card, borderRight: '3px solid var(--orange)' }}>
        <div style={label}>🎥 הלייב הבא</div>
        {live === undefined ? (
          <div style={{ fontSize: 14, color: 'var(--text-tertiary)' }}>רגע…</div>
        ) : live === null ? (
          <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>עוד לא פורסם לייב חדש. כל הלייבים הקודמים מוקלטים <Link href="/lessons" style={{ color: 'var(--lavender)' }}>בספרייה</Link>.</div>
        ) : (
          <>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 2 }}>{cleanTitle(live.title)}</div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 12 }}>{liveWhen(live.scheduledAt)}</div>
            {live.registered ? (
              liveSoon && live.joinInfo ? (
                <Link href="/lives" className="btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>להצטרף ללייב ←</Link>
              ) : (
                <div style={{ fontSize: 14, color: 'var(--profit)', fontWeight: 700 }}>✓ ההרשמה שמורה - קישור הכניסה מחכה בעמוד הלייבים, ותזכורת תגיע לפני</div>
              )
            ) : (
              <button type="button" className="btn-primary" onClick={register} disabled={regBusy}>{regBusy ? 'נרשמים…' : 'להירשם בלחיצה'}</button>
            )}
            {regErr && <div style={{ color: 'var(--loss)', fontSize: 13, marginTop: 6 }}>{regErr}</div>}
            <Link href="/lives" style={{ display: 'block', fontSize: 13, color: 'var(--text-tertiary)', marginTop: 10 }}>כל הלייבים הקרובים ←</Link>
          </>
        )}
      </div>

      {/* העסקאות הפתוחות */}
      <div style={{ ...card, borderRight: '3px solid var(--profit)' }}>
        <div style={label}>📈 העסקאות הפתוחות בתיק{trades ? ` (${trades.length})` : ''}</div>
        {trades === null ? (
          <div style={{ fontSize: 14, color: 'var(--text-tertiary)' }}>רגע…</div>
        ) : trades.length === 0 ? (
          <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>אין כרגע עסקאות פתוחות. כשתיפתח עסקה חדשה - תגיע התראה.</div>
        ) : (
          <>
            {trades.slice(0, 6).map((t) => {
              const p = pnlPct(t);
              return (
                <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 0', borderBottom: '1px solid var(--border-hairline)' }}>
                  <div>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 15 }}>{t.symbol}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-tertiary)', marginRight: 8 }}>{t.direction === 'short' ? 'שורט' : 'לונג'} · נפתחה {new Date(t.opened_at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' })}</span>
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 14, fontWeight: 700, color: p >= 0 ? 'var(--profit)' : 'var(--loss)', direction: 'ltr' }}>{p >= 0 ? '+' : ''}{p.toFixed(2)}%</span>
                </div>
              );
            })}
            {trades.length > 6 && <div style={{ fontSize: 13, color: 'var(--text-tertiary)', marginTop: 6 }}>ועוד {trades.length - 6} בתיק</div>}
            <Link href="/portfolio" style={{ display: 'block', fontSize: 14, color: 'var(--lavender)', marginTop: 10, fontWeight: 600 }}>לכל העסקאות - כניסה, סטופ, יעד והסבר לכל אחת ←</Link>
            <div style={{ marginTop: 8 }}><TradeDisclaimer /></div>
          </>
        )}
      </div>

      {/* הסורקים של שירן ב-FINVIZ - רק למנויים, ורק כשיש סורק פעיל (הרכיב בודק בעצמו) */}
      <ScannersCard />

      {/* העדכון האחרון */}
      {ann && (
        <Link href="/announcements" style={{ ...card, display: 'block', textDecoration: 'none', color: 'inherit', borderRight: '3px solid var(--lavender)' }}>
          <div style={label}>📣 העדכון האחרון בלוח המודעות</div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{ann.title}</div>
          <div style={{ fontSize: 13, color: 'var(--text-tertiary)', marginTop: 6 }}>לכל העדכונים ←</div>
        </Link>
      )}

      {/* התראות - רק אם עוד לא פעילות במכשיר הזה (הרכיב מציג שורה קטנה כשכבר פעילות) */}
      <AlertsSignup compact />

      {/* כל הכלים */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, margin: '4px 0 24px' }}>
        {[
          { href: '/lessons', icon: '🎬', t: 'ספריית השיעורים' },
          { href: '/path', icon: '🗺️', t: 'מסלול הסוחר' },
          { href: '/journal', icon: '📓', t: 'היומן שלי' },
          { href: '/trading-plan', icon: '🧭', t: 'תוכנית המסחר שלי' },
          { href: '/account', icon: '🧮', t: 'מחשבון גודל פוזיציה' },
          { href: '/account', icon: '🎁', t: 'חבר מביא חבר' },
        ].map((x) => (
          <Link key={x.t} href={x.href} style={{ ...card, marginBottom: 0, textDecoration: 'none', color: 'var(--text-primary)', fontSize: 14, fontWeight: 600, display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 18 }}>{x.icon}</span>{x.t}
          </Link>
        ))}
      </div>
    </div>
  );
}
