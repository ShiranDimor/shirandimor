'use client';

// הזמנות לערוץ הווטסאפ במנות של 30 (שירן 16.12.2026). ווטסאפ: שירן שולחת בעצמה מהטלפון (ערוץ ← הזמנה ←
// בוחרים אנשי קשר). כאן: מי במנה הנוכחית (לפי האלף-בית, כמו בטלפון), וכפתור "שלחתי את המנה" שמסמן גם במאנדיי.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';

type Row = { batch: number; pos: number; name: string; phone: string; monday_group: string | null; sent_at: string | null };

// שירן 17.12: כפתור SMS רגיל / ווטסאפ ליד כל שם - פותח את ההודעה בטלפון עם נוסח קבוע, והיא שולחת בעצמה.
const TEXT_KEY = 'channel_invite_text';
const DEFAULT_TEXT = 'היי {שם}, מה שלומך? 😊\nזאת שירן דימור "מדברים עסקאות" בשוק ההון\n\nפתחתי ערוץ ווטסאפ - שם אני משתפת עדכונים קצרים מהשוק, עסקאות ולייבים.\n\nמוזמנים להצטרף:\nhttps://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21\n\nובערוץ לוחצים על הפעמון 🔔 כדי לקבל התראות';
const firstName = (n: string) => (n || '').trim().split(/\s+/)[0] || '';
const fill = (t: string, r: Row) => t.replace(/\{שם\}/g, firstName(r.name)).replace(/ ,/g, ',');
const intl = (p: string) => { const d = (p || '').replace(/\D/g, ''); return d.startsWith('972') ? d : d.startsWith('0') ? `972${d.slice(1)}` : d; };
const smsHref = (r: Row, t: string) => `sms:+${intl(r.phone)}?&body=${encodeURIComponent(fill(t, r))}`;
const waHref = (r: Row, t: string) => `https://wa.me/${intl(r.phone)}?text=${encodeURIComponent(fill(t, r))}`;

