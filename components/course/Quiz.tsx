'use client';

import { useMemo, useState } from 'react';
import type { QuizQuestion } from '@/lib/course/types';
import Visual from '@/components/course/Visual';

// הבדיקה בסוף תחנה. לא מבחן של בית ספר: על כל תשובה מקבלים הסבר מיד. כדי לעבור - כל התשובות
// נכונות; מי שטעה עונה שוב רק על מה שטעה (האפשרויות מתערבבות), עד שעובר. שירן: "חייב לעבור ואז נפתח השלב הבא"
function shuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr]; let s = seed;
  for (let i = a.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor((s / 233280) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export default function Quiz({ questions, onPass, onAttempt }: { questions: QuizQuestion[]; onPass: () => void; onAttempt: () => void }) {
  const [round, setRound] = useState(1);
  const [todo, setTodo] = useState<number[]>(questions.map((_, i) => i));
  const [pos, setPos] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [wrong, setWrong] = useState<number[]>([]);
  const [finished, setFinished] = useState(false);

  const qi = todo[pos];
  const q = questions[qi];
  const order = useMemo(() => shuffle(q.options.map((_, k) => k), qi * 31 + round * 7 + 3), [qi, round, q.options]);

  function next() {
    const nowWrong = picked !== q.correct ? [...wrong, qi] : wrong;
    setPicked(null);
    if (pos < todo.length - 1) { setWrong(nowWrong); setPos(pos + 1); return; }
    onAttempt();
    if (nowWrong.length === 0) { setFinished(true); onPass(); return; }
    setWrong(nowWrong); setFinished(true);
  }

  if (finished) {
    if (wrong.length === 0) return null;
    return (
      <div style={{ textAlign: 'center', padding: '20px 0' }}>
        <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>כמעט. {wrong.length === 1 ? 'נשארה שאלה אחת' : `נשארו ${wrong.length} שאלות`}</div>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 16 }}>עונים שוב רק על מה שהיה לא מדויק. אפשר גם לחזור לשיעור קודם.</p>
        <button type="button" onClick={() => { setTodo(wrong); setWrong([]); setPos(0); setRound(round + 1); setFinished(false); }}
          style={{ background: 'var(--grad-brand)', color: '#1A181C', border: 'none', borderRadius: 999, padding: '11px 22px', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>לענות שוב</button>
      </div>
    );
  }

  const answered = picked !== null;
  const right = answered && picked === q.correct;
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginBottom: 6 }}>שאלה {pos + 1} מתוך {todo.length}</div>
      <h3 style={{ fontSize: 17, fontWeight: 600, margin: '0 0 12px', lineHeight: 1.5 }}>{q.q}</h3>
      {q.visual && <div style={{ marginBottom: 12 }}><Visual v={q.visual} /></div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {order.map((k) => {
          const isPick = picked === k; const isRight = k === q.correct;
          const bg = !answered ? 'var(--bg-surface-raised)' : isRight ? 'var(--profit-bg)' : isPick ? 'var(--loss-bg)' : 'var(--bg-surface-raised)';
          const bd = !answered ? 'var(--border-hairline-strong)' : isRight ? 'var(--profit)' : isPick ? 'var(--loss)' : 'var(--border-hairline-strong)';
          return (
            <button key={k} type="button" disabled={answered} onClick={() => setPicked(k)}
              style={{ textAlign: 'right', padding: '12px 14px', borderRadius: 12, background: bg, border: `1px solid ${bd}`, color: 'var(--text-primary)', fontSize: 14, cursor: answered ? 'default' : 'pointer', fontFamily: 'inherit', lineHeight: 1.45 }}>
              {answered && isRight ? '✓ ' : answered && isPick ? '✗ ' : ''}{q.options[k]}
            </button>
          );
        })}
      </div>
      {answered && (
        <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 12, background: right ? 'var(--profit-bg)' : 'var(--bg-surface-raised)', fontSize: 13.5, lineHeight: 1.6 }}>
          <b style={{ color: right ? 'var(--profit)' : 'var(--text-primary)' }}>{right ? 'נכון.' : 'לא בדיוק.'}</b> {q.why}
          <button type="button" onClick={next} style={{ display: 'block', marginTop: 10, background: 'var(--grad-brand)', color: '#1A181C', border: 'none', borderRadius: 999, padding: '9px 18px', fontWeight: 700, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }}>
            {pos < todo.length - 1 ? 'לשאלה הבאה' : 'סיום'}
          </button>
        </div>
      )}
    </div>
  );
}
