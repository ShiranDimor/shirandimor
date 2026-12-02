'use client';

import { useState, useRef, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo } from '@/lib/ceoTheme';

type Msg = { role: 'user' | 'assistant'; content: string };

const SUGGESTIONS = [
  'מה מצב העסק כרגע?',
  'מה חמשת הדברים שהכי דורשים את תשומת לבי היום?',
  'אילו פרויקטים נמצאים בסיכון?',
  'אילו אוטומציות נכשלו או לא רצו לאחרונה?',
  'מה ממתין לאישור שלי?',
];

export default function CeoAssistantPage() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [notConnected, setNotConnected] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  async function send(text?: string) {
    const content = (text ?? input).trim();
    if (!content || sending) return;
    setError('');
    const next = [...messages, { role: 'user' as const, content }];
    setMessages(next);
    setInput('');
    setSending(true);

    const { data: { session } } = await supabase.auth.getSession();
    try {
      const res = await fetch('/api/admin/ceo-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ messages: next }),
      });
      const data = await res.json();
      if (res.status === 503) {
        setNotConnected(true);
      } else if (!res.ok) {
        setError(data.error || 'שגיאה בפנייה לעוזרת');
      } else {
        setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
      }
    } catch (e) {
      setError('שגיאה בפנייה לעוזרת');
    }
    setSending(false);
  }

  return (
    <CeoShell title='העוזרת הניהולית שלי' subtitle='שאלי בשפה טבעית, התשובות מבוססות רק על הנתונים האמיתיים במערכת'>
      {notConnected && (
        <div style={{ background: ceo.warningBg, border: `1px solid ${ceo.warning}44`, color: ceo.warning, borderRadius: '10px', padding: '14px 16px', fontSize: '13px', fontWeight: 600, marginBottom: '18px' }}>
          העוזרת עדיין לא מחוברת בפועל (חסר חיבור API בשרת) - זהו הממשק המוכן לחיבור, אבל אין כרגע תשובות אמיתיות.
        </div>
      )}

      <div style={{ background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '14px', display: 'flex', flexDirection: 'column', height: '62vh', minHeight: '420px' }}>
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {messages.length === 0 && (
            <div>
              <p style={{ fontSize: '13px', color: ceo.textTertiary, marginBottom: '12px' }}>אפשר להתחיל משאלה כזו:</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} style={{ textAlign: 'right', padding: '10px 14px', borderRadius: '9px', border: `1px solid ${ceo.border}`, background: ceo.bg, fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit' }}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} style={{ alignSelf: m.role === 'user' ? 'flex-start' : 'flex-end', maxWidth: '80%' }}>
              <div style={{
                background: m.role === 'user' ? ceo.bg : ceo.accentSoft,
                border: `1px solid ${m.role === 'user' ? ceo.border : ceo.accent}33`,
                borderRadius: '12px', padding: '11px 15px', fontSize: '13.5px', lineHeight: 1.7, whiteSpace: 'pre-line',
              }}>
                {m.content}
              </div>
            </div>
          ))}
          {sending && <div style={{ alignSelf: 'flex-end', fontSize: '12.5px', color: ceo.textTertiary }}>העוזרת חושבת...</div>}
          {error && <div style={{ fontSize: '12.5px', color: ceo.danger }}>{error}</div>}
          <div ref={bottomRef} />
        </div>

        <div style={{ borderTop: `1px solid ${ceo.borderSoft}`, padding: '14px 16px', display: 'flex', gap: '10px' }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
            placeholder="שאלי משהו על העסק..."
            style={{ flex: 1, padding: '11px 14px', borderRadius: '9px', border: `1px solid ${ceo.border}`, fontSize: '13.5px', fontFamily: 'inherit' }}
          />
          <button onClick={() => send()} disabled={sending || !input.trim()} style={{ padding: '11px 20px', borderRadius: '9px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}>
            שליחה
          </button>
        </div>
      </div>
    </CeoShell>
  );
}
