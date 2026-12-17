'use client';

// "מנויי ₪1 - אחד אחד" (שירן 17.12: "לבדוק ולהבין אחד אחד כל מנוי שנרשם ב-1 ש"ח - מה עשה, לאן נכנס, באיזה שלב,
// וכל נתון חשוב... לעבור על הכל בבוקר עם אפשרות לטיפול והבנה").
// מנוי אחד על המסך בכל פעם: איפה הוא בחודש, מה עשה ומה לא, מה האתר כבר שלח לו, שאלות לדור - ומה לעשות עכשיו.
// ווטסאפ: רק wa.me עם נוסח מוכן, היא שולחת בעצמה. שום דבר לא נשלח מכאן.
import { useEffect, useMemo, useState } from 'react';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { ceo } from '@/lib/ceoTheme';
import { message, type M } from '@/components/admin/TrialWatch';

type D = {
  email: string | null; termsAt: string | null; lessons: number; portfolio: number; liveJoins: number; liveRegs: number;
  pushReceived14: number; pushClicks: number; dorCount: number; dorLast: { at: string; text: string }[]; cancelRequested: string | null;
};

const he = (d: string) => new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Jerusalem' });
const heT = (d: string) => new Date(d).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });

// שלב במסע: מה הדבר הבא שהיה צריך לקרות אצלו
function stage(m: M, d?: D): { n: number; label: string } {
  if (m.neverLoggedIn) return { n: 0, label: 'עוד לא נכנס לאתר' };
  if (!m.pushOk) return { n: 1, label: 'נכנס, אבל בלי התראות' };
  if (m.pathPassed === 0 && (d?.lessons || 0) === 0) return { n: 2, label: 'מקבל התראות, עוד לא התחיל ללמוד' };
  if (m.pathPassed < m.pathTotal) return { n: 3, label: `באמצע מסלול הסוחר (${m.pathPassed}/${m.pathTotal})` };
  return { n: 4, label: 'סיים את מסלול הסוחר' };
}
const STAGES = ['נכנס לאתר', 'התראות', 'התחיל ללמוד', 'מסלול הסוחר', 'סיים'];

