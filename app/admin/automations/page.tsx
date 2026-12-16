'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import CeoShell from '@/components/admin/ceo/CeoShell';
import { supabase } from '@/lib/supabase';
import { FormattedText } from '@/lib/formatText';

type AutomationRule = {
  key: string;
  name: string;
  schedule_label: string;
  enabled: boolean;
  auto_publish: boolean;
  last_run_at: string | null;
  is_sequence_step?: boolean;
  sequence_key?: string | null;
  step_index?: number | null;
};

const SEQUENCE_NAMES: Record<string, string> = {
  'welcome-subscriber': 'רצף קליטה - מנוי חדש',
  'nurture-push-no-sub': 'רצף טיפוח - הפעיל התראות בלי מנוי',
  'winback-ex-member': 'רצף החזרה - מנוי שעזב',
};

type AutomationDetail = {
  templated: boolean;
  marketDigest?: boolean;
  title_template?: string;
  content_template?: string;
  customized?: boolean;
  placeholders?: Record<string, string>;
  preview?: { title: string; content: string; usedSample: boolean } | null;
};

function formatDateTime(iso: string | null) {
  if (!iso) return 'עוד לא רץ';
  return new Date(iso).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function AdminAutomationsPage() {
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userEmail, setUserEmail] = useState('');

  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [togglingKey, setTogglingKey] = useState('');

  // פרטי כל אוטומציה נטענים רק כשפותחים אותה
  const [details, setDetails] = useState<Record<string, AutomationDetail>>({});
  const [editingKey, setEditingKey] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [busy, setBusy] = useState(''); // "<key>:<פעולה>"

  useEffect(() => {
    checkAdmin();
  }, []);

  async function authHeader() {
    const { data: { session } } = await supabase.auth.getSession();
    return { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' };
  }

  async function checkAdmin() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setChecking(false); return; }

    setUserEmail(user.email || '');
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    setIsAdmin(profile?.role === 'admin');
    setChecking(false);
    if (profile?.role === 'admin') loadRules();
  }

  async function loadRules() {
    setLoading(true);
    const res = await fetch('/api/admin/automations', { headers: await authHeader() });
    if (res.ok) {
      const data = await res.json();
      setRules(data.rules || []);
    }
    setLoading(false);
  }

  async function toggleRule(key: string, enabled: boolean) {
    setTogglingKey(key);
    const res = await fetch(`/api/admin/automations/${key}`, { method: 'PATCH', headers: await authHeader(), body: JSON.stringify({ enabled }) });
    setTogglingKey('');
    if (res.ok) {
      const data = await res.json();
      setRules((prev) => prev.map((r) => (r.key === key ? data.rule : r)));
    }
  }

  // ניסיון - דילוג מלא על אישור ידני: האוטומציה מתפרסמת ונשלחת לכולם מיד ברגע שהיא רצה
  // בזמן שלה, בלי לעבור דרך לוח המודעות בכלל. כבוי כברירת מחדל לכל אוטומציה
  async function toggleAutoPublish(key: string, autoPublish: boolean) {
    if (autoPublish && !window.confirm('מעכשיו ההודעות של האוטומציה הזו יתפרסמו וישלחו לכולם אוטומטית בזמן שלהן - בלי שתצטרכי לאשר. להמשיך?')) return;
    setTogglingKey(`${key}:auto`);
    const res = await fetch(`/api/admin/automations/${key}`, { method: 'PATCH', headers: await authHeader(), body: JSON.stringify({ auto_publish: autoPublish }) });
    setTogglingKey('');
    if (res.ok) {
      const data = await res.json();
      setRules((prev) => prev.map((r) => (r.key === key ? data.rule : r)));
    }
  }

  async function loadDetail(key: string) {
    const res = await fetch(`/api/admin/automations/${key}`, { headers: await authHeader() });
    if (res.ok) {
      const data = await res.json();
      setDetails((prev) => ({ ...prev, [key]: data }));
    } else {
      setDetails((prev) => ({ ...prev, [key]: { templated: false } }));
    }
  }

  function startEdit(key: string) {
    const d = details[key];
    setEditingKey(key);
    setEditTitle(d?.title_template || '');
    setEditContent(d?.content_template || '');
  }

  async function saveTemplate(key: string, reset = false) {
    if (reset && !window.confirm('לחזור לנוסח המקורי? הנוסח הערוך יימחק.')) return;
    setBusy(`${key}:save`);
    const body = reset ? { title_template: null, content_template: null } : { title_template: editTitle, content_template: editContent };
    const res = await fetch(`/api/admin/automations/${key}`, { method: 'PATCH', headers: await authHeader(), body: JSON.stringify(body) });
    setBusy('');
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      window.alert(`השמירה נכשלה: ${data.error || 'שגיאה לא ידועה'}`);
      return;
    }
    setEditingKey('');
    await loadDetail(key);
  }

  async function testToSelf(key: string) {
    setBusy(`${key}:test`);
    const res = await fetch(`/api/admin/automations/${key}/test`, { method: 'POST', headers: await authHeader() });
    const data = await res.json().catch(() => ({}));
    setBusy('');

    if (!res.ok) { window.alert(`השליחה נכשלה: ${data.error || 'שגיאה בשרת'}`); return; }
    if (data.configured === false) { window.alert('התראות פוש לא מוגדרות בשרת - צריך לפנות למפתח'); return; }
    if (data.attempted === 0) { window.alert('אין לך מכשיר רשום לקבלת התראות - יש להפעיל התראות דרך הכפתור בעמוד הבית'); return; }
    if (data.sent > 0) {
      window.alert(`נשלחה בהצלחה ל-${data.sent} מכשיר/ים 🎉${data.usedSample ? '\n(עם נתוני דוגמה - כרגע אין נתונים אמיתיים להודעה הזו)' : ''}`);
      return;
    }
    window.alert(data.removedStale > 0
      ? 'המכשיר שהיה רשום אצלך כבר לא תקף (הוסר) - יש להפעיל התראות מחדש בעמוד הבית'
      : 'השליחה נכשלה בפועל - יש לבדוק שההתראות עדיין מופעלות אצלך במכשיר');
  }

  // מריץ את יצירת הטיוטה, ואם כבר נוצרה טיוטה לאותה אוטומציה היום (409) - שואל בנפרד אם
  // ליצור בכל זאת עוד אחת (force) לפני שמוותרים. בדיוק המקרה שקרה בפועל עם "הלייבים שלנו
  // השבוע": לחיצה כפולה (או קרון + לחיצה ידנית) יצרה שתי טיוטות כמעט זהות שאושרו בנפרד
  async function runCreateDraft(key: string, headers: Record<string, string>) {
    let res = await fetch(`/api/admin/automations/${key}/run`, { method: 'POST', headers, body: JSON.stringify({}) });
    let data = await res.json().catch(() => ({}));
    if (res.status === 409) {
      if (!window.confirm(data.message || 'כבר נוצרה טיוטה היום לאוטומציה הזו - ליצור בכל זאת עוד אחת?')) {
        return { ok: false, cancelled: true };
      }
      res = await fetch(`/api/admin/automations/${key}/run`, { method: 'POST', headers, body: JSON.stringify({ force: true }) });
      data = await res.json().catch(() => ({}));
    }
    return { ok: res.ok, data };
  }

  async function runNow(key: string) {
    if (!window.confirm('ליצור עכשיו טיוטה בלוח המודעות עם הנוסח הזה? (שום דבר לא מתפרסם ולא נשלח - רק טיוטה לאישור)')) return;
    setBusy(`${key}:run`);
    const { ok, cancelled, data } = await runCreateDraft(key, await authHeader());
    setBusy('');
    if (cancelled) return;
    if (!ok) { window.alert(data?.error === 'already_today' ? data.message : (data?.error || 'שגיאה ביצירת הטיוטה')); return; }
    if (window.confirm('הטיוטה נוצרה בלוח המודעות ✅\nלעבור ללוח המודעות כדי לאשר ולפרסם?')) {
      window.location.href = '/admin/announcements';
    }
  }

  // יצירה + פרסום + שליחת התראה לכולם, הכל בלחיצה אחת - בלי לעבור דרך לוח המודעות. את הנוסח
  // כבר רואים כאן בתצוגה המקדימה לפני הלחיצה, אז זה עדיין אישור מודע - רק בלי שני מסכים נפרדים
  async function runNowAndSend(key: string) {
    if (!window.confirm('ליצור את ההודעה, לפרסם אותה בלוח המודעות ולשלוח התראה לכולם - עכשיו, סופית?')) return;
    setBusy(`${key}:runsend`);
    const headers = await authHeader();

    const { ok: runOk, cancelled, data: runData } = await runCreateDraft(key, headers);
    if (cancelled) { setBusy(''); return; }
    if (!runOk) { setBusy(''); window.alert(runData?.error === 'already_today' ? runData.message : (runData?.error || 'שגיאה ביצירת הטיוטה')); return; }

    const publishRes = await fetch(`/api/admin/announcements/${runData.id}`, { method: 'PATCH', headers, body: JSON.stringify({ published: true }) });
    if (!publishRes.ok) { setBusy(''); window.alert('הטיוטה נוצרה אבל הפרסום נכשל - אפשר לאשר ידנית בלוח המודעות'); return; }

    const notifyRes = await fetch(`/api/admin/announcements/${runData.id}/notify`, { method: 'POST', headers });
    const notifyData = await notifyRes.json().catch(() => ({}));
    setBusy('');
    if (!notifyRes.ok) { window.alert('ההודעה פורסמה אבל שליחת ההתראה נכשלה - אפשר לשלוח ידנית בלוח המודעות'); return; }

    window.alert(`פורסם ונשלח ✅\nנשלח בפועל ל-${notifyData.sent} מכשירים${notifyData.failed ? ` (${notifyData.failed} נכשלו)` : ''}`);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    window.location.href = '/';
  }

  if (checking) {
    return <div className="wrap"><p style={{ padding: '40px', textAlign: 'center' }}>בודקים הרשאות...</p></div>;
  }

  if (!userEmail) {
    return (
      <div className="wrap">
        <header>
          <a href="/" className="brand">מסחר <span>אחראי</span> במניות</a>
          <a href="/" className="nav-link">בית</a>
        </header>
        <p style={{ padding: '40px 0', textAlign: 'center' }}>צריך להתחבר קודם. <a href="/login" style={{ color: 'var(--teal)' }}>כניסה</a></p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="wrap">
        <header>
          <a href="/" className="brand">מסחר <span>אחראי</span> במניות</a>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <a href="/" className="nav-link">בית</a>
            <button onClick={handleLogout} className="nav-link" style={{ background: 'none', border: 'none', cursor: 'pointer', font: 'inherit', padding: 0 }}>התנתקות</button>
          </div>
        </header>
        <p style={{ padding: '40px 0', textAlign: 'center' }}>אין הרשאת ניהול לחשבון המחובר ({userEmail})</p>
      </div>
    );
  }

  const broadcastRules = rules.filter((r) => !r.is_sequence_step);
  const sequenceGroups: [string, AutomationRule[]][] = Object.entries(
    rules
      .filter((r) => r.is_sequence_step && r.sequence_key)
      .reduce<Record<string, AutomationRule[]>>((acc, r) => {
        const k = r.sequence_key as string;
        (acc[k] = acc[k] || []).push(r);
        return acc;
      }, {})
  ).map(([k, list]) => [k, list.sort((a, b) => (a.step_index || 0) - (b.step_index || 0))]);

  function renderRuleCard(rule: AutomationRule, showBroadcastActions: boolean) {
    const d = details[rule.key];
    const editing = editingKey === rule.key;
    return (
      <details
        key={rule.key}
        className="section-collapse"
        onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !details[rule.key]) loadDetail(rule.key); }}
      >
        <summary>
          <div>
            <div style={{ fontSize: '13.5px', fontWeight: 700 }}>{rule.name}</div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '2px' }}>
              {rule.schedule_label} · רץ לאחרונה: {formatDateTime(rule.last_run_at)}
              {d?.customized && <span style={{ color: 'var(--lavender)' }}> · ✏️ נוסח ערוך</span>}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); }} style={{ display: 'flex', gap: '6px' }}>
              {showBroadcastActions && (
                <button
                  className="btn-outline"
                  style={{ padding: '6px 14px', fontSize: '12.5px', color: rule.auto_publish ? 'var(--lavender)' : 'var(--text-tertiary)' }}
                  onClick={() => toggleAutoPublish(rule.key, !rule.auto_publish)}
                  disabled={togglingKey === `${rule.key}:auto`}
                  title="כשמופעל - ההודעה מתפרסמת ונשלחת לכולם אוטומטית בזמן שלה, בלי לחכות לאישור בלוח המודעות"
                >
                  {togglingKey === `${rule.key}:auto` ? '…' : rule.auto_publish ? '🧪 פרסום אוטומטי' : '👁️ ממתין לאישור'}
                </button>
              )}
              <button
                className="btn-outline"
                style={{ padding: '6px 14px', fontSize: '12.5px', color: rule.enabled ? 'var(--profit)' : 'var(--text-tertiary)' }}
                onClick={() => toggleRule(rule.key, !rule.enabled)}
                disabled={togglingKey === rule.key}
              >
                {togglingKey === rule.key ? '…' : rule.enabled ? '✅ מופעל' : '⛔ כבוי'}
              </button>
            </span>
            <span className="collapse-chevron">▾</span>
          </div>
        </summary>

        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderTop: 'none', borderRadius: '0 0 10px 10px', padding: '14px' }}>
          {!d && <p style={{ fontSize: '13px', color: 'var(--text-tertiary)' }}>טוענים...</p>}

          {d && !d.templated && (
            <>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: d.marketDigest ? '10px' : 0 }}>
                ההודעה הזו נכתבת מחדש ע&quot;י AI בכל בוקר לפי מה שקרה בשוק, אז אין לה נוסח קבוע לעריכה. הטיוטה של כל יום מחכה ב<Link href="/admin/announcements" style={{ color: 'var(--teal)' }}>לוח המודעות</Link> - שם אפשר לבדוק, לשלוח לעצמי ולאשר.
              </p>
              {d.marketDigest && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button className="btn-outline" style={{ padding: '6px 12px', fontSize: '12.5px' }} onClick={() => testToSelf(rule.key)} disabled={busy === `${rule.key}:test`} title="שליחת התראת בדיקה רק אלי">
                    {busy === `${rule.key}:test` ? '…' : '🔔 בדיקה לעצמי'}
                  </button>
                  <button className="btn-outline" style={{ padding: '6px 12px', fontSize: '12.5px' }} onClick={() => runNow(rule.key)} disabled={busy === `${rule.key}:run` || busy === `${rule.key}:runsend`} title="מכין את הסיכום עכשיו ויוצר טיוטה בלוח המודעות, בלי לחכות לשעה הקבועה">
                    {busy === `${rule.key}:run` ? 'מכין...' : '📝 יצירת טיוטה עכשיו'}
                  </button>
                  <button className="btn-primary" style={{ padding: '6px 12px', fontSize: '12.5px' }} onClick={() => runNowAndSend(rule.key)} disabled={busy === `${rule.key}:run` || busy === `${rule.key}:runsend`} title="יוצר, מפרסם ושולח התראה לכולם - בלחיצה אחת, בלי לעבור דרך לוח המודעות">
                    {busy === `${rule.key}:runsend` ? 'שולח...' : '🚀 יצירה ושליחה לכולם'}
                  </button>
                </div>
              )}
            </>
          )}

          {d?.templated && !editing && (
            <>
              <div style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginBottom: '8px' }}>
                {d.preview?.usedSample ? 'תצוגה מקדימה (עם נתוני דוגמה - כרגע אין נתונים אמיתיים להודעה הזו):' : 'תצוגה מקדימה - כך ההודעה הייתה יוצאת עכשיו:'}
              </div>
              {d.preview && (
                <div style={{ background: 'var(--bg-void)', border: '1px solid var(--border-hairline-strong)', borderRadius: '8px', padding: '12px', marginBottom: '12px' }}>
                  <div style={{ fontSize: '14.5px', fontWeight: 700, marginBottom: '8px' }}>{d.preview.title}</div>
                  <p style={{ fontSize: '14.5px', color: 'var(--text-primary)', lineHeight: 1.7, whiteSpace: 'pre-line' }}><FormattedText text={d.preview.content} /></p>
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                <button className="btn-outline" style={{ padding: '6px 12px', fontSize: '12.5px' }} onClick={() => startEdit(rule.key)}>✏️ עריכה</button>
                <button className="btn-outline" style={{ padding: '6px 12px', fontSize: '12.5px' }} onClick={() => testToSelf(rule.key)} disabled={busy === `${rule.key}:test`} title="שליחת התראת בדיקה רק אלי">
                  {busy === `${rule.key}:test` ? '…' : '🔔 בדיקה לעצמי'}
                </button>
                {showBroadcastActions && (
                  <>
                    <button className="btn-outline" style={{ padding: '6px 12px', fontSize: '12.5px' }} onClick={() => runNow(rule.key)} disabled={busy === `${rule.key}:run` || busy === `${rule.key}:runsend`} title="יוצר טיוטה בלוח המודעות עכשיו, בלי לחכות לתזמון">
                      {busy === `${rule.key}:run` ? '…' : '📝 יצירת טיוטה עכשיו'}
                    </button>
                    <button className="btn-primary" style={{ padding: '6px 12px', fontSize: '12.5px' }} onClick={() => runNowAndSend(rule.key)} disabled={busy === `${rule.key}:run` || busy === `${rule.key}:runsend`} title="יוצר, מפרסם ושולח התראה לכולם - בלחיצה אחת, בלי לעבור דרך לוח המודעות">
                      {busy === `${rule.key}:runsend` ? 'שולח...' : '🚀 יצירה ושליחה לכולם'}
                    </button>
                  </>
                )}
                {d.customized && (
                  <button className="btn-outline" style={{ padding: '6px 12px', fontSize: '12.5px' }} onClick={() => saveTemplate(rule.key, true)} disabled={busy === `${rule.key}:save`}>
                    ↩️ חזרה לנוסח המקורי
                  </button>
                )}
              </div>
            </>
          )}

          {d?.templated && editing && (
            <>
              <input className="tp-text-input" style={{ minHeight: 'auto', marginBottom: '10px' }} placeholder="כותרת" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
              <textarea className="tp-text-input" style={{ marginBottom: '6px' }} placeholder="תוכן ההודעה" rows={12} value={editContent} onChange={(e) => setEditContent(e.target.value)} />
              <p style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginBottom: '6px' }}>
                טיפ: *מילה או משפט בין כוכביות* יוצג <strong>מודגש</strong> · קישור (https://...) הופך ללחיץ אוטומטית
              </p>
              {d.placeholders && Object.keys(d.placeholders).length > 0 && (
                <div style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginBottom: '10px', lineHeight: 1.7 }}>
                  משתנים שמתמלאים אוטומטית (להשאיר בדיוק כך, כולל הסוגריים):
                  {Object.entries(d.placeholders).map(([name, label]) => (
                    <div key={name}><code dir="ltr">{`{${name}}`}</code> - {label}</div>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                <button className="btn-primary" style={{ padding: '6px 14px', fontSize: '12.5px' }} onClick={() => saveTemplate(rule.key)} disabled={busy === `${rule.key}:save` || !editTitle.trim() || !editContent.trim()}>
                  {busy === `${rule.key}:save` ? 'שומרת...' : '💾 שמירה'}
                </button>
                <button className="btn-outline" style={{ padding: '6px 12px', fontSize: '12.5px' }} onClick={() => setEditingKey('')}>ביטול</button>
              </div>
            </>
          )}
        </div>
      </details>
    );
  }

  // 16.12: בתוך מסגרת הבורד (התפריט הכהה בצד) - התוכן עצמו נשאר בפאנל כהה כמו שהוא עוצב
  return (
    <CeoShell title="אוטומציות והודעות לאתר" subtitle="מה מתפרסם לבד באתר, ומה נשלח לכל מצטרף">
    <div className="wrap auto-dark" style={{ background: '#1A181C', color: '#F2EFF1', borderRadius: 24, padding: '20px 18px', maxWidth: 'none', margin: 0 }}>
      <style>{`.auto-dark, .auto-dark h2, .auto-dark h3, .auto-dark summary, .auto-dark b, .auto-dark strong { color: #F2EFF1; } .auto-dark .section-label h2 { color: #F2EFF1 !important; }`}</style>
      <div className="section-label"><h2>אוטומציות</h2><span className="count">{broadcastRules.filter((r) => r.enabled).length}</span></div>
      <p style={{ fontSize: '12.5px', color: 'var(--text-tertiary)', marginBottom: '18px', lineHeight: 1.6 }}>
        ההודעות האלה מתפרסמות לבד בלוח המודעות באתר, עם התראה למי שהפעיל התראות (מסומן &quot;פרסום אוטומטי&quot;). לחיצה על אוטומציה פותחת את הנוסח - אפשר לערוך, לשלוח בדיקה לעצמי או לכבות.
      </p>

      {loading && <p style={{ fontSize: '13px', color: 'var(--text-tertiary)' }}>טוענים...</p>}

      {!loading && broadcastRules.filter((r) => r.enabled).map((rule) => renderRuleCard(rule, true))}
      {/* 16.12 (שירן: "למה חלק כבויות?"): הכבויות בכוונה - מקופלות, כדי שהרשימה תראה רק מה שעובד */}
      {!loading && broadcastRules.some((r) => !r.enabled) && (
        <details style={{ margin: '6px 0 10px' }}>
          <summary style={{ cursor: 'pointer', fontSize: '13px', color: 'var(--text-tertiary)' }}>כבויות בכוונה ({broadcastRules.filter((r) => !r.enabled).length}) - לא צריך לעשות איתן כלום</summary>
          <div style={{ marginTop: '10px' }}>{broadcastRules.filter((r) => !r.enabled).map((rule) => renderRuleCard(rule, true))}</div>
        </details>
      )}

      {!loading && sequenceGroups.length > 0 && (
        <>
          <div className="section-label" style={{ marginTop: '28px' }}>
            <h2>רצפי קליטה/טיפוח</h2>
          </div>
          <p style={{ fontSize: '12.5px', color: 'var(--text-tertiary)', marginBottom: '18px', lineHeight: 1.6 }}>
            אלו לא טיוטות - כל צעד נשלח ישירות ומיידית לאדם הספציפי שמגיע לו (מצטרף חדש, או מי שהפעיל התראות בלי מנוי), בזמן האמיתי. אפשר לערוך נוסח/לבדוק לעצמי לכל צעד בנפרד, ולכבות צעד בודד או את כל הרצף.
          </p>
          {sequenceGroups.map(([sequenceKey, steps]) => (
            <details key={sequenceKey} className="section-collapse">
              <summary>
                <div>
                  <div style={{ fontSize: '13.5px', fontWeight: 700 }}>{SEQUENCE_NAMES[sequenceKey] || sequenceKey}</div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '2px' }}>{steps.length} צעדים</div>
                </div>
                <span className="collapse-chevron">▾</span>
              </summary>
              <div style={{ padding: '10px 0 0 0' }}>
                {steps.map((rule) => renderRuleCard(rule, false))}
              </div>
            </details>
          ))}
        </>
      )}
    </div>
    </CeoShell>
  );
}
