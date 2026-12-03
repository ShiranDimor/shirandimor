'use client';

import { useEffect, useState } from 'react';
import { inMemberMode, exitMemberMode } from '@/lib/memberMode';

// פס קבוע למעלה כששירן במצב "לראות כמנויה" - שתמיד תדע איפה היא ותוכל לחזור לניהול
export default function MemberModeBar() {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setOn(inMemberMode()); }, []);
  if (!on) return null;
  return (
    <div style={{ position: 'sticky', top: 0, zIndex: 1000, background: '#FFB648', color: '#1A181C', fontSize: '13px', fontWeight: 600, padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
      <span>את במצב מנויה (חשבון הבדיקה)</span>
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); await exitMemberMode(); }}
        style={{ background: '#1A181C', color: '#fff', border: 'none', borderRadius: '999px', padding: '5px 12px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
        {busy ? 'חוזרים…' : 'חזרה לניהול'}
      </button>
    </div>
  );
}
