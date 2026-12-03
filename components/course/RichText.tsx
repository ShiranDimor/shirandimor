'use client';

import { useState } from 'react';
import { findTerm } from '@/lib/course/glossary';

// טקסט של סצנה: [[מונח]] הופך למילה מסומנת שנפתחת בלחיצה עם ההסבר מהמילון
export default function RichText({ text, style }: { text: string; style?: React.CSSProperties }) {
  const [open, setOpen] = useState<string | null>(null);
  const parts = text.split(/(\[\[[^\]]+\]\])/g);
  const def = open ? findTerm(open) : undefined;
  return (
    <div style={style}>
      <p style={{ margin: 0 }}>
        {parts.map((p, i) => {
          const m = p.match(/^\[\[([^\]]+)\]\]$/);
          if (!m) return <span key={i}>{p}</span>;
          const t = m[1];
          return (
            <button key={i} type="button" onClick={(e) => { e.stopPropagation(); setOpen(open === t ? null : t); }}
              style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'var(--lavender)', borderBottom: '1px dashed var(--lavender)', cursor: 'pointer' }}>
              {t}
            </button>
          );
        })}
      </p>
      {def && (
        <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 10, background: 'var(--lavender-bg)', border: '1px solid var(--lavender)', borderRadius: 12, padding: '10px 12px', fontSize: 13, lineHeight: 1.6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <b style={{ color: 'var(--lavender)' }}>{def.term}</b>
            <button type="button" onClick={() => setOpen(null)} aria-label="סגירה" style={{ background: 'none', border: 'none', color: 'var(--text-tertiary)', cursor: 'pointer', fontSize: 16 }}>×</button>
          </div>
          {def.def}
        </div>
      )}
    </div>
  );
}
