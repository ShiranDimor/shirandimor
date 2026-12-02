'use client';

import Link from 'next/link';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo } from '@/lib/ceoTheme';

export default function CeoSettingsPage() {
  return (
    <CeoShell title="הגדרות המערכת" subtitle="הגדרות כלליות של חדר הבקרה">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '560px' }}>
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '14px', padding: '18px 20px' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: '14.5px', fontWeight: 700 }}>שפה</h2>
          <p style={{ fontSize: '12.5px', color: ceo.textSecondary, lineHeight: 1.7, margin: 0 }}>
            כל ממשק אזור הניהול מוצג בעברית בלבד, עם תמיכה מלאה ב-RTL. זהו כלל קבוע של המערכת (ר' CLAUDE.md בפרויקט) - לא ניתן לשינוי מכאן.
          </p>
        </div>
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '14px', padding: '18px 20px' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: '14.5px', fontWeight: 700 }}>חשבון</h2>
          <Link href="/account" style={{ fontSize: '13px', fontWeight: 600, color: ceo.accent }}>הגדרת סיסמה →</Link>
        </div>
        <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '14px', padding: '18px 20px' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: '14.5px', fontWeight: 700 }}>כלים פנימיים נוספים</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <Link href="/admin/blocked-contacts" style={{ fontSize: '13px', fontWeight: 600, color: ceo.accent }}>אנשי קשר חסומים →</Link>
            <Link href="/admin/google-calendar" style={{ fontSize: '13px', fontWeight: 600, color: ceo.accent }}>חיבור יומן Google →</Link>
          </div>
        </div>
      </div>
    </CeoShell>
  );
}
