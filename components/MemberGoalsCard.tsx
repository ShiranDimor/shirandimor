'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { hasActiveEntitlement } from '@/lib/entitlement';
import { GOAL_OPTIONS } from '@/lib/memberGoals';

// "מה הכי חשוב לך בקהילה?" (שירן 3.12) - נשאל פעם אחת, בחירה מרובה. לפי זה סוכן השימור יודע
// מה נחשב "תקין" אצל כל מנוי (מי שבא רק בשביל העסקאות לא צריך להגיע ללייבים כדי להיות בסדר)


export default function MemberGoalsCard() {
  const [uid, setUid] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [done, setDone] = useState<'no' | 'thanks' | 'hidden'>('hidden');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const { data: profile } = await supabase.from('profiles').select('role, subscription_status, subscription_paid_until').eq('id', session.user.id).maybeSingle();
        if (!hasActiveEntitlement(profile) || profile?.role === 'admin') return;
        const { data: pref } = await supabase.from('member_preferences').select('answered_at, dismissed_at').eq('user_id', session.user.id).maybeSingle();
        // "לא עכשיו" - שואלים שוב רק אחרי 14 יום
        if (pref?.answered_at || (pref?.dismissed_at && Date.now() - new Date(pref.dismissed_at).getTime() < 14 * 864e5)) return;
        setUid(session.user.id);
        setDone('no');
      } catch { /* לא קריטי */ }
    })();
  }, []);

  if (done === 'hidden' || !uid) return null;

  async function save(dismiss: boolean) {
    if (!uid) return;
    setSaving(true);
    const now = new Date().toISOString();
    await supabase.from('member_preferences').upsert(dismiss
      ? { user_id: uid, dismissed_at: now, updated_at: now }
      : { user_id: uid, goals: picked, answered_at: now, updated_at: now });
    setSaving(false);
    setDone(dismiss ? 'hidden' : 'thanks');
    if (!dismiss) setTimeout(() => setDone('hidden'), 4000);
  }

  const box: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', borderRadius: '18px', padding: '16px', margin: '14px 0' };

  if (done === 'thanks') {
    return <div style={{ ...box, textAlign: 'center', fontSize: '14px', color: 'var(--text-secondary)' }}>תודה! ככה אני יודעת מה לשים לך בראש ✓</div>;
  }

  return (
    <div style={box}>
      <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginBottom: '2px' }}>שאלה אחת משירן</div>
      <div style={{ fontSize: '16px', fontWeight: 600, marginBottom: '4px' }}>מה הכי חשוב לך בקהילה?</div>
      <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '12px' }}>אפשר לבחור כמה. אין תשובה נכונה - זה עוזר לי להתאים לך את מה שחשוב.</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
        {GOAL_OPTIONS.map((o) => {
          const on = picked.includes(o.key);
          return (
            <button key={o.key} type="button" onClick={() => setPicked(on ? picked.filter((k) => k !== o.key) : [...picked, o.key])}
              style={{ textAlign: 'right', padding: '10px 12px', borderRadius: '12px', fontSize: '13.5px', cursor: 'pointer', fontFamily: 'inherit',
                background: on ? 'var(--lavender-bg)' : 'var(--bg-surface-raised)', color: 'var(--text-primary)',
                border: `1px solid ${on ? 'var(--lavender)' : 'var(--border-hairline-strong)'}` }}>
              {on ? '✓ ' : ''}{o.label}
            </button>
          );
        })}
      </div>
      <button type="button" disabled={!picked.length || saving} onClick={() => save(false)}
        style={{ display: 'block', width: '100%', background: picked.length ? 'var(--grad-brand)' : 'var(--border-hairline-strong)', color: '#1A181C', fontWeight: 700, fontSize: '14px', borderRadius: '999px', padding: '10px', border: 'none', cursor: picked.length ? 'pointer' : 'default', fontFamily: 'inherit' }}>
        {saving ? 'שומרים…' : 'שליחה'}
      </button>
      <button type="button" onClick={() => save(true)} style={{ display: 'block', margin: '8px auto 0', background: 'none', border: 'none', color: 'var(--text-tertiary)', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' }}>לא עכשיו</button>
    </div>
  );
}
