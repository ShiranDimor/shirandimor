'use client';

import { trackFunnelEvent } from '@/lib/trackEvent';

// שירן 9.12: מי שמסיים את כל 10 התחנות מקבל "תעודה" עם השם שלו - ושיתוף שלה הוא פרסום חינמי למסלול
const SHARE_URL = 'https://www.shirandimor.com/path?src=cert';

export default function PathCertificate({ name }: { name?: string }) {
  const text = `סיימתי את "מסלול הסוחר שלי" של שירן דימור - 10 תחנות, מהבסיס ועד העסקה הראשונה 🎯\nהמסלול חינמי, למי שרוצה להתחיל נכון:`;
  async function share() {
    trackFunnelEvent('path_cert_share');
    try {
      if (navigator.share) { await navigator.share({ text, url: SHARE_URL }); return; }
    } catch { return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${SHARE_URL}`)}`, '_blank');
  }
  const date = new Date().toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Asia/Jerusalem' });
  return (
    <div style={{ margin: '4px 0 16px' }}>
      <div style={{ borderRadius: 18, padding: '22px 18px', textAlign: 'center', border: '1px solid rgba(255,45,120,0.45)',
        background: 'radial-gradient(120% 90% at 50% -10%, rgba(255,45,120,0.28), transparent 65%), #19171b' }}>
        <div style={{ fontSize: 12, letterSpacing: 1, color: 'var(--text-tertiary)', marginBottom: 8 }}>תעודת סיום</div>
        <div style={{ fontSize: 15, color: 'var(--text-secondary)' }}>מסלול הסוחר שלי · 10 תחנות</div>
        {name && <div style={{ fontSize: 26, fontWeight: 800, margin: '10px 0 4px' }}>{name}</div>}
        <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: name ? 0 : 10 }}>עבר את כל התחנות: בחירת עסקה, ניהול סיכון, סטופ, יעד והראש</div>
        <div style={{ fontSize: 12.5, color: 'var(--text-tertiary)', marginTop: 12 }}>שירן דימור · מסחר אחראי במניות · {date}</div>
      </div>
      <button type="button" className="btn-outline" onClick={share} style={{ width: '100%', marginTop: 10, padding: '10px' }}>לשתף את התעודה</button>
    </div>
  );
}
