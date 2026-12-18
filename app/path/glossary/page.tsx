'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import SiteHeader from '@/components/SiteHeader';
import { GLOSSARY, GLOSSARY_CATS } from '@/lib/course/glossary';
import { loadAccess, type Access } from '@/lib/course/progress';
import PathFreeGate from '@/components/course/PathFreeGate';

// המילון - כרטיסים קומפקטיים לפי נושא, כל נושא בצבע משלו. לחיצה על כרטיס פותחת את ההסבר המלא
const firstSentence = (s: string) => { const m = s.match(/^[^.]*\./); return m ? m[0] : s; };

export default function GlossaryPage() {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // מי שלא מנוי/ה רואה את רשימת המונחים (כדי לדעת שזה קיים), בלי ההסברים, עם הזמנה להצטרף
  const [acc, setAcc] = useState<Access | null>(null);
  useEffect(() => { loadAccess().then(setAcc).catch(() => setAcc({ userId: null, allowed: false, isAdmin: false, passed: new Set(), tier: 'none', openCount: 0 })); }, []);
  const locked = !acc || !acc.allowed;
  const qt = q.trim();
  const match = (term: string) => {
    const t = GLOSSARY.find((g) => g.term === term);
    return !!t && (!qt || t.term.includes(qt) || (t.aka || []).some((a) => a.includes(qt)) || t.def.includes(qt));
  };
  const cats = GLOSSARY_CATS.filter((c) => !cat || c.key === cat).map((c) => ({ ...c, list: c.terms.filter(match) })).filter((c) => c.list.length);

  return (
    <div className="wrap" style={{ paddingBottom: 40, maxWidth: 980 }}>
      <SiteHeader />
      <div style={{ margin: '16px 0 14px' }}>
        <Link href="/path" style={{ color: 'var(--text-tertiary)', textDecoration: 'none', fontSize: 13 }}>→ מסלול הסוחר שלי</Link>
        <h1 style={{ fontSize: 26, fontWeight: 700, margin: '8px 0 4px' }}>המילון</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14, margin: '0 0 12px' }}>כל מילה ששמעת בלייב או ראית בהתראה, בהסבר פשוט. לחיצה על מונח פותחת את ההסבר המלא.</p>
        {acc && !acc.allowed && <PathFreeGate tier={acc.tier} onChange={() => loadAccess().then(setAcc)} compact />}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש מונח…" aria-label="חיפוש מונח"
          style={{ width: '100%', background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: 12, padding: '10px 14px', color: 'var(--text-primary)', fontSize: 14, fontFamily: 'inherit', marginBottom: 10 }} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setCat(null)} style={chip(!cat, 'var(--text-primary)')}>הכל</button>
          {GLOSSARY_CATS.map((c) => <button key={c.key} type="button" onClick={() => setCat(cat === c.key ? null : c.key)} style={chip(cat === c.key, c.color)}>{c.label}</button>)}
        </div>
      </div>

      {cats.map((c) => (
        <section key={c.key} style={{ marginBottom: 18 }}>
          <h2 style={{ fontSize: 14, fontWeight: 600, color: c.color, margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: c.color }} />{c.label}
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))', gap: 8 }}>
            {c.list.map((term) => {
              const t = GLOSSARY.find((g) => g.term === term)!;
              const isOpen = open === term;
              return (
                <button key={term} type="button" onClick={() => !locked && setOpen(isOpen ? null : term)}
                  style={{ textAlign: 'right', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text-primary)', borderRadius: 12, padding: '10px 12px',
                    background: `linear-gradient(135deg, ${c.color}1f, var(--bg-surface) 70%)`, border: `1px solid ${isOpen ? c.color : `${c.color}40`}`,
                    gridColumn: isOpen ? '1 / -1' : undefined }}>
                  <div style={{ fontWeight: 700, fontSize: 15, color: c.color }}>{t.term}{t.aka?.length ? <span style={{ color: 'var(--text-tertiary)', fontWeight: 400, fontSize: 12 }}> · {t.aka.join(', ')}</span> : null}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, marginTop: 3 }}>{locked ? '🔒 נפתח בחינם - שם, מייל ונייד למעלה' : isOpen ? t.def : firstSentence(t.def)}</div>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {!cats.length && <p style={{ color: 'var(--text-tertiary)' }}>לא מצאתי את המונח הזה. אפשר לשאול את דור.</p>}
    </div>
  );
}

function chip(on: boolean, color: string): React.CSSProperties {
  return { border: `1px solid ${on ? color : 'var(--border-hairline-strong)'}`, background: on ? 'var(--bg-surface-raised)' : 'transparent', color: on ? color : 'var(--text-secondary)', borderRadius: 999, padding: '6px 12px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', fontWeight: on ? 600 : 400 };
}