export default function TrialsPage() {
  const [all, setList] = useState<M[] | null>(null);
  const [det, setDet] = useState<Record<string, D>>({});
  // 17.12 (שירן): מי שברשימת "ביטולים" ביומן - אין מה לדבר איתו עד יום לפני החיוב (אז היא בודקת אם אפשר לשמר)
  // 17.12 (שירן): "אם סימנתי ששלחתי - שלא ימשיך להופיע, ככה אדע מה עוד נשאר". מי שכתבת לו ב-3 הימים האחרונים יורד מהרשימה
  const handled = (x: M) => !!x.lastShiran && Date.now() - new Date(x.lastShiran).getTime() < 3 * 864e5;
  const waitingCancel = (x: M) => {
    if (!det[x.id]?.cancelRequested) return false;
    const today = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })).getTime();
    return Math.round((new Date(x.chargeOn).getTime() - today) / 864e5) > 1;
  };
  // 17.12 (שירן): "המטרה לא לדבר עם כל המנויים סתם - רק עם מי שיכול לבטל". ברירת מחדל: רק מי שבסיכון.
  // מי שבסדר (ירוק) או שסומן "הכל תקין" - מוסתר, עם כפתור להציג.
  const [showAll, setShowAll] = useState(false);
  const list = useMemo(() => (all === null ? null : showAll ? all : all.filter((x) => !x.okMarked && !x.snoozeUntil && x.level !== 'green' && !waitingCancel(x) && !handled(x))), [all, showAll, det]);
  const calmCount = all ? all.filter((x) => x.okMarked || x.snoozeUntil || x.level === 'green' || waitingCancel(x) || handled(x)).length : 0;
  const [err, setErr] = useState('');
  const [i, setI] = useState(0);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function tok() { const { data: { session } } = await supabase.auth.getSession(); return session?.access_token || ''; }
  useEffect(() => {
    (async () => {
      const t = await tok();
      const r = await fetch('/api/admin/trial-watch', { headers: { Authorization: `Bearer ${t}` }, cache: 'no-store' }).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      if (!r?.ok) { setErr(j?.error || 'לא הצלחנו לטעון את המנויים'); setList([]); return; }
      const ms: M[] = (j.members || []).sort((a: M, b: M) => a.daysLeft - b.daysLeft);
      setList(ms);
      if (ms.length) {
        const r2 = await fetch(`/api/admin/trial-details?ids=${ms.map((m) => m.id).join(',')}`, { headers: { Authorization: `Bearer ${t}` }, cache: 'no-store' }).catch(() => null);
        const j2 = r2 ? await r2.json().catch(() => null) : null;
        if (j2?.details) setDet(j2.details);
      }
    })();
  }, []);

  const m = list?.[i];
  const d = m ? det[m.id] : undefined;
  const st = useMemo(() => (m ? stage(m, d) : null), [m, d]);

  async function post(body: object) {
    setBusy(true);
    const r = await fetch('/api/admin/trial-watch', { method: 'POST', headers: { Authorization: `Bearer ${await tok()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    return !!r?.ok;
  }

  const dot = (l: M['level']) => (l === 'red' ? ceo.danger : l === 'orange' ? ceo.warning : ceo.success);
  const card: React.CSSProperties = { background: ceo.surface, border: `1px solid ${ceo.border}`, borderRadius: 24, padding: 22, marginBottom: 14 };
  const h: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: ceo.textTertiary, margin: '0 0 10px' };
  const btn = (bg: string, color: string, border = 'transparent'): React.CSSProperties => ({ background: bg, color, border: `1px solid ${border}`, borderRadius: 999, padding: '10px 18px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 });

  const stat = (n: number | string, label: string, good?: boolean) => (
    <div style={{ background: ceo.surfaceRaised, borderRadius: 16, padding: '12px 14px', minWidth: 0 }}>
      <div style={{ fontSize: 24, fontWeight: 800, color: good === false ? ceo.danger : ceo.textPrimary, lineHeight: 1.1 }}>{n}</div>
      <div style={{ fontSize: 12.5, color: ceo.textSecondary, marginTop: 4 }}>{label}</div>
    </div>
  );

  return (
    <CeoShell title="מנויי ₪1 - אחד אחד">
      <div style={{ maxWidth: 760, margin: '0 auto' }}>
        {err && <div style={{ ...card, color: ceo.danger }}>{err}</div>}
        {list === null && <div style={{ ...card, color: ceo.textTertiary }}>טוען…</div>}
        {all && !all.length && !err && <div style={{ ...card, color: ceo.textTertiary }}>אין כרגע מנויים בחודש ה-₪1</div>}
        {all && all.length > 0 && list && !list.length && !showAll && <div style={{ ...card, color: ceo.textSecondary, fontSize: 16 }}>אין עכשיו אף מנוי ₪1 שבסיכון לבטל - אין עם מי לדבר 🎉</div>}
        {all && calmCount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 14, color: ceo.textSecondary, margin: '0 4px 12px' }}>
            <span>{showAll ? `מוצגים כל ${all.length} המנויים` : `מוצגים רק מי שבסיכון לבטל (${list?.length || 0}). עוד ${calmCount} כבר טופלו או בסדר - אין צורך לדבר איתם עכשיו`}</span>
            <button type="button" onClick={() => { setShowAll((v) => !v); setI(0); }} style={{ background: 'transparent', border: `1px solid ${ceo.border}`, borderRadius: 999, padding: '6px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', color: ceo.textPrimary }}>{showAll ? 'רק מי שבסיכון' : 'להציג את כולם'}</button>
          </div>
        )}

        {list && list.length > 0 && (
          <>
            {/* כל המנויים בשורה - לחיצה קופצת אליו. הסדר: מי שהחיוב שלו הכי קרוב */}
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '2px 2px 12px', marginBottom: 4 }}>
              {list.map((x, k) => (
                <button key={x.id} type="button" onClick={() => setI(k)} style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 7, borderRadius: 999, padding: '8px 14px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', background: k === i ? ceo.textPrimary : ceo.surface, color: k === i ? '#fff' : ceo.textPrimary, border: `1px solid ${k === i ? ceo.textPrimary : ceo.border}` }}>
                  <span style={{ width: 9, height: 9, borderRadius: 5, background: dot(x.level) }} />
                  {x.firstName || x.name}
                  {done[x.id] && <span style={{ opacity: 0.7 }}>✓</span>}
                </button>
              ))}
            </div>

            {m && (
              <>
                {/* ראש הכרטיס */}
                <div style={{ ...card, background: ceo.textPrimary, color: '#fff', border: 'none' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: 13, opacity: 0.65 }}>{i + 1} מתוך {list.length}</div>
                      <div style={{ fontSize: 28, fontWeight: 800, marginTop: 2 }}>{m.name}</div>
                      <div style={{ fontSize: 14, opacity: 0.75, marginTop: 4 }}>{d?.email || ''}</div>
                    </div>
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontSize: 13, opacity: 0.65 }}>יום {m.dayN} מתוך 30</div>
                      <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>חיוב ראשון: {he(m.chargeOn)}{(() => { const dd = Math.round((new Date(new Date(m.chargeOn).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })).getTime() - new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })).getTime()) / 864e5); return dd <= 0 ? ' (היום)' : dd === 1 ? ' (מחר)' : ` (עוד ${dd} ימים)`; })()}</div>
                    </div>
                  </div>
                  <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.15)', marginTop: 16, overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, (m.dayN / 30) * 100)}%`, height: '100%', background: 'linear-gradient(90deg,#FF3E8C,#FFB347)' }} />
                  </div>
                  {d?.cancelRequested && <div style={{ marginTop: 14, background: 'rgba(255,62,140,0.18)', borderRadius: 12, padding: '10px 14px', fontSize: 14 }}>ברשימת הביטולים ביומן ({he(d.cancelRequested)}) - יום לפני תקפוץ לך משימת שיחת שימור</div>}
                </div>

                {/* איפה הוא במסע */}
                {st && (
                  <div style={card}>
                    <p style={h}>איפה הוא עכשיו</p>
                    <div style={{ fontSize: 19, fontWeight: 800, marginBottom: 14 }}>{st.label}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 6 }}>
                      {STAGES.map((s, k) => (
                        <div key={s} style={{ textAlign: 'center' }}>
                          <div style={{ height: 8, borderRadius: 4, background: k < st.n + (st.n === 4 ? 1 : 0) ? ceo.success : k === st.n ? ceo.warning : ceo.neutralBg }} />
                          <div style={{ fontSize: 11.5, color: ceo.textSecondary, marginTop: 6 }}>{s}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* מה עשה - במספרים */}
                <div style={card}>
                  <p style={h}>מה עשה עד עכשיו</p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8 }}>
                    {stat(m.neverLoggedIn ? 'אף פעם' : m.notSeenDays === 0 || m.notSeenDays === null ? 'היום' : `לפני ${m.notSeenDays} ימים`, 'נכנס לאתר לאחרונה', m.neverLoggedIn || (m.notSeenDays ?? 0) >= 7 ? false : undefined)}
                    {stat(`${m.pathPassed}/${m.pathTotal}`, 'תחנות במסלול הסוחר', m.pathPassed === 0 ? false : undefined)}
                    {stat(d ? d.lessons : '…', 'צפיות בשיעורים')}
                    {stat(d ? d.portfolio : '…', 'כניסות לתיק העסקאות')}
                    {stat(m.pushOk ? (d ? d.pushReceived14 : '…') : 'כבויות', m.pushOk ? 'התראות שהגיעו (14 ימים)' : 'התראות', m.pushOk ? undefined : false)}
                    {stat(d ? d.pushClicks : '…', 'לחיצות על התראות')}
                    {stat(d ? d.liveRegs : '…', 'הרשמות למפגש חי')}
                    {stat(d ? d.dorCount : '…', 'שאלות לדור')}
                  </div>
                  <div style={{ fontSize: 13, color: ceo.textSecondary, marginTop: 12 }}>
                    {d?.termsAt ? `אישר את התקנון ב-${heT(d.termsAt)}` : 'עוד לא אישר את התקנון באתר'}
                    {m.goals.length > 0 && <> · סימן שחשוב לו: {m.goals.join(', ')}</>}
                  </div>
                </div>

                {/* מה חסר / מה טוב */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 14 }}>
                  <div style={{ ...card, background: ceo.successBg, border: 'none' }}>
                    <p style={{ ...h, color: ceo.success }}>מה כן קורה</p>
                    {m.good.length ? m.good.map((g) => <div key={g} style={{ fontSize: 15, padding: '3px 0' }}>{g}</div>) : <div style={{ fontSize: 15, color: ceo.textSecondary }}>עוד כלום</div>}
                  </div>
                  <div style={{ ...card, background: m.missing.length ? ceo.dangerBg : ceo.surface, border: 'none' }}>
                    <p style={{ ...h, color: ceo.danger }}>מה חסר</p>
                    {m.missing.length ? m.missing.map((g) => <div key={g} style={{ fontSize: 15, padding: '3px 0' }}>{g}</div>) : <div style={{ fontSize: 15, color: ceo.textSecondary }}>שום דבר מהותי</div>}
                  </div>
                </div>

                {/* שאלות לדור */}
                {d && d.dorLast.length > 0 && (
                  <div style={card}>
                    <p style={h}>מה שאל את דור</p>
                    {d.dorLast.map((q) => (
                      <div key={q.at} style={{ background: ceo.surfaceRaised, borderRadius: 14, padding: '10px 14px', marginBottom: 8, fontSize: 14.5 }}>
                        <div style={{ fontSize: 12, color: ceo.textTertiary, marginBottom: 3 }}>{heT(q.at)}</div>
                        {q.text}
                      </div>
                    ))}
                  </div>
                )}

                {/* היסטוריה */}
                <div style={card}>
                  <p style={h}>מה כבר קיבל ממך ומהאתר</p>
                  {m.events.length ? m.events.slice(0, 8).map((e, k) => (
                    <div key={k} style={{ display: 'flex', gap: 10, padding: '7px 0', borderTop: k ? `1px solid ${ceo.borderSoft}` : 'none', fontSize: 14.5 }}>
                      <span style={{ color: ceo.textTertiary, minWidth: 44 }}>{he(e.at)}</span>
                      <span style={{ color: e.who === 'shiran' ? ceo.accent : ceo.textPrimary }}>{e.text}</span>
                    </div>
                  )) : <div style={{ fontSize: 14.5, color: ceo.textSecondary }}>עוד לא נשלח לו כלום</div>}
                </div>

                {/* מה לעשות */}
                <div style={{ ...card, border: `2px solid ${m.needsShiran ? ceo.accent : ceo.border}` }}>
                  <p style={{ ...h, color: m.needsShiran ? ceo.accent : ceo.textTertiary }}>{m.needsShiran ? 'מה לעשות עכשיו' : 'מה לעשות'}</p>
                  <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>{m.why}</div>
                  <textarea value={edit[m.id] ?? message(m)} onChange={(e) => setEdit((x) => ({ ...x, [m.id]: e.target.value }))} rows={9} style={{ width: '100%', boxSizing: 'border-box', borderRadius: 16, border: `1px solid ${ceo.border}`, padding: 14, fontSize: 14.5, lineHeight: 1.6, fontFamily: 'inherit', background: ceo.surfaceRaised, resize: 'vertical' }} />
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                    <a href={`https://wa.me/${m.phone}?text=${encodeURIComponent(edit[m.id] ?? message(m))}`} target="_blank" rel="noreferrer" style={btn('#25D366', '#fff')}>ווטסאפ עם הנוסח</a>
                    <button type="button" disabled={busy} onClick={async () => { if (await post({ id: m.id })) { setDone((x) => ({ ...x, [m.id]: 'נשלח - סומן' })); setList((l) => (l || []).map((x) => (x.id === m.id ? { ...x, lastShiran: new Date().toISOString(), needsShiran: false } : x))); if (!showAll) setI((k) => Math.max(0, Math.min(k, (list?.length || 1) - 2))); } }} style={btn(ceo.surface, ceo.textPrimary, ceo.borderStrong)}>✓ שלחתי</button>
                  </div>
                  <div style={{ marginTop: 16 }}>
                    <input value={note[m.id] ?? m.note ?? ''} onChange={(e) => setNote((x) => ({ ...x, [m.id]: e.target.value }))} placeholder="הערה שלך עליו (נשמרת לפעם הבאה)" style={{ width: '100%', boxSizing: 'border-box', borderRadius: 999, border: `1px solid ${ceo.border}`, padding: '10px 16px', fontSize: 14, fontFamily: 'inherit' }} />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      <button type="button" disabled={busy} onClick={async () => { if (await post({ id: m.id, action: 'note', note: note[m.id] ?? m.note ?? '', snoozeDays: null })) setDone((x) => ({ ...x, [m.id]: 'ההערה נשמרה' })); }} style={btn('transparent', ceo.textSecondary, ceo.border)}>שמירת הערה</button>
                      <button type="button" disabled={busy} onClick={async () => { if (await post({ id: m.id, action: 'note', note: note[m.id] ?? m.note ?? '', snoozeDays: 3 })) { const until = new Date(Date.now() + 3 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); setDone((x) => ({ ...x, [m.id]: 'לא יקפוץ לך 3 ימים' })); setList((l) => (l || []).map((x) => (x.id === m.id ? { ...x, snoozeUntil: until, needsShiran: false } : x))); if (!showAll) setI((k) => Math.max(0, Math.min(k, (list?.length || 1) - 2))); } }} style={btn('transparent', ceo.textSecondary, ceo.border)}>לא לטפל 3 ימים</button>
                      <button type="button" disabled={busy} onClick={async () => { const ok = !m.okMarked; if (await post({ id: m.id, action: ok ? 'ok' : 'unok' })) { setList((l) => (l || []).map((x) => (x.id === m.id ? { ...x, okMarked: ok, needsShiran: ok ? false : x.needsShiran } : x))); setDone((x) => ({ ...x, [m.id]: ok ? 'סומן תקין - לא יקפוץ לך' : 'הסימון בוטל' })); if (ok && !showAll) setI((k) => Math.max(0, Math.min(k, (list?.length || 1) - 2))); } }} style={btn(m.okMarked ? 'transparent' : ceo.success, m.okMarked ? ceo.textSecondary : '#fff', m.okMarked ? ceo.border : 'transparent')}>{m.okMarked ? 'לבטל "הכל תקין"' : '✓ הכל תקין - אין מה לדבר איתו'}</button>
                      <button type="button" disabled={busy} onClick={async () => { if (await post({ id: m.id, action: 'hide' })) { setList((l) => (l || []).filter((x) => x.id !== m.id)); setI((k) => Math.max(0, Math.min(k, (list?.length || 1) - 2))); } }} style={btn('transparent', ceo.danger, ceo.border)}>ביטל - להוריד מהרשימה</button>
                    </div>
                    {done[m.id] && <div style={{ fontSize: 13.5, color: ceo.success, marginTop: 8 }}>✓ {done[m.id]}</div>}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, margin: '4px 0 40px' }}>
                  <button type="button" disabled={i === 0} onClick={() => setI(i - 1)} style={{ ...btn('transparent', ceo.textSecondary, ceo.border), opacity: i === 0 ? 0.4 : 1 }}>הקודם</button>
                  <button type="button" disabled={i >= list.length - 1} onClick={() => setI(i + 1)} style={{ ...btn(ceo.textPrimary, '#fff'), opacity: i >= list.length - 1 ? 0.4 : 1 }}>הבא</button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </CeoShell>
  );
}
