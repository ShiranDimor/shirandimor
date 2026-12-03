'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo } from '@/lib/ceoTheme';
import { STATION_COLOR } from '@/lib/course/stations';

type Station = { key: string; n: number; title: string; started: number; passed: number; stuck: number; avgAttempts: number | null };
type Person = { id: string; name: string; passed: number; next: string | null; nextN: number | null; stuckAttempts: number; lastAt: string | null };
type Data = { total: number; startedAny: number; finished: number; stations: Station[]; people: Person[] };

const ago = (iso: string | null) => {
  if (!iso) return '—';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  return d <= 0 ? 'היום' : d === 1 ? 'אתמול' : `לפני ${d} ימים`;
};

// "מסלול הסוחר שלי" - התקדמות המנויים (שירן 3.12): מי התחיל, איפה כל אחד, ואיפה נתקעים
export default function PathProgressPage() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [show, setShow] = useState<'all' | 'started' | 'not'>('all');

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/admin/path-progress', { headers: { Authorization: `Bearer ${session?.access_token}` } });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error || 'שגיאה בטעינה'); return; }
      setData(j);
    })();
  }, []);

  const card: React.CSSProperties = { background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: 16 };
  const max = Math.max(1, ...(data?.stations || []).map((s) => s.started));
  const people = (data?.people || []).filter((p) => show === 'all' || (show === 'started' ? p.lastAt : !p.lastAt));

  return (
    <CeoShell title="מסלול הסוחר שלי - התקדמות המנויים" subtitle="מי התחיל, איפה כל אחד נמצא, ובאיזו תחנה נתקעים בשאלות">
      {err && <p style={{ color: ceo.danger }}>{err}</p>}
      {!data && !err && <p style={{ color: ceo.textTertiary }}>טוענים…</p>}
      {data && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
            {[['מנויים פעילים', data.total], ['התחילו את המסלול', data.startedAny], ['סיימו את כל 10 התחנות', data.finished]].map(([l, v]) => (
              <div key={l as string} style={card}><div style={{ fontSize: 12, color: ceo.textSecondary, fontWeight: 600 }}>{l}</div><div style={{ fontSize: 28, fontWeight: 800, color: ceo.textPrimary }}>{v as number}</div></div>
            ))}
          </div>

          <div style={{ ...card, marginBottom: 16 }}>
            <h3 style={{ fontSize: 15, margin: '0 0 12px', color: ceo.textPrimary }}>כמה עברו כל תחנה</h3>
            {data.startedAny === 0 && <p style={{ fontSize: 13, color: ceo.textTertiary, margin: '0 0 8px' }}>אין עדיין נתונים להצגה - אף מנוי עוד לא התחיל את המסלול.</p>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data.stations.map((s) => (
                <div key={s.key} style={{ display: 'grid', gridTemplateColumns: '200px 1fr 190px', gap: 10, alignItems: 'center', fontSize: 13 }}>
                  <span style={{ color: ceo.textPrimary }}><b style={{ color: STATION_COLOR[s.key] }}>{s.n}.</b> {s.title}</span>
                  <div style={{ height: 10, background: ceo.surfaceRaised, borderRadius: 6, overflow: 'hidden', position: 'relative' }}>
                    <div style={{ position: 'absolute', insetBlock: 0, right: 0, width: `${(s.started / max) * 100}%`, background: `${STATION_COLOR[s.key]}55`, borderRadius: 6 }} />
                    <div style={{ position: 'absolute', insetBlock: 0, right: 0, width: `${(s.passed / max) * 100}%`, background: STATION_COLOR[s.key], borderRadius: 6 }} />
                  </div>
                  <span style={{ color: ceo.textSecondary }}>
                    {s.passed} עברו{s.started > s.passed ? ` · ${s.started - s.passed} באמצע` : ''}
                    {s.stuck > 0 && <b style={{ color: ceo.danger }}> · {s.stuck} נתקעו בשאלות</b>}
                    {s.avgAttempts && s.avgAttempts > 1.5 ? <span style={{ color: ceo.warning }}> · {s.avgAttempts} ניסיונות בממוצע</span> : null}
                  </span>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 11.5, color: ceo.textTertiary, marginTop: 10 }}>פס מלא = עברו את התחנה · פס בהיר = התחילו ועוד לא עברו</div>
          </div>

          <div style={card}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
              {([['all', `כולם (${data.people.length})`], ['started', `התחילו (${data.startedAny})`], ['not', `עוד לא התחילו (${data.total - data.startedAny})`]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setShow(k)} style={{ border: `1px solid ${show === k ? ceo.accent : ceo.border}`, background: show === k ? ceo.accentSoft : ceo.surface, color: ceo.textPrimary, borderRadius: 999, padding: '6px 14px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>
              ))}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560, fontSize: 13 }}>
                <thead><tr>{['מנוי/ה', 'עבר/ה', 'התחנה הבאה', 'פעילות אחרונה', ''].map((h) => <th key={h} style={{ textAlign: 'right', padding: '8px', color: ceo.textSecondary, fontSize: 12, borderBottom: `1px solid ${ceo.border}` }}>{h}</th>)}</tr></thead>
                <tbody>
                  {people.map((p) => (
                    <tr key={p.id}>
                      <td style={{ padding: 8, borderBottom: `1px solid ${ceo.borderSoft}` }}><b>{p.name}</b></td>
                      <td style={{ padding: 8, borderBottom: `1px solid ${ceo.borderSoft}` }}>{p.passed} / 10</td>
                      <td style={{ padding: 8, borderBottom: `1px solid ${ceo.borderSoft}`, color: ceo.textSecondary }}>
                        {p.next ? `${p.nextN}. ${p.next}` : 'סיים/ה הכל 🎯'}
                        {p.stuckAttempts > 1 && <div style={{ color: ceo.danger, fontSize: 12 }}>ניסה/תה את השאלות {p.stuckAttempts} פעמים</div>}
                      </td>
                      <td style={{ padding: 8, borderBottom: `1px solid ${ceo.borderSoft}`, color: ceo.textSecondary }}>{p.lastAt ? ago(p.lastAt) : 'עוד לא התחיל/ה'}</td>
                      <td style={{ padding: 8, borderBottom: `1px solid ${ceo.borderSoft}` }}><a href={`/admin/retention?q=${encodeURIComponent(p.name)}`} style={{ color: ceo.accent, fontSize: 12, textDecoration: 'none', fontWeight: 600 }}>לכרטיס</a></td>
                    </tr>
                  ))}
                  {!people.length && <tr><td colSpan={5} style={{ padding: 12, textAlign: 'center', color: ceo.textTertiary }}>אין עדיין נתונים להצגה</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </CeoShell>
  );
}
