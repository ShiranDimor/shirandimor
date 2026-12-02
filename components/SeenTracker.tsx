'use client';

import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';

// מעדכן profiles.last_seen_at (פעם ב-6 שעות לכל היותר) - בשביל בדיקת השימור: מי מהמנויים לא נכנס לאתר
export default function SeenTracker() {
  useEffect(() => {
    let last = 0;
    try { last = Number(localStorage.getItem('sd_seen') || 0); } catch { /* ignore */ }
    if (Date.now() - last < 6 * 3600_000) return;
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return;
      const { error } = await supabase.rpc('touch_last_seen');
      if (!error) { try { localStorage.setItem('sd_seen', String(Date.now())); } catch { /* ignore */ } }
    }).catch(() => {});
  }, []);
  return null;
}
