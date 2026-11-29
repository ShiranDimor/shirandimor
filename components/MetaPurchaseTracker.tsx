'use client';

import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';

// ר' app/api/meta-purchase - שולח Purchase לפיקסל פעם אחת, בכניסה הראשונה של מנוי/ה חדש/ה
export default function MetaPurchaseTracker() {
  useEffect(() => {
    try {
      if (localStorage.getItem('sd_notrack') === '1') return;
    } catch { /* ignore */ }
    // מחכים שהפיקסל ייטען (עד ~15 שניות) לפני שמבקשים אישור מהשרת - כדי לא "לשרוף" את הדיווח
    // היחיד אם הפיקסל לא עלה (למשל בלי הסכמה לעוגיות)
    let tries = 0;
    const t = setInterval(async () => {
      tries++;
      if (typeof (window as any).fbq !== 'function') { if (tries > 15) clearInterval(t); return; }
      clearInterval(t);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        const res = await fetch('/api/meta-purchase', { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` } });
        const j = await res.json();
        const fbq = (window as any).fbq;
        if (j?.fire && typeof fbq === 'function') {
          fbq('track', 'Purchase', { value: j.value, currency: 'ILS' }, { eventID: j.eventId });
        }
      } catch { /* לא קריטי */ }
    }, 1000);
    return () => clearInterval(t);
  }, []);
  return null;
}
