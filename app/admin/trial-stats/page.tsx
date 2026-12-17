'use client';

// "האם ה-₪1 שווה?" (שירן 17.12) - תמונת מנכ"לית אחת: מה קורה למי שנכנס ב-₪1, מהרגע שנרשם ועד שנשאר/עזב.
// הנתונים מחושבים בכל כניסה (api/admin/trial-stats). בלי עמודות - מסע אחד זורם, מספרים גדולים, ושמות.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type Outcome = 'paid_stay' | 'paid_leaving' | 'paid_left' | 'left_before' | 'trial' | 'trial_leaving' | 'pending';
type P = { name: string; start: string; outcome: Outcome; note: string };
type T = {
  signups: number; decided: number; paid: number; stay: number; paidLeaving: number; paidLeft: number; leftBefore: number;
  trial: number; trialLeaving: number; pending: number; perMonth: number; revenueIn: number; mrrFromStay: number; nextSecondCharge: string | null; since: string;
};

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const he = (d: string) => new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });
const money = (n: number) => `₪${n.toLocaleString('he-IL')}`;

const GROUPS: { key: Outcome[]; title: string; tone: string; bg: string }[] = [
  { key: ['paid_stay'], title: 'נשארו ומשלמים', tone: '#0F9D58', bg: 'rgba(15,157,88,0.10)' },
  { key: ['trial', 'trial_leaving', 'pending'], title: 'עדיין בחודש ה-₪1', tone: '#7B2FF7', bg: 'rgba(123,47,247,0.10)' },
  { key: ['paid_left', 'paid_leaving', 'left_before'], title: 'עזבו או מבטלים', tone: '#E0186A', bg: 'rgba(224,24,106,0.10)' },
];

export default function TrialStatsPage() {
  const [data, setData] = useState<{ people: P[]; totals: T } | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const r = await fetch('/api/admin/trial-stats', { headers: { Authorization: `Bearer ${session?.access_token || ''}` }, cache: 'no-store' }).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      if (!r?.ok) { setErr(j?.error || 'לא הצלחנו לטעון'); return; }
      setData(j);
    })();
  }, []);

  const t = data?.totals;
  const paidRate = t ? pct(t.paid, t.decided) : 0;
  const stayRate = t ? pct(t.stay, t.decided) : 0;
  // השורה התחתונה - מחושבת מהנתונים, לא קבועה
  const verdict = !t ? '' : t.decided < 5
    ? 'עוד מוקדם לקבוע - צריך לפחות 5 שכבר הכריעו'
    : stayRate >= 35 ? 'ה-₪1 עובד: כמעט חצי ממי שהכריע נשאר ומשלם'
    : stayRate >= 20 ? 'ה-₪1 עובד חלקית - שווה לחזק את החודש הראשון'
    : 'רוב הנכנסים ב-₪1 לא נשארים - כדאי לשקול מחדש';

  const card: React.CSSProperties = { background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 28, padding: 24, marginBottom: 16 };
  const parts = t ? [
    { n: t.stay, l: 'נשארו ומשלמים', c: '#0F9D58' },
    { n: t.trial + t.pending, l: 'עדיין בחודש ה-₪1', c: '#7B2FF7' },
    { n: t.paidLeaving + t.paidLeft + t.leftBefore, l: 'עזבו או מבטלים', c: '#E0186A' },
  ] : [];

  return (
    <CeoShell title="האם ה-₪1 שווה?">
      <div style={{ maxWidth: 880, margin: '0 auto' }}>
        {err && <div style={{ ...card, color: ceo.danger }}>{err}</div>}
        {!data && !err && <div style={{ ...card, color: ceo.textTertiary }}>מחשבת…</div>}

        {t && data && (
          <>
            {/* שירן 17.12: "כמה נרשמו, כמה נשארו, כמה עזבו" - רק זה */}
            <div style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
                <div><span style={{ fontSize: 48, fontWeight: 800, lineHeight: 1 }}>{t.signups}</span> <span style={{ fontSize: 17, fontWeight: 700 }}>נרשמו ב-₪1</span></div>
                <span style={{ fontSize: 13.5, color: ceo.textTertiary }}>מאז {he(t.since)}</span>
              </div>
              <div style={{ display: 'flex', height: 18, borderRadius: 9, overflow: 'hidden', marginTop: 20, gap: 4 }}>
                {parts.filter((p) => p.n > 0).map((p) => <div key={p.l} style={{ flex: p.n, background: p.c }} />)}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginTop: 20 }}>
                {parts.map((p) => (
                  <div key={p.l}>
                    <div style={{ fontSize: 'clamp(36px, 7vw, 52px)', fontWeight: 800, color: p.c, lineHeight: 1 }}>{p.n}</div>
                    <div style={{ fontSize: 14, color: ceo.textSecondary, marginTop: 8 }}>{p.l}</div>
                  </div>
                ))}
              </div>
              {t.decided > 0 && (
                <div style={{ marginTop: 22, borderRadius: 18, background: ceo.surfaceRaised, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{ fontSize: 30, fontWeight: 800, color: '#0F9D58' }}>{stayRate}%</div>
                  <div style={{ fontSize: 14, color: ceo.textSecondary, lineHeight: 1.5 }}>ממי שסיים את חודש ה-₪1 נשאר ומשלם ({t.stay} מתוך {t.decided})</div>
                </div>
              )}
            </div>

            {/* מי איפה */}
            <div style={card}>
              <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 14 }}>מי איפה</div>
              {GROUPS.map((g) => {
                const ps = data.people.filter((p) => g.key.includes(p.outcome));
                if (!ps.length) return null;
                return (
                  <div key={g.title} style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: g.tone, marginBottom: 8 }}>{g.title} · {ps.length}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {ps.map((p) => (
                        <span key={p.name + p.start} style={{ background: g.bg, borderRadius: 999, padding: '7px 14px', fontSize: 14, fontWeight: 600 }}>
                          {p.name} <span style={{ fontWeight: 400, color: ceo.textTertiary, fontSize: 12.5 }}>· {p.note}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
              <div style={{ fontSize: 12.5, color: ceo.textTertiary, marginTop: 6, lineHeight: 1.6 }}>
                מקורות: מאנדיי (מי נרשם בהטבת ₪1 ומה שילם), האתר (ביטולים), קבלות Grow מהמייל (חיובים) ורשימת הביטולים ביומן. נטע (ליווי אישי) לא נספרת.
              </div>
            </div>

            <Link href="/admin/trials" style={{ display: 'block', textAlign: 'center', ...card, textDecoration: 'none', color: ceo.textPrimary, fontWeight: 700 }}>
              למנויי ה-₪1 שבסיכון - אחד אחד
            </Link>
          </>
        )}
      </div>
    </CeoShell>
  );
}
