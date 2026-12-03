'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo } from '@/lib/ceoTheme';
import { RETENTION_TEMPLATES, type RetentionKind } from '@/lib/retentionTemplates';

// סוכן השימור (3.12) - שלב ראשון: שירן רואה ובודקת על עצמה את ההודעות שמנויים יקבלו
export default function RetentionPage() {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  async function sendTest(kind: RetentionKind) {
    setBusy(kind); setMsg('');
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/admin/retention/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify({ kind }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok || !j.ok) { setMsg(`השליחה נכשלה: ${j.error || 'שגיאה'}`); return; }
    setMsg(j.pushed
      ? 'נשלח אלייך: התראה לטלפון, והודעה אישית שמופיעה בעמוד הבית של האתר (shirandimor.com).'
      : 'ההודעה מופיעה בעמוד הבית של האתר. התראה לא יצאה - כנראה שההתראות לא מופעלות במכשיר הזה.');
  }

  return (
    <CeoShell title="סוכן השימור" subtitle="ההודעות האישיות שמנויים יקבלו - אפשר לשלוח ניסיון אלייך ולראות בדיוק איך זה נראה אצלם">
      {msg && <div style={{ background: ceo.successBg, color: ceo.success, borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 13.5 }}>{msg}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
        {(Object.keys(RETENTION_TEMPLATES) as RetentionKind[]).map((k) => {
          const t = RETENTION_TEMPLATES[k];
          return (
            <div key={k} style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 12, color: ceo.accent, fontWeight: 600, marginBottom: 6 }}>{t.label}</div>
              <div style={{ fontSize: 12, color: ceo.textTertiary, marginBottom: 4 }}>ההתראה לטלפון:</div>
              <div style={{ fontSize: 13, color: ceo.textPrimary, background: ceo.surfaceRaised, borderRadius: 8, padding: '8px 10px', marginBottom: 10 }}><b>{t.title}</b><br />{t.push}</div>
              <div style={{ fontSize: 12, color: ceo.textTertiary, marginBottom: 4 }}>ההודעה באתר:</div>
              <div style={{ fontSize: 13, color: ceo.textSecondary, lineHeight: 1.6, whiteSpace: 'pre-line', flex: 1, marginBottom: 10 }}>{t.body}</div>
              <div style={{ fontSize: 12, color: ceo.textTertiary, marginBottom: 12 }}>כפתור: {t.ctaLabel}</div>
              <button type="button" onClick={() => sendTest(k)} disabled={busy !== null}
                style={{ background: ceo.accent, color: '#fff', border: 'none', borderRadius: 999, padding: '9px 14px', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                {busy === k ? 'שולחים…' : 'לשלוח ניסיון אליי'}
              </button>
            </div>
          );
        })}
      </div>
    </CeoShell>
  );
}
