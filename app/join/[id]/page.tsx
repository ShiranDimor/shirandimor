'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { logMemberActivity } from '@/lib/memberActivity';
import { supabase } from '@/lib/supabase';

// מעבר קצר בדרך ללייב: רושם שהמנוי הגיע (אם מחובר) ומעביר מיד לגוגל מיט
export default function JoinLivePage() {
  const params = useParams();
  const id = typeof params.id === 'string' ? params.id : '';
  const [msg, setMsg] = useState('מעבירים אותך ללייב...');

  useEffect(() => {
    let done = false;
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch(`/api/lives/join?id=${encodeURIComponent(id)}`, { cache: 'no-store', headers: session ? { Authorization: `Bearer ${session.access_token}` } : {} });
        const { url, membersOnly } = await res.json();
        if (membersOnly) { setMsg('הלייב הזה פתוח למנויים - מעבירים להצטרפות (חודש ראשון ב-₪1)'); window.location.replace(session ? '/subscribe?src=live_join' : '/login'); return; }
        if (!url) { setMsg('הלייב עוד לא התחיל או שכבר הסתיים - מעבירים לעמוד הלייבים'); window.location.replace('/lives'); return; }
        // לא מחכים לרישום יותר משנייה - הכניסה ללייב חשובה יותר
        await Promise.race([logMemberActivity('live_join', id), new Promise((r) => setTimeout(r, 1000))]);
        done = true;
        window.location.replace(url);
      } catch {
        if (!done) window.location.replace('/lives');
      }
    })();
  }, [id]);

  return (
    <div className="wrap" style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <p style={{ color: 'var(--text-secondary)', fontSize: '15px' }}>{msg}</p>
    </div>
  );
}
