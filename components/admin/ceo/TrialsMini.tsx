'use client';

// 17.12 (שירן: "כפילויות וחוסר סנכרון"): בלוח הראשי - רק כמה מנויי ₪1 מחכים לה עכשיו, בשמות. הטיפול עצמו בעמוד
// "מנויי ₪1 - אחד אחד" (אותו סינון בדיוק: בלי מי שסומן תקין / לא לטפל / כתבת לו ב-3 ימים / ירוק)
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';
import type { M } from '@/components/admin/TrialWatch';

export default function TrialsMini() {
  const [list, setList] = useState<M[] | null>(null);
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const r = await fetch('/api/admin/trial-watch', { headers: { Authorization: `Bearer ${session?.access_token || ''}` }, cache: 'no-store' }).catch(() => null);
      const j = r?.ok ? await r.json().catch(() => null) : null;
      setList(j?.members || []);
    })();
  }, []);
  if (!list) return null;
  const recent = (x: M) => !!x.lastShiran && Date.now() - new Date(x.lastShiran).getTime() < 3 * 864e5;
  const risk = list.filter((x) => !x.okMarked && !x.snoozeUntil && x.level !== 'green' && !recent(x));
  return (
    <Link href="/admin/trials" style={{ textDecoration: 'none', color: 'inherit', display: 'block', marginBottom: 16 }}>
      <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 26, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ width: 54, height: 54, borderRadius: 27, display: 'grid', placeItems: 'center', fontSize: 22, fontWeight: 800, color: '#fff', background: risk.length ? 'linear-gradient(135deg,#FF3E8C,#FFB347)' : '#0F9D58', flexShrink: 0 }}>{risk.length}</div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>מנויי ₪1 שבסיכון · מתוך {list.length}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {risk.length ? risk.map((x) => (
              <span key={x.id} style={{ fontSize: 13, fontWeight: 600, borderRadius: 999, padding: '4px 11px', background: x.level === 'red' ? 'rgba(220,38,38,0.09)' : 'rgba(217,119,6,0.12)' }}>{x.firstName || x.name}</span>
            )) : <span style={{ fontSize: 13, color: ceo.textSecondary }}>אין עם מי לדבר עכשיו</span>}
          </div>
        </div>
      </div>
    </Link>
  );
}
