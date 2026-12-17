'use client';

// כפתור "לרענן נתונים" - קבוע בפינת כל עמוד באדמין (שירן 6.12: "אפשרות לרענן ידנית בכל מקום של נתונים
// במקום לחכות לבדיקה - לא במקום"). מריץ עכשיו את הסנכרונים (app/api/admin/refresh-data) וטוען את העמוד מחדש.
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

// 17.12 (שירן: "כפתור למטה בכל עמוד וגם בחלק מהעמודים עוד כפתור סנכרון") - בעמודים שיש להם סנכרון משלהם
// (לידים חדשים, מנויים) הכפתור הכללי לא מופיע: כפתור אחד בכל עמוד
const OWN_SYNC = ['/admin/new-leads', '/admin/subscribers'];
import { supabase } from '@/lib/supabase';

export default function AdminRefresh() {
  const [ok, setOk] = useState(false);
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const path = usePathname();

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { data } = await supabase.from('profiles').select('role').eq('id', session.user.id).single();
      if (data?.role === 'admin') setOk(true);
    })();
  }, []);

  if (!ok || OWN_SYNC.includes(path || '')) return null;

  async function run() {
    setState('busy');
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/admin/refresh-data', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token || ''}` } }).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok || !body?.ok) { setState('error'); setTimeout(() => window.location.reload(), 2500); return; }
    window.location.reload();
  }

  const label = state === 'busy' ? 'מרענן…' : state === 'error' ? 'חלק לא התעדכן - טוען מחדש' : '🔄 לרענן נתונים';
  return (
    <button
      onClick={run}
      disabled={state === 'busy'}
      title="מעדכן עכשיו את מצב השימור וטוען את העמוד מחדש. המנויים מול מאנדיי מתעדכנים פעם ביום (בבוקר), כדי לא לגמור את המכסה היומית של מאנדיי"
      style={{
        position: 'fixed', bottom: 16, left: 16, zIndex: 60, direction: 'rtl',
        padding: '9px 14px', borderRadius: 999, border: '1px solid rgba(0,0,0,.12)',
        background: state === 'error' ? '#fde8e8' : '#fff', color: '#1f1f1f', fontSize: 14, fontWeight: 600,
        boxShadow: '0 2px 10px rgba(0,0,0,.12)', cursor: state === 'busy' ? 'wait' : 'pointer', fontFamily: 'inherit',
      }}
    >
      {label}
    </button>
  );
}
