'use client';

import { useEffect, useRef, useState } from 'react';
import type { Scene } from '@/lib/course/types';
import Visual from '@/components/course/Visual';
import RichText from '@/components/course/RichText';

// נגן השיעור: סצנה אחרי סצנה, כמו סרטון/סטורי - מתקדם לבד לפי אורך הטקסט, ואפשר לעצור, לחזור ולדלג.
// עיצוב (שירן 3.12: "לא כמו מצגת של שנות ה-80"): במה כהה עם זוהר בצבע התחנה, הוויזואל במרכז,
// מעברים רכים בין סצנות, ופקדים עגולים מינימליים. בלחיצה על מונח הנגן נעצר כדי שיהיה זמן לקרוא
const sceneMs = (s: Scene) => Math.min(17000, Math.max(7000, 4500 + s.text.replace(/\[\[|\]\]/g, '').length * 70));

const Icon = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

export default function LessonPlayer({ scenes, onDone, color = '#FF2D78' }: { scenes: Scene[]; onDone: () => void; color?: string }) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const last = useRef(Date.now());
  const dur = sceneMs(scenes[i]);

  useEffect(() => { setElapsed(0); last.current = Date.now(); }, [i]);
  useEffect(() => {
    if (!playing) return;
    last.current = Date.now();
    const t = setInterval(() => {
      // מחשבים את הזמן שעבר לפני העדכון - בתוך פונקציית העדכון last.current כבר מעודכן ואז נוסף 0
      const now = Date.now();
      const d = now - last.current;
      last.current = now;
      setElapsed((e) => e + d);
    }, 100);
    return () => clearInterval(t);
  }, [playing, i]);
  useEffect(() => {
    if (elapsed < dur) return;
    if (i < scenes.length - 1) setI(i + 1); else setPlaying(false);
  }, [elapsed, dur, i, scenes.length]);

  const isLast = i === scenes.length - 1;
  const atEnd = isLast && elapsed >= dur;
  const s = scenes[i];
  const round: React.CSSProperties = { width: 44, height: 44, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' };

  return (
    <div style={{ ['--st' as string]: color, position: 'relative', borderRadius: 22, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)',
      background: `radial-gradient(120% 70% at 85% -10%, ${color}33, transparent 60%), radial-gradient(90% 60% at 0% 110%, ${color}1a, transparent 60%), #1d1b20` }}>
      <div style={{ padding: '14px 16px 0' }}>
        <div style={{ display: 'flex', gap: 4 }} aria-label={`חלק ${i + 1} מתוך ${scenes.length}`}>
          {scenes.map((_, k) => (
            <button key={k} type="button" onClick={() => setI(k)} aria-label={`לחלק ${k + 1}`} style={{ flex: 1, height: 3, borderRadius: 3, background: 'rgba(255,255,255,0.14)', overflow: 'hidden', border: 'none', padding: 0, cursor: 'pointer' }}>
              <div style={{ height: '100%', background: color, width: k < i ? '100%' : k > i ? '0%' : `${Math.min(100, (elapsed / dur) * 100)}%`, transition: 'width .1s linear' }} />
            </button>
          ))}
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 8 }}>חלק {i + 1} מתוך {scenes.length}</div>
      </div>

      <div key={i} className="crs-scene" style={{ padding: '6px 18px 4px', minHeight: 430, display: 'flex', flexDirection: 'column' }}
        onClickCapture={(e) => { if ((e.target as HTMLElement).closest('button')) setPlaying(false); }}>
        {s.visual && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px 0 18px' }}>
            <div style={{ width: '100%', maxWidth: 520 }}><Visual v={s.visual} /></div>
          </div>
        )}
        <div style={{ marginTop: 'auto' }}>
          <h2 style={{ fontSize: 23, fontWeight: 700, margin: '0 0 6px', letterSpacing: '-0.2px' }}>{s.title}</h2>
          <RichText text={s.text} style={{ fontSize: 15.5, lineHeight: 1.7, color: 'var(--text-secondary)' }} />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '16px 18px 18px' }}>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" style={{ ...round, opacity: i === 0 ? 0.35 : 1 }} onClick={() => i > 0 && setI(i - 1)} disabled={i === 0} aria-label="הקודם"><Icon d="M9 6l6 6-6 6" /></button>
          <button type="button" style={round} onClick={() => (atEnd ? (setI(0), setPlaying(true)) : setPlaying(!playing))} aria-label={atEnd ? 'מההתחלה' : playing ? 'עצירה' : 'המשך'}>
            {atEnd ? <Icon d="M4 4v6h6M20 12a8 8 0 1 1-2.3-5.7L20 8" /> : playing ? <Icon d="M9 5v14M15 5v14" /> : <Icon d="M7 5l12 7-12 7z" />}
          </button>
          {!isLast && <button type="button" style={round} onClick={() => setI(i + 1)} aria-label="הבא"><Icon d="M15 6l-6 6 6 6" /></button>}
        </div>
        {isLast
          ? <button type="button" onClick={onDone} style={{ background: color, color: '#1A181C', border: 'none', borderRadius: 999, padding: '12px 22px', fontWeight: 700, fontSize: 14.5, cursor: 'pointer', fontFamily: 'inherit', boxShadow: `0 8px 24px ${color}40` }}>לשאלות</button>
          : <button type="button" onClick={onDone} style={{ background: 'none', border: 'none', color: 'var(--text-tertiary)', fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>דילוג לשאלות</button>}
      </div>
    </div>
  );
}
