'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// הודעה אישית משירן בעמוד הבית (סוכן השימור). מוצגת ההודעה האחרונה שעוד לא נסגרה
type Msg = { id: number; title: string; body: string; cta_label: string | null; cta_url: string | null; seen_at: string | null };

export default function MemberMessageCard() {
  const [msg, setMsg] = useState<Msg | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const { data } = await supabase.from('member_messages').select('id, title, body, cta_label, cta_url, seen_at')
          .eq('user_id', session.user.id).is('dismissed_at', null).gt('created_at', new Date(Date.now() - 14 * 864e5).toISOString())
          .order('created_at', { ascending: false }).limit(1).maybeSingle();
        if (!data) return;
        setMsg(data as Msg);
        if (!data.seen_at) await supabase.from('member_messages').update({ seen_at: new Date().toISOString() }).eq('id', data.id);
      } catch { /* לא קריטי */ }
    })();
  }, []);

  if (!msg) return null;

  async function close() {
    if (!msg) return;
    setMsg(null);
    await supabase.from('member_messages').update({ dismissed_at: new Date().toISOString() }).eq('id', msg.id);
  }
  async function click() {
    if (!msg) return;
    await supabase.from('member_messages').update({ clicked_at: new Date().toISOString() }).eq('id', msg.id);
  }

  const external = !!msg.cta_url && /^https:\/\//.test(msg.cta_url);
  const safeUrl = msg.cta_url && (external || msg.cta_url.startsWith('/')) ? msg.cta_url : null;

  return (
    <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', borderRadius: '18px', padding: '16px', margin: '14px 0', position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
        <img src="/shiran-photo.jpg" alt="" style={{ width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover' }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>הודעה אישית משירן</div>
          <div style={{ fontSize: '15px', fontWeight: 600 }}>{msg.title}</div>
        </div>
        <button type="button" onClick={close} aria-label="סגירה" style={{ background: 'none', border: 'none', color: 'var(--text-tertiary)', fontSize: '18px', cursor: 'pointer' }}>×</button>
      </div>
      <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: 1.65, whiteSpace: 'pre-line', marginBottom: safeUrl ? '12px' : 0 }}>{msg.body}</p>
      {safeUrl && msg.cta_label && (
        <a href={safeUrl} onClick={click} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}
          style={{ display: 'block', textAlign: 'center', background: 'var(--grad-brand)', color: '#1A181C', fontWeight: 700, fontSize: '14px', borderRadius: '999px', padding: '10px', textDecoration: 'none' }}>
          {msg.cta_label}
        </a>
      )}
    </div>
  );
}
