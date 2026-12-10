'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

// שיחות עם דור שמחכות לשירן - מרוכז בלוח במקום רק במייל של הערב (שירן 10.12).
// לכל שיחה: מי, מה קרה בשיחה, ופתיח מוצע לווטסאפ (wa.me - היא שולחת בעצמה), ו"✓ טיפלתי"
type Conv = { id: string; contact_name: string | null; contact_phone: string | null; contact_email: string | null; user_type: string | null; summary: string; last_message_at: string };
const TYPE: Record<string, string> = { member_active: 'מנוי', lead_new: 'ליד חדש', updates_group: 'מהקבוצה', unknown: 'לא מזוהה' };

function split(summary: string) {
  const m = summary.split(/פתיח מוצע:\s*/);
  const what = (m[0] || '').replace(/^\s*1?\.?\s*מה קרה בשיחה:\s*/, '').trim();
  const opener = (m[1] || '').trim();
  return { what, opener };
}
const wa = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, '').replace(/^0/, '972')}?text=${encodeURIComponent(text)}`;
const ago = (iso: string) => {
  const h = Math.round((Date.now() - new Date(iso).getTime()) / 3600e3);
  return h < 1 ? 'עכשיו' : h < 24 ? `לפני ${h === 1 ? 'שעה' : `${h} שעות`}` : `לפני ${Math.round(h / 24) === 1 ? 'יום' : `${Math.round(h / 24)} ימים`}`;
};

export default function DorFollowups() {
  const [list, setList] = useState<Conv[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  async function token() { const { data: { session } } = await supabase.auth.getSession(); return session?.access_token || ''; }
  useEffect(() => {
    (async () => {
      const r = await fetch('/api/admin/dor-followups', { headers: { Authorization: `Bearer ${await token()}` }, cache: 'no-store' });
      if (r.ok) setList((await r.json()).conversations);
    })();
  }, []);

  async function handled(id: string) {
    setList((l) => (l || []).filter((c) => c.id !== id));
    await fetch('/api/admin/dor-followups', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ id }) });
  }

  if (!list || !list.length) return null;
  return (
    <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, marginBottom: 16, overflow: 'hidden' }}>
      <div style={{ padding: '14px 16px 8px' }}>
        <div style={{ fontSize: 16, fontWeight: 800 }}>💬 דיברו עם דור ({list.length})</div>
        <div style={{ fontSize: 12.5, color: ceo.textSecondary }}>מה קרה בשיחה ופתיח מוכן לווטסאפ. אחרי שכתבת - "✓ טיפלתי" והשיחה יורדת מכאן.</div>
      </div>
      {list.map((c) => {
        const { what, opener } = split(c.summary);
        const isOpen = open === c.id;
        return (
          <div key={c.id} style={{ padding: '10px 16px', borderTop: `1px solid ${ceo.borderSoft}` }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
              <b style={{ fontSize: 14.5 }}>{c.contact_name || 'ללא שם'}</b>
              <span style={{ fontSize: 12, color: ceo.textTertiary }}>{TYPE[c.user_type || 'unknown'] || ''} · {ago(c.last_message_at)}</span>
            </div>
            <div onClick={() => setOpen(isOpen ? null : c.id)} style={{ fontSize: 13, color: ceo.textSecondary, marginTop: 3, cursor: 'pointer', ...(isOpen ? {} : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' as const, overflow: 'hidden' }) }}>{what}</div>
            {isOpen && opener && <div style={{ fontSize: 13, marginTop: 6, background: ceo.surfaceRaised, borderRadius: 8, padding: '8px 10px', whiteSpace: 'pre-wrap' }}>{opener}</div>}
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              {c.contact_phone
                ? <a href={wa(c.contact_phone, opener || `היי ${(c.contact_name || '').split(' ')[0]}, מה שלומך?`)} target="_blank" rel="noopener noreferrer" style={{ background: '#25D366', color: '#fff', borderRadius: 999, padding: '6px 14px', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>ווטסאפ עם הפתיח</a>
                : <span style={{ fontSize: 12.5, color: ceo.textTertiary, alignSelf: 'center' }}>{c.contact_email ? `אין טלפון - מייל: ${c.contact_email}` : 'לא השאיר פרטים'}</span>}
              {!isOpen && <button onClick={() => setOpen(c.id)} style={{ background: 'none', border: `1px solid ${ceo.border}`, borderRadius: 999, padding: '5px 12px', fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit', color: ceo.textSecondary }}>לקרוא הכול</button>}
              <button onClick={() => handled(c.id)} style={{ background: 'none', border: `1px solid ${ceo.border}`, borderRadius: 999, padding: '5px 12px', fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit', color: ceo.textSecondary }}>✓ טיפלתי</button>
              <a href="/admin/support-bot/conversations" style={{ fontSize: 12.5, color: ceo.accent, alignSelf: 'center', textDecoration: 'none' }}>השיחה המלאה</a>
            </div>
          </div>
        );
      })}
    </div>
  );
}