async function auth() { const { data: { session } } = await supabase.auth.getSession(); return { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' }; }

export default function ChannelInvitesPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [showSent, setShowSent] = useState<number | null>(null); // באיזו מנה להציג גם את מי שכבר נשלח
  const [last, setLast] = useState<Row | null>(null); // הסימון האחרון - לביטול מהיר

  async function load(syncIfEmpty = true) {
    const r = await fetch('/api/admin/channel-invites', { headers: await auth(), cache: 'no-store' }).then((x) => x.json()).catch(() => null);
    const list: Row[] = r?.rows || [];
    if (!list.length && syncIfEmpty) { await sync(); return; }
    setRows(list);
  }
  async function sync() {
    setBusy('sync'); setMsg('מושכים את הרשימה ממאנדיי… (עד דקה)');
    const r = await fetch('/api/admin/channel-invites', { method: 'POST', headers: await auth(), body: JSON.stringify({ action: 'sync' }) }).then((x) => x.json()).catch(() => null);
    setBusy(''); setMsg(r?.error ? `לא הצליח: ${r.error}` : r?.added ? `נוספו ${r.added} אנשי קשר חדשים מהמאנדיי` : 'הרשימה מעודכנת');
    await load(false);
  }
  async function mark(batch: number, undo = false) {
    setBusy(`b${batch}`);
    const r = await fetch('/api/admin/channel-invites', { method: 'POST', headers: await auth(), body: JSON.stringify({ action: 'mark', batch, undo }) }).then((x) => x.json()).catch(() => null);
    setBusy('');
    setMsg(r?.error ? `לא נשמר: ${r.error}` : undo ? `מנה ${batch} סומנה כלא נשלחה` : `✓ מנה ${batch} סומנה כנשלחה (${r?.synced ?? 0} עודכנו במאנדיי)`);
    await load(false);
  }
  async function toggleOne(r: Row) {
    const undo = !!r.sent_at;
    setLast(undo ? null : r);
    setRows((cur) => (cur || []).map((x) => (x.pos === r.pos ? { ...x, sent_at: undo ? null : new Date().toISOString() } : x)));
    await fetch('/api/admin/channel-invites', { method: 'POST', headers: await auth(), body: JSON.stringify({ action: 'one', pos: r.pos, undo }) }).catch(() => null);
  }
  const [text, setText] = useState(DEFAULT_TEXT);
  const [editText, setEditText] = useState(false);
  const [textMsg, setTextMsg] = useState('');
  async function saveText() {
    const { error } = await supabase.from('admin_kv').upsert({ key: TEXT_KEY, value: text, updated_at: new Date().toISOString() });
    setTextMsg(error ? `לא נשמר: ${error.message}` : '✓ הנוסח נשמר');
    if (!error) setEditText(false);
  }
  // לחיצה על SMS / ווטסאפ = נפתחת הודעה מוכנה, והשורה מסומנת כנשלחה (טעות? "ביטול")
  function openMsg(e: React.MouseEvent, r: Row) { e.stopPropagation(); if (!r.sent_at) toggleOne(r); }
  useEffect(() => {
    load();
    supabase.from('admin_kv').select('value').eq('key', TEXT_KEY).maybeSingle().then(({ data }) => { if (data?.value) setText(data.value); });
  }, []);

  const batches = useMemo(() => {
    const m = new Map<number, Row[]>();
    for (const r of rows || []) { if (!m.has(r.batch)) m.set(r.batch, []); m.get(r.batch)!.push(r); }
    return Array.from(m.entries()).sort((a, b) => a[0] - b[0]);
  }, [rows]);
  const sentBatches = batches.filter(([, rs]) => rs.every((r) => r.sent_at)).length;
  const next = batches.find(([, rs]) => !rs.every((r) => r.sent_at))?.[0] ?? null;
  const sentPeople = (rows || []).filter((r) => r.sent_at).length;
  const hits = q.trim().length >= 2 ? (rows || []).filter((r) => r.name.includes(q.trim()) || r.phone.includes(q.replace(/\D/g, '') || '@@')) : [];

  const card: React.CSSProperties = { background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 18, padding: 18, marginBottom: 14 };
  const btn = (primary: boolean): React.CSSProperties => ({ background: primary ? ceo.accent : 'transparent', color: primary ? '#fff' : ceo.textSecondary, border: primary ? 'none' : `1px solid ${ceo.border}`, borderRadius: 999, padding: '10px 18px', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' });

  // שירן 16.12: מי שכבר נשלח לא מופיע יותר ברשימה (רק בחיפוש, או בלחיצה על "להציג")
  const pending = (b: number, rs: Row[]) => {
    const sent = rs.filter((r) => r.sent_at).length;
    return (
      <>
        {list(showSent === b ? rs : rs.filter((r) => !r.sent_at))}
        {sent > 0 && (
          <button onClick={() => setShowSent(showSent === b ? null : b)} style={{ ...btn(false), padding: '6px 12px', fontSize: 12.5, marginTop: 8 }}>
            {showSent === b ? 'להסתיר את מי שנשלח' : `✓ ${sent} כבר נשלחו - להציג`}
          </button>
        )}
      </>
    );
  };

  const list = (rs: Row[]) => (
    <div style={{ display: 'grid', gap: 4, marginTop: 10 }}>
      {rs.map((r) => (
        <div key={r.pos} onClick={() => toggleOne(r)} title="לחיצה - שלחתי לו / ביטול" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 14, padding: '7px 10px', borderRadius: 10, cursor: 'pointer', background: r.sent_at ? ceo.successBg : ceo.surfaceRaised, color: r.sent_at ? ceo.textTertiary : 'inherit' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ width: 20, height: 20, borderRadius: 6, border: `1.5px solid ${r.sent_at ? ceo.success : ceo.borderStrong}`, background: r.sent_at ? ceo.success : 'transparent', color: '#fff', fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>{r.sent_at ? '✓' : ''}</span><span><b>{r.name}</b> <span style={{ color: ceo.textTertiary }}>(מאנדיי)</span></span></span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <span style={{ color: ceo.textTertiary, fontSize: 12.5 }}>{r.monday_group} · <span dir="ltr">{r.phone}</span></span>
            <a href={smsHref(r, text)} onClick={(e) => openMsg(e, r)} style={{ background: ceo.accent, color: '#fff', borderRadius: 999, padding: '5px 12px', fontSize: 12.5, fontWeight: 700, textDecoration: 'none' }}>💬 SMS</a>
            <a href={waHref(r, text)} target="_blank" rel="noreferrer" onClick={(e) => openMsg(e, r)} style={{ background: '#25D366', color: '#fff', borderRadius: 999, padding: '5px 12px', fontSize: 12.5, fontWeight: 700, textDecoration: 'none' }}>ווטסאפ</a>
          </span>
        </div>
      ))}
    </div>
  );

  return (
    <CeoShell title="הזמנות לערוץ" subtitle="מנות של 30, לפי האלף-בית כמו אנשי הקשר בטלפון">
      <div style={{ maxWidth: 820 }}>
        <div style={{ ...card, background: ceo.accentSoft, lineHeight: 1.8, fontSize: 14.5 }}>
          <b>אפשר לסמן כל אחד בנפרד:</b> לוחצים על שם = שלחתי לו, והוא יורד מהרשימה (טעות? &quot;ביטול&quot; למעלה). או בסוף המנה - &quot;✓ שלחתי את המנה&quot; מסמן את כולם.<br /><b>איך שולחים מנה:</b> בווטסאפ ← הערוץ ← שלוש הנקודות ← <b>הזמנה לערוץ</b> ← מסמנים את 30 השמות של המנה (כולם מסתיימים ב&quot;(מאנדיי)&quot;) ← שליחה. אחר כך לוחצים כאן <b>&quot;✓ שלחתי את המנה&quot;</b> - וזה מסומן גם במאנדיי (עמודה &quot;הוזמן לערוץ&quot;).
        </div>

        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 15, fontWeight: 800 }}>💬 הנוסח שנפתח בכפתורי SMS / ווטסאפ</div>
            {!editText && <button onClick={() => { setEditText(true); setTextMsg(''); }} style={{ ...btn(false), padding: '6px 14px', fontSize: 13 }}>עריכה</button>}
          </div>
          {editText ? (
            <>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} style={{ width: '100%', marginTop: 10, padding: '10px 14px', borderRadius: 12, border: `1px solid ${ceo.border}`, fontFamily: 'inherit', fontSize: 14, lineHeight: 1.6, boxSizing: 'border-box' }} />
              <div style={{ fontSize: 12.5, color: ceo.textTertiary, marginTop: 4 }}>{'{שם}'} מתחלף בשם הפרטי של כל אחד</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button onClick={saveText} style={btn(true)}>שמירה</button>
                <button onClick={() => setText(DEFAULT_TEXT)} style={btn(false)}>לנוסח המקורי</button>
              </div>
            </>
          ) : (
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.7, marginTop: 8, color: ceo.textSecondary }}>{text}</div>
          )}
          {textMsg && <div style={{ fontSize: 13.5, color: ceo.success, marginTop: 8 }}>{textMsg}</div>}
          <div style={{ fontSize: 12.5, color: ceo.textTertiary, marginTop: 8 }}>לחיצה על הכפתור ליד שם פותחת הודעה מוכנה בטלפון - שולחים בעצמך, והשם מסומן כנשלח. הכי טוב מהנייד.</div>
        </div>

        {!rows ? <div style={card}>{msg || 'טוענים…'}</div> : (
          <>
            <div style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 17, fontWeight: 800 }}>{sentBatches} מתוך {batches.length} מנות נשלחו</div>
                <div style={{ fontSize: 13.5, color: ceo.textSecondary }}>{sentPeople} מתוך {rows.length} אנשים</div>
              </div>
              <div style={{ height: 8, background: ceo.borderSoft, borderRadius: 99, marginTop: 10, overflow: 'hidden' }}>
                <div style={{ width: `${rows.length ? (sentPeople / rows.length) * 100 : 0}%`, height: '100%', background: 'linear-gradient(90deg,#FF2D78,#FF6A3D)', borderRadius: 99 }} />
              </div>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש שם או נייד - לבדוק אם מישהו כבר קיבל" style={{ width: '100%', marginTop: 12, padding: '10px 14px', borderRadius: 12, border: `1px solid ${ceo.border}`, fontFamily: 'inherit', fontSize: 14 }} />
              {q.trim().length >= 2 && (hits.length ? list(hits.slice(0, 20)) : <div style={{ fontSize: 13.5, color: ceo.textTertiary, marginTop: 8 }}>לא נמצא ברשימה</div>)}
              {msg && <div style={{ fontSize: 13.5, color: ceo.success, marginTop: 10 }}>{msg}</div>}
              {last && <div style={{ fontSize: 13.5, marginTop: 10, color: ceo.textSecondary }}>✓ <b>{last.name}</b> סומן כנשלח <button onClick={() => { const r = (rows || []).find((x) => x.pos === last.pos); if (r) toggleOne(r); setLast(null); }} style={{ ...btn(false), padding: '3px 10px', fontSize: 12.5, marginInlineStart: 6 }}>ביטול</button></div>}
            </div>

            {next !== null && (
              <div style={{ ...card, border: `2px solid ${ceo.accent}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div><span style={{ background: ceo.accent, color: '#fff', borderRadius: 999, padding: '2px 10px', fontSize: 12.5, marginInlineEnd: 8 }}>המנה הבאה</span><b style={{ fontSize: 17 }}>מנה {next}</b></div>
                  <button disabled={!!busy} onClick={() => mark(next)} style={btn(true)}>{busy === `b${next}` ? 'מסמנים…' : '✓ שלחתי לכל המנה'}</button>
                </div>
                <div style={{ fontSize: 13, color: ceo.textSecondary, marginTop: 6 }}>נשארו <b>{batches.find(([b]) => b === next)?.[1].filter((r) => !r.sent_at).length}</b> · מ-<b>{batches.find(([b]) => b === next)?.[1].find((r) => !r.sent_at)?.name}</b> עד <b>{batches.find(([b]) => b === next)?.[1].slice(-1)[0]?.name}</b></div>
                {pending(next, batches.find(([b]) => b === next)?.[1] || [])}
              </div>
            )}

            <div style={card}>
              <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 8 }}>כל המנות</div>
              <div style={{ display: 'grid', gap: 6 }}>
                {batches.map(([b, rs]) => {
                  const done = rs.every((r) => r.sent_at);
                  return (
                    <div key={b} style={{ border: `1px solid ${ceo.borderSoft}`, borderRadius: 12, padding: '8px 12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, cursor: 'pointer' }} onClick={() => setOpen(open === b ? null : b)}>
                        <span style={{ fontSize: 14 }}><b style={{ color: done ? ceo.success : 'inherit' }}>{done ? '✓ ' : ''}מנה {b}</b> <span style={{ color: ceo.textTertiary, fontSize: 12.5 }}>· {rs[0]?.name} - {rs[rs.length - 1]?.name} · {rs.length}</span></span>
                        <span style={{ fontSize: 12.5, color: ceo.textTertiary }}>{open === b ? '▲' : '▼'}</span>
                      </div>
                      {open === b && (
                        <>
                          {pending(b, rs)}
                          <div style={{ marginTop: 8 }}>
                            {done ? <button disabled={!!busy} onClick={() => mark(b, true)} style={btn(false)}>לבטל סימון</button> : <button disabled={!!busy} onClick={() => mark(b)} style={btn(true)}>✓ שלחתי את המנה</button>}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button disabled={!!busy} onClick={sync} style={btn(false)}>{busy === 'sync' ? 'מושכים…' : 'להוסיף חדשים מהמאנדיי'}</button>
                <Link href="/admin/channel" style={{ ...btn(false), textDecoration: 'none' }}>לעמוד הערוץ</Link>
              </div>
            </div>
          </>
        )}
      </div>
    </CeoShell>
  );
}
