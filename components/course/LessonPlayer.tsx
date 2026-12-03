'use client';

import { useEffect, useRef, useState } from 'react';
import type { Scene } from '@/lib/course/types';
import Visual from '@/components/course/Visual';
import RichText from '@/components/course/RichText';

// נגן השיעור: סצנה אחרי סצנה, כמו סרטון - מתקדם לבד לפי אורך הטקסט, ואפשר לעצור, לחזור ולדלג.
// בלחיצה על מונח (פתיחת הסבר) הנגן נעצר, כדי שיהיה זמן לקרוא
const sceneMs = (s: Scene) => Math.min(17000, Math.max(7000, 4500 + s.text.replace(/\[\[|\]\]/g, '').length * 70));

export default function LessonPlayer({ scenes, onDone }: { scenes: Scene[]; onDone: () => void }) {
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
    if (i < scenes.length - 1) setI(i + 1); else { setPlaying(false); }
  }, [elapsed, dur, i, scenes.length]);

  const atEnd = i === scenes.length - 1 && elapsed >= dur;
  const s = scenes[i];
  const btn: React.CSSProperties = { background: 'var(--bg-surface-raised)', border: '1px solid var(--border-hairline-strong)', color: 'var(--text-primary)', borderRadius: 999, padding: '8px 14px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' };

  return (
    <div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 14 }} aria-label={`סצנה ${i + 1} מתוך ${scenes.length}`}>
        {scenes.map((_, k) => (
          <div key={k} style={{ flex: 1, height: 4, borderRadius: 4, background: 'var(--border-hairline-strong)', overflow: 'hidden' }}>
            <div style={{ height: '100%', background: 'var(--grad-brand)', width: k < i ? '100%' : k > i ? '0%' : `${Math.min(100, (elapsed / dur) * 100)}%`, transition: 'width .1s linear' }} />
          </div>
        ))}
      </div>
      <div key={i} style={{ minHeight: 380 }} onClickCapture={(e) => { if ((e.target as HTMLElement).closest('button')) setPlaying(false); }}>
        <h2 className="crs-row" style={{ fontSize: 20, fontWeight: 600, margin: '0 0 8px' }}>{s.title}</h2>
        <RichText text={s.text} style={{ fontSize: 15, lineHeight: 1.65, color: 'var(--text-secondary)', marginBottom: 16 }} />
        {s.visual && <div style={{ marginTop: 6 }}><Visual v={s.visual} /></div>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 18 }}>
        <button type="button" style={btn} onClick={() => i > 0 && setI(i - 1)} disabled={i === 0} aria-label="הקודם">→ הקודם</button>
        <button type="button" style={btn} onClick={() => (atEnd ? (setI(0), setPlaying(true)) : setPlaying(!playing))}>{atEnd ? 'מההתחלה' : playing ? 'עצירה' : 'המשך'}</button>
        {i < scenes.length - 1
          ? <button type="button" style={btn} onClick={() => setI(i + 1)} aria-label="הבא">הבא ←</button>
          : <button type="button" style={{ ...btn, background: 'var(--grad-brand)', color: '#1A181C', fontWeight: 700, border: 'none' }} onClick={onDone}>לשאלות</button>}
      </div>
    </div>
  );
}
