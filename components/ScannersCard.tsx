'use client';

// "הסורקים שלי" - סורקי המניות של שירן ב-FINVIZ, בעמוד הבית של מנוי/ה (שירן 8.12.2026).
// הקישורים מגיעים מ-/api/scanners רק למנוי/ה עם זכאות פעילה; שירן מנהלת אותם ב-/admin/scanners.
// אין סורקים פעילים (או לא מנוי) - הכרטיס לא מוצג בכלל.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

type Scanner = { id: string; title: string; description: string | null; url: string };

export default function ScannersCard() {
  const [scanners, setScanners] = useState<Scanner[]>([]);
  // שירן 10.12: חמישה תיאורים טכניים ארוכים בעמוד הבית נראו מבהילים - רק שמות, וההסבר בלחיצה
  const [info, setInfo] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      try {
        const res = await fetch('/api/scanners', { cache: 'no-store', headers: { Authorization: `Bearer ${session.access_token}` } });
        if (!res.ok) return;
        const j = await res.json();
        if (j.eligible) setScanners(j.scanners || []);
      } catch { /* בלי סורקים */ }
    })();
  }, []);

  if (scanners.length === 0) return null;

  return (
    <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRight: '3px solid var(--teal)', borderRadius: 14, padding: 16, marginBottom: 14 }}>
      <div style={{ fontSize: 12.5, color: 'var(--text-tertiary)', marginBottom: 4 }}>🔎 הסורקים שלי</div>
      <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 10 }}>הסורקים שאני עובדת איתם ב-FINVIZ - לחיצה פותחת את הסורק המעודכן</div>
      {scanners.map((s) => (
        <a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer" style={{ display: 'block', padding: '9px 0', borderTop: '1px solid var(--border-hairline)', textDecoration: 'none', color: 'inherit' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 15, fontWeight: 700 }}>{s.title}</span>
            <span style={{ fontSize: 13, color: 'var(--lavender)', whiteSpace: 'nowrap' }}>לפתיחה ←</span>
          </div>
          {info && s.description && <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>{s.description}</div>}
        </a>
      ))}
      {scanners.some((s) => s.description) && (
        <button type="button" onClick={() => setInfo((v) => !v)} style={{ background: 'none', border: 'none', padding: '8px 0 0', color: 'var(--text-tertiary)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
          {info ? 'להסתיר את ההסברים ⌃' : 'מה כל סורק מחפש? ⌄'}
        </button>
      )}
    </div>
  );
}
