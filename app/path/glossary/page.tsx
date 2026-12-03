'use client';

import { useState } from 'react';
import Link from 'next/link';
import SiteHeader from '@/components/SiteHeader';
import { GLOSSARY } from '@/lib/course/glossary';

// המילון - כל המונחים שנשמעים בלייבים ובהתראות, בהסבר פשוט. פתוח לכולם
export default function GlossaryPage() {
  const [q, setQ] = useState('');
  const list = GLOSSARY.filter((t) => !q.trim() || t.term.includes(q.trim()) || (t.aka || []).some((a) => a.includes(q.trim())) || t.def.includes(q.trim()));
  return (
    <div className="wrap" style={{ paddingBottom: 40 }}>
      <SiteHeader />
      <div style={{ margin: '16px 0' }}>
        <Link href="/path" style={{ color: 'var(--text-tertiary)', textDecoration: 'none', fontSize: 13 }}>→ המסלול</Link>
        <h1 style={{ fontSize: 26, fontWeight: 700, margin: '8px 0 6px' }}>המילון</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14, margin: '0 0 12px' }}>כל מילה ששמעת בלייב או ראית בהתראה, בהסבר פשוט.</p>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש מונח…" aria-label="חיפוש מונח"
          style={{ width: '100%', background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: 10, padding: '10px 12px', color: 'var(--text-primary)', fontSize: 14, fontFamily: 'inherit' }} />
      </div>
      <dl style={{ margin: 0 }}>
        {list.map((t) => (
          <div key={t.term} style={{ padding: '12px 0', borderBottom: '1px solid var(--border-hairline)' }}>
            <dt style={{ fontWeight: 600, fontSize: 15 }}>{t.term}{t.aka?.length ? <span style={{ color: 'var(--text-tertiary)', fontWeight: 400, fontSize: 13 }}> ({t.aka.join(', ')})</span> : null}</dt>
            <dd style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>{t.def}</dd>
          </div>
        ))}
        {!list.length && <p style={{ color: 'var(--text-tertiary)' }}>לא מצאתי את המונח הזה. אפשר לשאול את דור.</p>}
      </dl>
    </div>
  );
}
