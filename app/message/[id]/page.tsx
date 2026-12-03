'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import SiteHeader from '@/components/SiteHeader';

// עמוד ההודעה האישית משירן - לכאן מובילה ההתראה (שירן 3.12: "לחצתי ולא הוביל לשום מקום").
// כל מנוי רואה רק הודעות שנשלחו אליו (RLS)
type Msg = { id: number; title: string; body: string; cta_label: string | null; cta_url: string | null; seen_at: string | null };

export default function MessagePage() {
  const params = useParams();
  const id = Number(typeof params.id === 'string' ? params.id : '');
  const [msg, setMsg] = useState<Msg | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || !id) { setState('missing'); return; }
      const { data } = await supabase.from('member_messages').select('id, title, body, cta_label, cta_url, seen_at').eq('id', id).maybeSingle();
      if (!data) { setState('missing'); return; }
      setMsg(data as Msg); setState('ok');
      if (!data.seen_at) await supabase.from('member_messages').update({ seen_at: new Date().toISOString() }).eq('id', id);
    })();
  }, [id]);

  const external = !!msg?.cta_url && /^https:\/\//.test(msg.cta_url);
  const safeUrl = msg?.cta_url && (external || msg.cta_url.startsWith('/')) ? msg.cta_url : null;

  return (
    <div className="wrap">
      <SiteHeader />
      {state === 'loading' && <p style={{ textAlign: 'center', color: 'var(--text-tertiary)', marginTop: 40 }}>טוענים…</p>}
      {state === 'missing' && (
        <div style={{ textAlign: 'center', marginTop: 40 }}>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 14 }}>ההודעה לא נמצאה. אולי צריך להתחבר לאתר קודם.</p>
          <Link href="/" className="btn-primary" style={{ textDecoration: 'none' }}>לעמוד הבית</Link>
        </div>
      )}
      {msg && (
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', borderRadius: '18px', padding: '20px', margin: '20px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
            <img src="/shiran-photo.jpg" alt="" style={{ width: '44px', height: '44px', borderRadius: '50%', objectFit: 'cover' }} />
            <div>
              <div style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}>הודעה אישית משירן</div>
              <div style={{ fontSize: '18px', fontWeight: 600 }}>{msg.title}</div>
            </div>
          </div>
          <p style={{ fontSize: '15px', color: 'var(--text-secondary)', lineHeight: 1.7, whiteSpace: 'pre-line', marginBottom: '18px' }}>{msg.body}</p>
          {safeUrl && msg.cta_label && (
            <a href={safeUrl} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}
              onClick={() => { supabase.from('member_messages').update({ clicked_at: new Date().toISOString() }).eq('id', msg.id).then(() => {}); }}
              style={{ display: 'block', textAlign: 'center', background: 'var(--grad-brand)', color: '#1A181C', fontWeight: 700, fontSize: '15px', borderRadius: '999px', padding: '12px', textDecoration: 'none', marginBottom: '10px' }}>
              {msg.cta_label}
            </a>
          )}
          <Link href="/" style={{ display: 'block', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '13px' }}>לעמוד הבית</Link>
        </div>
      )}
    </div>
  );
}
