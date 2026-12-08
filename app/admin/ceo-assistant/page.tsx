'use client';

import { useState, useRef, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { ceo } from '@/lib/ceoTheme';
import { logActivity } from '@/lib/ceoActivityLog';

type Proposal = {
  kind: 'task' | 'project' | 'decision' | 'idea';
  title: string;
  description?: string;
  business_area_name?: string;
  owner_name?: string;
  priority?: string;
  due_at?: string;
  status?: 'pending' | 'approved' | 'rejected';
};
type Msg = { role: 'user' | 'assistant'; content: string; proposals?: Proposal[] };

const KIND_LABELS: Record<Proposal['kind'], string> = { task: 'משימה', project: 'פרויקט', decision: 'החלטה', idea: 'רעיון' };

const SUGGESTIONS = [
  'מה מצב העסק כרגע?',
  'מה חמשת הדברים שהכי דורשים את תשומת לבי היום?',
  'אילו פרויקטים נמצאים בסיכון?',
  'אילו אוטומציות נכשלו או לא רצו לאחרונה?',
  'מה ממתין לאישור שלי?',
  'תציעי לי משימה למה שחשוב לטפל בו עכשיו',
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
        const proposals: Proposal[] = Array.isArray(data.proposals) ? data.proposals.map((p: Proposal) => ({ ...p, status: 'pending' as const })) : [];
        setMessages((prev) => [...prev, { role: 'assistant', content: data.reply, proposals: proposals.length ? proposals : undefined }]);
      }
    } catch (e) {
      setError('שגיאה בפנייה לעוזרת');
    }
    setSending(false);
  }

  async function approveProposal(msgIndex: number, propIndex: number) {
    const proposal = (messages[msgIndex].proposals || [])[propIndex];
    if (!proposal) return;

    let businessAreaId: string | null = null;
    if (proposal.business_area_name) {
      const { data: area } = await supabase.from('business_areas').select('id').ilike('name', proposal.business_area_name).maybeSingle();
      businessAreaId = area?.id || null;
    }

    let result;
    if (proposal.kind === 'task') {
      // נכנס ל"לעשות היום" בדף הבית (ceo_tasks) - הרשימה שהיא באמת עובדת ממנה
      result = await supabase.from('ceo_tasks').insert({
        title: proposal.title, note: proposal.description || null, dept: (proposal as any).dept || 'כללי',
        due_date: proposal.due_at || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }), source: 'assistant',
      }).select('id').single();
    } else if (proposal.kind === 'project') {
      result = await supabase.from('projects').insert({
        name: proposal.title, description: proposal.description || null, business_area_id: businessAreaId,
        owner_name: proposal.owner_name || 'שירן דימור', due_at: proposal.due_at ? new Date(proposal.due_at).toISOString() : null,
      }).select('id').single();
    } else if (proposal.kind === 'decision') {
      result = await supabase.from('decisions').insert({
        title: proposal.title, description: proposal.description || null, business_area_id: businessAreaId, requested_by: 'עוזרת המנכ"לית (הצעה שאושרה)',
      }).select('id').single();
    } else {
      result = await supabase.from('ideas').insert({
        title: proposal.title, description: proposal.description || null, owner_name: proposal.owner_name || null,
      }).select('id').single();
    }

    if (result.error) { setError('שגיאה בביצוע ההצעה: ' + result.error.message); return; }
    if (result.data) logActivity(`אישור הצעת העוזרת - יצירת ${KIND_LABELS[proposal.kind]}`, proposal.kind, result.data.id, { title: proposal.title });

    setMessages((prev) => prev.map((m, i) => i !== msgIndex ? m : {
      ...m,
      proposals: (m.proposals || []).map((p, j) => j === propIndex ? { ...p, status: 'approved' as const } : p),
    }));
  }

  function rejectProposal(msgIndex: number, propIndex: number) {
    setMessages((prev) => prev.map((m, i) => i !== msgIndex ? m : {
      ...m,
      proposals: (m.proposals || []).map((p, j) => j === propIndex ? { ...p, status: 'rejected' as const } : p),
    }));
  }

  return (
    <CeoShell title='העוזרת הניהולית שלי' subtitle='שאלי בשפה טבעית - התשובות מבוססות רק על הנתונים האמיתיים במערכת, ולפעמים היא תציע פעולה קונקרטית (כמו יצירת משימה) שאת מאשרת או דוחה'>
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

              {(m.proposals || []).map((p, j) => (
                <div key={j} style={{ marginTop: '8px', background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: '11px', padding: '12px 14px' }}>
                  <div style={{ fontSize: '10.5px', fontWeight: 700, color: ceo.info, marginBottom: '4px' }}>הצעת פעולה - {KIND_LABELS[p.kind]}</div>
                  <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '2px' }}>{p.title}</div>
                  {p.description && <div style={{ fontSize: '12px', color: ceo.textSecondary, marginBottom: '4px' }}>{p.description}</div>}
                  <div style={{ fontSize: '11px', color: ceo.textTertiary, marginBottom: '8px' }}>
                    {[p.business_area_name, p.owner_name, p.due_at].filter(Boolean).join(' · ') || null}
                  </div>
                  {p.status === 'pending' && (
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button onClick={() => approveProposal(i, j)} style={{ padding: '6px 14px', borderRadius: '7px', border: 'none', background: ceo.success, color: '#fff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>אישור וביצוע</button>
                      <button onClick={() => rejectProposal(i, j)} style={{ padding: '6px 14px', borderRadius: '7px', border: `1px solid ${ceo.border}`, background: ceo.surface, color: ceo.textPrimary, fontSize: '12px', cursor: 'pointer' }}>דחייה</button>
                    </div>
                  )}
                  {p.status === 'approved' && <div style={{ fontSize: '12px', color: ceo.success, fontWeight: 700 }}>✓ אושר ונוצר במערכת</div>}
                  {p.status === 'rejected' && <div style={{ fontSize: '12px', color: ceo.textTertiary }}>נדחה</div>}
                </div>
              ))}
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
            style={{ flex: 1, padding: '11px 14px', borderRadius: '9px', border: `1px solid ${ceo.border}`, fontSize: '13.5px', fontFamily: 'inherit', background: ceo.surfaceRaised, color: ceo.textPrimary }}
          />
          <button onClick={() => send()} disabled={sending || !input.trim()} style={{ padding: '11px 20px', borderRadius: '9px', border: 'none', background: ceo.accent, color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}>
            שליחה
          </button>
        </div>
      </div>
    </CeoShell>
  );
}
