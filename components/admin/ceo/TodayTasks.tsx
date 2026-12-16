'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

// "לעשות היום" בכרטיס הבוקר (שירן 6.12: "לא ברור מה לעשות עכשיו", "דברים חשובים מתפספסים").
// המשימות שלה (ceo_tasks) שהיום או באיחור - כל אחת עם "✓ בוצע", ומשימות "לדבר עם..." עם כפתור
// שפותח ווטסאפ עם נוסח מוכן (קישור wa.me בהערה - היא שולחת בעצמה, שום דבר לא נשלח אוטומטית)
type Task = { id: number; title: string; note: string | null; due_date: string | null; urgent: boolean };

const WA_RE = /https:\/\/wa\.me\/\S+/;

async function token() {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token || '';
}

export default function TodayTasks() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  async function load() {
    const res = await fetch('/api/admin/tasks', { headers: { Authorization: `Bearer ${await token()}` } }).catch(() => null);
    if (!res || !res.ok) { setTasks([]); return; }
    const j = await res.json();
    setTasks(j.tasks || []);
  }
  useEffect(() => { load(); }, []);

  async function done(id: number) {
    setBusy(id);
    await fetch('/api/admin/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ done: id }) }).catch(() => null);
    setBusy(null);
    load();
  }

  // שירן 16.12: "שלחתי כמה פעמים ואין לי מה לשלוח עוד" - סוגר ומוסיף לרשימה שסוכן השימור לא מציע שוב
  async function noMore(t: Task) {
    setBusy(t.id);
    const name = t.title.replace(/^לדבר עם\s+/, '').trim();
    const { data: kv } = await supabase.from('admin_kv').select('value').eq('key', 'retention-skip').maybeSingle();
    let list: string[] = [];
    try { list = JSON.parse(kv?.value || '[]'); } catch { /* */ }
    if (!list.includes(name)) list.push(name);
    await supabase.from('admin_kv').upsert({ key: 'retention-skip', value: JSON.stringify(list), updated_at: new Date().toISOString() });
    await done(t.id);
  }

  if (!tasks) return null;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const now = tasks.filter((t) => t.urgent || (t.due_date && t.due_date <= today));
  const later = tasks.length - now.length;

  return (
    <div>
      <div style={{ fontSize: '12px', fontWeight: 700, color: ceo.textSecondary, marginBottom: '8px' }}>לעשות היום</div>
      {now.length === 0 ? (
        <div style={{ fontSize: '13.5px', color: ceo.textSecondary }}>✓ אין היום משימות שמחכות לך</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {now.map((t) => {
            const wa = t.note?.match(WA_RE)?.[0];
            // קישור לדף (למשל רשימת הסווינג) - כפתור "לפתוח" במקום טקסט ארוך
            const link = t.note?.match(/https:\/\/claude\.ai\/artifact\/\S+|https:\/\/(?:www\.)?shirandimor\.com\/\S+/)?.[0];
            const note = (t.note || '').replace(WA_RE, '').replace(link || '\u0000', '').split('\n').map((l) => l.replace(/לשלוח בווטסאפ[^:]*:\s*$/, '').trim()).filter(Boolean).slice(0, 2).join(' · ');
            const late = t.due_date && t.due_date < today;
            return (
              <div key={t.id} style={{ background: ceo.surfaceRaised, borderRadius: '10px', padding: '10px 12px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <div style={{ fontSize: '13.5px', fontWeight: 700 }}>
                    {t.urgent && <span style={{ color: ceo.danger }}>דחוף · </span>}{t.title}
                    {late && <span style={{ fontSize: '11.5px', fontWeight: 600, color: ceo.danger }}> · באיחור</span>}
                  </div>
                  {note && <div style={{ fontSize: '12.5px', color: ceo.textSecondary, marginTop: '2px', lineHeight: 1.5 }}>{note}</div>}
                </div>
                {link && !wa && (
                  <a href={link} target="_blank" rel="noopener noreferrer" style={{ background: ceo.accent, color: '#fff', borderRadius: 999, padding: '6px 14px', fontSize: '12.5px', fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                    לפתוח ←
                  </a>
                )}
                {wa && (
                  <a href={wa} target="_blank" rel="noopener noreferrer" style={{ background: '#25D366', color: '#fff', borderRadius: 999, padding: '6px 14px', fontSize: '12.5px', fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                    ווטסאפ עם נוסח מוכן
                  </a>
                )}
                <button type="button" disabled={busy === t.id} onClick={() => done(t.id)} style={{ border: `1px solid ${ceo.border}`, background: ceo.surface, color: ceo.textPrimary, borderRadius: 999, padding: '6px 14px', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                  {busy === t.id ? '...' : '✓ בוצע'}
                </button>
                {t.title.startsWith('לדבר עם ') && (
                  <button type="button" disabled={busy === t.id} onClick={() => noMore(t)} style={{ border: 'none', background: 'transparent', color: ceo.textTertiary, padding: '6px 6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', textDecoration: 'underline' }}>
                    לא להציע שוב
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {later > 0 && (
        <Link href="/admin/projects" style={{ display: 'inline-block', marginTop: '8px', fontSize: '12px', fontWeight: 600, color: ceo.accent, textDecoration: 'none' }}>
          ועוד {later} {later === 1 ? 'משימה' : 'משימות'} לימים הבאים ←
        </Link>
      )}
    </div>
  );
}
