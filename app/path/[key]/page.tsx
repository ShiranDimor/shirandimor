'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import SiteHeader from '@/components/SiteHeader';
import PathFreeGate from '@/components/course/PathFreeGate';
import { trackFunnelEvent } from '@/lib/trackEvent';
import LessonPlayer from '@/components/course/LessonPlayer';
import Quiz from '@/components/course/Quiz';
import { STATIONS, stationIndex, STATION_COLOR } from '@/lib/course/stations';
import { loadAccess, saveProgress, type Access } from '@/lib/course/progress';
import { logMemberActivity } from '@/lib/memberActivity';
import PathCertificate from '@/components/course/PathCertificate';

export default function StationPage() {
  const params = useParams();
  const key = typeof params.key === 'string' ? params.key : '';
  const idx = stationIndex(key);
  const st = STATIONS[idx];
  const [acc, setAcc] = useState<Access | null>(null);
  const [stage, setStage] = useState<'intro' | 'lesson' | 'quiz' | 'passed'>('intro');

  const reload = () => loadAccess().then(setAcc);
  useEffect(() => { reload(); }, []);

  if (!st) return <div className="wrap"><SiteHeader /><p style={{ marginTop: 30 }}>התחנה לא נמצאה. <Link href="/path">חזרה ל"מסלול הסוחר שלי"</Link></p></div>;
  if (!acc) return <div className="wrap"><SiteHeader /><p style={{ marginTop: 30, color: 'var(--text-tertiary)' }}>טוענים…</p></div>;

  const prevPassed = idx === 0 || acc.passed.has(STATIONS[idx - 1].key);
  const withinTier = idx < acc.openCount;
  if (!acc.allowed || !withinTier || (!acc.isAdmin && !prevPassed && !acc.passed.has(st.key))) {
    return (
      <div className="wrap"><SiteHeader />
        <div style={{ marginTop: 30, textAlign: 'center' }}>
          {acc.allowed && withinTier ? <>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 14 }}>התחנה הזו נפתחת אחרי שעוברים את התחנה הקודמת.</p>
            <Link href="/path" className="btn-primary" style={{ textDecoration: 'none' }}>ל"מסלול הסוחר שלי"</Link>
          </> : <div style={{ textAlign: 'right', maxWidth: 560, margin: '0 auto' }}><PathFreeGate tier={acc.tier} onChange={reload} /></div>}
        </div>
      </div>
    );
  }

  const next = STATIONS[idx + 1];
  const color = STATION_COLOR[st.key] || '#FF2D78';
  const minutes = Math.max(2, Math.round(st.scenes.reduce((a, sc) => a + Math.min(17, Math.max(7, 4.5 + sc.text.length * 0.07)), 0) / 60));
  const uid = acc.userId;
  const guest = acc.tier !== 'member';
  const nextLocked = !!next && idx + 1 >= acc.openCount;

  return (
    <div className="wrap" style={{ paddingBottom: 40 }}>
      <SiteHeader />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '14px 0 16px', fontSize: 13 }}>
        <Link href="/path" style={{ color: 'var(--text-tertiary)', textDecoration: 'none' }}>→ מסלול הסוחר שלי</Link>
        <span style={{ color: 'var(--text-tertiary)' }}>תחנה {idx + 1} מתוך {STATIONS.length}</span>
      </div>

      {stage === 'intro' && (
        <div className="crs-scene" style={{ position: 'relative', overflow: 'hidden', borderRadius: 22, border: '1px solid rgba(255,255,255,0.08)', padding: '26px 20px 22px',
          background: `radial-gradient(120% 80% at 90% -20%, ${color}40, transparent 60%), #1d1b20` }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '5px 12px', borderRadius: 999, background: `${color}22`, color, fontSize: 12.5, fontWeight: 700, marginBottom: 14 }}>תחנה {idx + 1}</div>
          <h1 style={{ fontSize: 30, fontWeight: 800, margin: '0 0 8px', letterSpacing: '-0.4px', lineHeight: 1.15 }}>{st.title}</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 16, margin: '0 0 16px', lineHeight: 1.6 }}>{st.short}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 22 }}>
            {[`כ-${minutes} דקות`, `${st.scenes.length} חלקים`, `${st.quiz.length} שאלות בסוף`].map((t) => (
              <span key={t} style={{ fontSize: 12.5, color: 'var(--text-secondary)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 999, padding: '5px 11px' }}>{t}</span>
            ))}
            {acc.passed.has(st.key) && <span style={{ fontSize: 12.5, color: 'var(--profit)', border: '1px solid var(--profit)', borderRadius: 999, padding: '5px 11px' }}>✓ עברת</span>}
          </div>
          <button type="button" onClick={() => setStage('lesson')}
            style={{ width: '100%', background: color, color: '#1A181C', border: 'none', borderRadius: 999, padding: '14px', fontWeight: 800, fontSize: 16, cursor: 'pointer', fontFamily: 'inherit', boxShadow: `0 10px 30px ${color}40` }}>
            {acc.passed.has(st.key) ? 'לצפות שוב' : 'להתחיל'}
          </button>
          {!acc.passed.has(st.key) && (
            <button type="button" onClick={() => setStage('quiz')} style={{ display: 'block', margin: '14px auto 0', background: 'none', border: 'none', color: 'var(--text-tertiary)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
              את זה כבר ידוע לי - ישר לשאלות
            </button>
          )}
        </div>
      )}

      {stage === 'lesson' && (
        <div>
          <LessonPlayer color={color} scenes={st.scenes} onDone={() => { saveProgress(uid, st.key, { watched: true }); if (!guest) logMemberActivity('lesson_view', `path:${st.key}`); setStage('quiz'); }} />
        </div>
      )}

      {stage === 'quiz' && (
        <div className="crs-scene" style={{ ['--st' as string]: color, borderRadius: 22, border: '1px solid rgba(255,255,255,0.08)', padding: 20, background: `radial-gradient(100% 60% at 90% -10%, ${color}26, transparent 60%), #1d1b20` }}>
          <Quiz questions={st.quiz} onAttempt={() => saveProgress(uid, st.key, { attempt: true })}
            onPass={async () => { await saveProgress(uid, st.key, { passed: true }); if (!guest) logMemberActivity('lesson_view', `path:${st.key}`); if (guest && !next) trackFunnelEvent('path_completed'); if (guest && idx === 0) trackFunnelEvent('path_guest_station1'); setAcc({ ...acc, passed: new Set([...acc.passed, st.key]) }); setStage('passed'); }} />
          <button type="button" onClick={() => setStage('lesson')} style={{ display: 'block', margin: '16px auto 0', background: 'none', border: 'none', color: 'var(--text-tertiary)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>לחזור לשיעור</button>
        </div>
      )}

      {stage === 'passed' && (
        <div className="crs-scene" style={{ borderRadius: 22, border: '1px solid rgba(255,255,255,0.08)', padding: '30px 22px', textAlign: 'center', background: `radial-gradient(100% 70% at 50% -10%, ${color}40, transparent 60%), #1d1b20` }}>
          <div className="crs-pop" style={{ width: 64, height: 64, margin: '0 auto 12px', borderRadius: '50%', background: color, color: '#1A181C', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, fontWeight: 800 }}>✓</div>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px' }}>עברת את "{st.title}"</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, margin: '0 0 18px' }}>{next ? (nextLocked ? (acc.tier === 'none' ? `התחנה הבאה: ${next.title}. נפתחת בחינם עם שם ונייד.` : `התחנה הבאה: ${next.title}. היא נפתחת עם הפעלת התראות - חינם.`) : `התחנה הבאה נפתחה: ${next.title}. אפשר עכשיו, ואפשר מחר.`) : guest ? 'סיימת את כל התחנות. את הבסיס כבר יש לך - הצעד הבא הוא לראות את זה קורה בעסקאות אמיתיות.' : 'סיימת את כל התחנות. מכאן ממשיכים ללמוד תוך כדי עשייה - בהתראות, בלייבים וביומן.'}</p>
          {next && nextLocked
            ? <div style={{ textAlign: 'right' }}><PathFreeGate tier={acc.tier} onChange={reload} compact /></div>
            : next
              ? <Link href={`/path/${next.key}`} className="btn-primary" style={{ display: 'block', textDecoration: 'none', marginBottom: 10 }} onClick={() => setStage('intro')}>לתחנה הבאה</Link>
              : guest
                ? <Link href="/subscribe?src=path_done" className="btn-primary" style={{ display: 'block', textDecoration: 'none', marginBottom: 10 }}>לראות את זה בעסקאות שלי בזמן אמת - חודש ראשון ב-₪1</Link>
                : <Link href="/lessons" className="btn-primary" style={{ display: 'block', textDecoration: 'none', marginBottom: 10 }}>לספריית השיעורים</Link>}
          {!next && <PathCertificate name={acc.name} />}
          <Link href="/path" style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>לכל התחנות</Link>
        </div>
      )}

      <div style={{ textAlign: 'center', marginTop: 18 }}>
        <button type="button" className="btn-outline" style={{ padding: '8px 16px', fontSize: 13 }} onClick={() => window.dispatchEvent(new CustomEvent('dor:open', { detail: { text: `שאלה על "${st.title}": ` } }))}>יש שאלה? לשאול את דור</button>
      </div>
    </div>
  );
}
