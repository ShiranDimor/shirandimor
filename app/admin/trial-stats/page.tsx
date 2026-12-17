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
  { key: ['paid_stay'], title: 'שילמו ונשארים', tone: '#0F9D58', bg: 'rgba(15,157,88,0.10)' },
  { key: ['trial'], title: 'בחודש ה-₪1 עכשיו', tone: '#6D5BD0', bg: 'rgba(109,91,208,0.10)' },
  { key: ['trial_leaving', 'paid_leaving'], title: 'ביקשו לבטל', tone: '#D97706', bg: 'rgba(217,119,6,0.12)' },
  { key: ['paid_left'], title: 'שילמו פעם אחת ועזבו', tone: '#E0186A', bg: 'rgba(224,24,106,0.10)' },
  { key: ['left_before'], title: 'ביטלו לפני החיוב', tone: '#7A8091', bg: 'rgba(17,24,39,0.06)' },
  { key: ['pending'], title: 'עבר יום 30 - עוד לא ראינו חיוב', tone: '#2563EB', bg: 'rgba(37,99,235,0.10)' },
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

  return (
    <CeoShell title="האם ה-₪1 שווה?">
      <div style={{ maxWidth: 880, margin: '0 auto' }}>
        {err && <div style={{ ...card, color: ceo.danger }}>{err}</div>}
        {!data && !err && <div style={{ ...card, color: ceo.textTertiary }}>מחשבת…</div>}

        {t && data && (
          <>
            {/* השורה התחתונה */}
            <div style={{ borderRadius: 32, padding: '30px 28px', marginBottom: 16, color: '#fff', background: 'radial-gradient(120% 140% at 100% 0%, #FF3E8C 0%, #7B2FF7 55%, #1B1530 100%)', boxShadow: '0 20px 50px -20px rgba(123,47,247,0.55)' }}>
              <div style={{ fontSize: 14, opacity: 0.8 }}>השורה התחתונה · מאז {he(t.since)}</div>
              <div style={{ fontSize: 'clamp(22px, 4vw, 30px)', fontWeight: 800, lineHeight: 1.3, marginTop: 8 }}>{verdict}</div>
              <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', marginTop: 22 }}>
                {[
                  { n: `${stayRate}%`, l: `נשארים ומשלמים (${t.stay} מתוך ${t.decided} שהכריעו)` },
                  { n: `${paidRate}%`, l: 'שילמו לפחות חודש אחד מלא' },
                  { n: `~${t.perMonth}`, l: 'נרשמים ב-₪1 בחודש' },
                ].map((x) => (
                  <div key={x.l} style={{ minWidth: 150 }}>
                    <div style={{ fontSize: 40, fontWeight: 800, lineHeight: 1 }}>{x.n}</div>
                    <div style={{ fontSize: 13.5, opacity: 0.85, marginTop: 6, maxWidth: 190, lineHeight: 1.45 }}>{x.l}</div>
                  </div>
                ))}
              </div>
              {t.nextSecondCharge && (
                <div style={{ marginTop: 22, background: 'rgba(255,255,255,0.14)', backdropFilter: 'blur(8px)', borderRadius: 18, padding: '12px 16px', fontSize: 14.5, lineHeight: 1.55 }}>
                  מבחן האמת: החיוב <b>השני</b> הראשון הוא ב-{he(t.nextSecondCharge)}. רק אז נדע כמה נשארים גם לחודש השני.
                </div>
              )}
            </div>

            {/* המסע: מנרשם ועד נשאר - זרימה אחת */}
            <div style={card}>
              <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 18 }}>המסע של מי שנכנס ב-₪1</div>
              {[
                { n: t.signups, l: 'נרשמו ב-₪1', s: `${t.trial} מהם עדיין בחודש הראשון`, c: '#7B2FF7' },
                { n: t.decided, l: 'כבר הכריעו', s: 'הגיעו לחיוב או ביטלו קודם', c: '#A23BEA' },
                { n: t.paid, l: 'שילמו ₪400', s: `${paidRate}% ממי שהכריע`, c: '#E0186A' },
                { n: t.stay, l: 'נשארים', s: `${stayRate}% ממי שהכריע`, c: '#0F9D58' },
              ].map((s, k, arr) => (
                <div key={s.l} style={{ display: 'flex', gap: 16, alignItems: 'stretch' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 54, flexShrink: 0 }}>
                    <div style={{ width: 54, height: 54, borderRadius: 27, background: s.c, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 22, fontWeight: 800, boxShadow: `0 8px 20px -8px ${s.c}` }}>{s.n}</div>
                    {k < arr.length - 1 && <div style={{ flex: 1, width: 3, minHeight: 22, borderRadius: 2, background: `linear-gradient(${s.c}, ${arr[k + 1].c})`, opacity: 0.45 }} />}
                  </div>
                  <div style={{ paddingTop: 6, paddingBottom: k < arr.length - 1 ? 18 : 0, flex: 1 }}>
                    <div style={{ fontSize: 17, fontWeight: 700 }}>{s.l}</div>
                    <div style={{ fontSize: 13.5, color: ceo.textSecondary, marginTop: 3 }}>{s.s}</div>
                    <div style={{ height: 8, borderRadius: 4, background: ceo.neutralBg, marginTop: 10, overflow: 'hidden', maxWidth: 420 }}>
                      <div style={{ width: `${pct(s.n, t.signups)}%`, height: '100%', borderRadius: 4, background: s.c }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* כסף */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, marginBottom: 16 }}>
              <div style={{ ...card, marginBottom: 0 }}>
                <div style={{ fontSize: 13.5, color: ceo.textTertiary }}>כבר נכנס - החיוב הראשון של כל מי ששילם</div>
                <div style={{ fontSize: 34, fontWeight: 800, marginTop: 6 }}>{money(t.revenueIn)}</div>
                <div style={{ fontSize: 13, color: ceo.textSecondary, marginTop: 4 }}>{t.paid} שילמו ₪400 פעם אחת (כולל מי שעזב אחר כך)</div>
              </div>
              <div style={{ ...card, marginBottom: 0 }}>
                <div style={{ fontSize: 13.5, color: ceo.textTertiary }}>נכנס כל חודש מעכשיו</div>
                <div style={{ fontSize: 34, fontWeight: 800, marginTop: 6, color: ceo.success }}>{money(t.mrrFromStay)}</div>
                <div style={{ fontSize: 13, color: ceo.textSecondary, marginTop: 4 }}>{t.stay} שנשארים × ₪400, כל עוד הם נשארים</div>
              </div>
              <div style={{ ...card, marginBottom: 0 }}>
                <div style={{ fontSize: 13.5, color: ceo.textTertiary }}>אם הנוכחיים יתנהגו אותו דבר</div>
                <div style={{ fontSize: 34, fontWeight: 800, marginTop: 6 }}>+{money(Math.round((t.trial - t.trialLeaving) * (t.decided ? t.stay / t.decided : 0)) * 400)}</div>
                <div style={{ fontSize: 13, color: ceo.textSecondary, marginTop: 4 }}>בחודש, מתוך {t.trial} שבחודש ה-₪1 עכשיו</div>
              </div>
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
