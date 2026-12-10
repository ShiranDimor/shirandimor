'use client';

// רישום כניסות לעמודים לטבלת page_views (ר' app/api/pv) - מזהה אנונימי לדפדפן, בלי פרטים אישיים
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { getStoredSource } from '@/lib/attribution';
import { isNoTrackMode } from '@/lib/trackEvent';

function visitorId() {
  try {
    let v = localStorage.getItem('sd_vid');
    if (!v) { v = (crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`); localStorage.setItem('sd_vid', v); }
    return v;
  } catch { return null; }
}

export default function PageViewTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin') || isNoTrackMode()) return;
    const vid = visitorId();
    if (!vid) return;
    const params = new URLSearchParams(window.location.search);
    let ref: string | null = null;
    try { ref = document.referrer ? new URL(document.referrer).hostname : null; } catch {}
    if (ref && ref.endsWith('shirandimor.com')) ref = null;
    supabase.auth.getSession().then(({ data: { session } }) => {
      fetch('/api/pv', {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ vid, path: pathname, source: getStoredSource(), from: params.get('from'), ref }),
      }).catch(() => {});
    }).catch(() => {});
  }, [pathname]);
  return null;
}
