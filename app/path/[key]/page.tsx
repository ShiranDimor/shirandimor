'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import SiteHeader from '@/components/SiteHeader';
import LessonPlayer from '@/components/course/LessonPlayer';
import Quiz from '@/components/course/Quiz';
import { STATIONS, stationIndex } from '@/lib/course/stations';
import { loadAccess, saveProgress, type Access } from '@/lib/course/progress';
import { logMemberActivity } from '@/lib/memberActivity';

export default function StationPage() {
  const params = useParams();
  const key = typeof params.key === 'string' ? params.key : '';
  const idx = stationIndex(key);
  const st = STATIONS[idx];
  const [acc, setAcc] = useState<Access | null>(null);
  const [stage, setStage] = useState<'intro' | 'lesson' | 'quiz' | 'passed'>('intro');

  useEffect(() => { loadAccess().then(setAcc); }, []);

  if (!st) return <div className="wrap"><SiteHeader /><p style={{ marginTop: 30 }}>התחנה לא נמצאה. <Link href="/path">חזרה למסלול</Link></p></div>;
  if (!acc) return <div className="wrap"><SiteHeader /><p style={{ marginTop: 30, color: 'var(--text-tertiary)' }}>טוענים…</p></div>;

  const prevPassed = idx === 0 || acc.passed.has(STATIONS[idx - 1].key);
  if (!acc.allowed || (!acc.isAdmin && !prevPassed && !acc.passed.has(st.key))) {
    return (
      <div className="wrap"><SiteHeader />
        <div style={{ marginTop: 30, textAlign: 'center' }}>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 14 }}>{acc.allowed ? 'התחנה הזו נפתחת אחרי שעוברים את התחנה הקודמת.' : 'המסלול פתוח למנויי "מדברים עסקאות".'}</p>
          <Link href="/path" className="btn-primary" style={{ textDecoration: 'none' }}>למסלול</Link>
        </div>
      </div>
    );
  }

  const next = STATIONS[idx + 1];
  const uid = acc.userId!;

  return (
    <div className="wrap" style={{ paddingBottom: 40 }}>
      <SiteHeader />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '14px 0 16px', fontSize: 13 }}>
        <Link href="/path" style={{ color: 'var(--text-tertiary)', textDecoration: 'none' }}>→ המסלול</Link>
        <span style={{ color: 'var(--text-tertiary)' }}>תחנה {idx + 1} מתוך {STATIONS.length}</span>
      </div>

      {stage === 'intro' && (
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', borderRadius: 18, padding: 20 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 6px' }}>{st.title}</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 15, margin: '0 0 6px' }}>{st.short}</p>
          <p style={{ color: 'var(--text-tertiary)', fontSize: 13, margin: '0 0 18px' }}>{st.scenes.length} חלקים קצרים, ואחריהם {st.quiz.length} שאלות.{acc.passed.has(st.key) ? ' עברת את התחנה הזו - אפשר לצפות שוב.' : ''}</p>
          <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={() => setStage('lesson')}>להתחיל</button>
          {!acc.passed.has(st.key) && (
            <button type="button" onClick={() => setStage('quiz')} style={{ display: 'block', margin: '12px auto 0', background: 'none', border: 'none', color: 'var(--text-tertiary)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>
              את זה אני כבר יודע/ת - ישר לשאלות
            </button>
          )}
        </div>
      )}

      {stage === 'lesson' && (
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', borderRadius: 18, padding: 18 }}>
          <LessonPlayer scenes={st.scenes} onDone={() => { saveProgress(uid, st.key, { watched: true }); logMemberActivity('lesson_view', `path:${st.key}`); setStage('quiz'); }} />
        </div>
      )}

      {stage === 'quiz' && (
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', borderRadius: 18, padding: 18 }}>
          <Quiz questions={st.quiz} onAttempt={() => saveProgress(uid, st.key, { attempt: true })}
            onPass={async () => { await saveProgress(uid, st.key, { passed: true }); logMemberActivity('lesson_view', `path:${st.key}`); setAcc({ ...acc, passed: new Set([...acc.passed, st.key]) }); setStage('passed'); }} />
          <button type="button" onClick={() => setStage('lesson')} style={{ display: 'block', margin: '16px auto 0', background: 'none', border: 'none', color: 'var(--text-tertiary)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>לחזור לשיעור</button>
        </div>
      )}

      {stage === 'passed' && (
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', borderRadius: 18, padding: 24, textAlign: 'center' }}>
          <div style={{ fontSize: 34, marginBottom: 6 }}>✓</div>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px' }}>עברת את "{st.title}"</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, margin: '0 0 18px' }}>{next ? `התחנה הבאה נפתחה: ${next.title}. אפשר עכשיו, ואפשר מחר.` : 'סיימת את כל המסלול. מכאן ממשיכים ללמוד תוך כדי עשייה - בהתראות, בלייבים וביומן.'}</p>
          {next
            ? <Link href={`/path/${next.key}`} className="btn-primary" style={{ display: 'block', textDecoration: 'none', marginBottom: 10 }} onClick={() => setStage('intro')}>לתחנה הבאה</Link>
            : <Link href="/lessons" className="btn-primary" style={{ display: 'block', textDecoration: 'none', marginBottom: 10 }}>לספריית השיעורים</Link>}
          <Link href="/path" style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>למפת המסלול</Link>
        </div>
      )}

      <div style={{ textAlign: 'center', marginTop: 18 }}>
        <button type="button" className="btn-outline" style={{ padding: '8px 16px', fontSize: 13 }} onClick={() => window.dispatchEvent(new CustomEvent('dor:open', { detail: { text: `שאלה על "${st.title}": ` } }))}>יש שאלה? לשאול את דור</button>
      </div>
    </div>
  );
}
