'use client';

import Link from 'next/link';

// הזמנה למי שעוד לא מנוי/ה (שירן 3.12): "מסלול הסוחר שלי", המילון וההסבר לכל עסקה פתוחים
// רק למנויים - מי שלא מנוי רואה שזה קיים, עם הזמנה לחודש הראשון ב-₪1
export default function MembersOnlyCTA({ loggedIn, what = '"מסלול הסוחר שלי"', compact = false }: { loggedIn: boolean; what?: string; compact?: boolean }) {
  return (
    <div style={{ background: 'radial-gradient(120% 140% at 100% 0%, rgba(255,45,120,0.16), transparent 60%), var(--bg-surface)', border: '1px solid rgba(255,45,120,0.35)', borderRadius: 16, padding: compact ? 14 : 18, margin: '0 0 18px' }}>
      <div style={{ fontSize: compact ? 14.5 : 16, fontWeight: 700, marginBottom: 4 }}>🔒 {what} פתוח למנויי "מדברים עסקאות"</div>
      <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
        הצטרפות עכשיו פותחת הכל: מסלול הסוחר שלי, המילון, ההסבר לכל עסקה בתיק, ההתראות בזמן אמת והלייבים. <b style={{ color: 'var(--text-primary)' }}>החודש הראשון ב-₪1, בלי התחייבות.</b>
      </p>
      <Link href="/subscribe?src=path" className="btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>להצטרפות - חודש ראשון ב-₪1</Link>
      {!loggedIn && <Link href="/login" style={{ display: 'block', textAlign: 'center', marginTop: 10, fontSize: 13, color: 'var(--text-tertiary)' }}>כבר במנוי? כניסה</Link>}
    </div>
  );
}
