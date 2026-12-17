'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

type Row = {
  id: string;
  deviceIds: string[];
  deviceCount: number;
  createdAt: string;
  isSubscriber: boolean;
  isFormerSubscriber: boolean;
  isStaff?: boolean;
  name: string | null;
  email: string | null;
  phone: string | null;
  mondaySyncError: string | null;
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' });
}

export default function AdminPushSubscriptionsPage() {
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userEmail, setUserEmail] = useState('');

  const [rows, setRows] = useState<Row[]>([]);
  const [subscriberCount, setSubscriberCount] = useState(0);
  const [leadCount, setLeadCount] = useState(0);
  const [activeTotal, setActiveTotal] = useState(0);
  const [missing, setMissing] = useState<{ id: string; name: string; trial: boolean }[]>([]);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [approvingId, setApprovingId] = useState('');
  const [approveMessage, setApproveMessage] = useState('');
  const [resyncing, setResyncing] = useState(false);
  const [resyncMessage, setResyncMessage] = useState('');

  useEffect(() => {
    checkAdmin();
  }, []);

  async function checkAdmin() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setChecking(false); return; }

    setUserEmail(user.email || '');
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    setIsAdmin(profile?.role === 'admin');
    setChecking(false);
    if (profile?.role === 'admin') loadRows();
  }

  async function authHeader() {
    const { data: { session } } = await supabase.auth.getSession();
    return { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' };
  }

  async function loadRows() {
    setLoading(true);
    const res = await fetch('/api/admin/push-subscriptions', { headers: await authHeader() });
    if (res.ok) {
      const data = await res.json();
      setRows(data.rows || []);
      setSubscriberCount(data.subscriberCount || 0);
      setLeadCount(data.leadCount || 0);
      setActiveTotal(data.activeTotal || 0);
      setMissing(data.missing || []);
    }
    setLoading(false);
  }

  async function handleResyncMonday() {
    setResyncing(true);
    setResyncMessage('');
    const res = await fetch('/api/admin/push-subscriptions/resync-monday', { method: 'POST', headers: await authHeader() });
    setResyncing(false);
    if (res.ok) {
      const data = await res.json();
      setResyncMessage(`סונכרנו ${data.total} מינויים - ${data.fixed} הצליחו, ${data.failed} נכשלו.`);
      loadRows();
    } else {
      setResyncMessage('שגיאה בסנכרון');
    }
  }

  async function handleDelete(row: Row) {
    if (!window.confirm(row.deviceCount > 1 ? `להסיר את איש הקשר הזה מרשימת ההתראות (${row.deviceCount} מכשירים)?` : 'להסיר את המכשיר הזה מרשימת ההתראות?')) return;
    setDeletingId(row.id);
    const res = await fetch('/api/admin/push-subscriptions', { method: 'DELETE', headers: await authHeader(), body: JSON.stringify({ ids: row.deviceIds }) });
    setDeletingId('');
    if (res.ok) {
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    }
  }

  async function handleApprove(row: Row) {
    const label = row.name || row.email || row.phone || 'איש הקשר הזה';
    if (!window.confirm(`לאשר את ${label} כמנוי? ייווצר לו חשבון מנוי פעיל באתר, הכרטיס במאנדיי יעבור ל"קבוצת סוחרים" ויישלח לו מייל אישור.`)) return;
    setApprovingId(row.id);
    setApproveMessage('');
    const headers = await authHeader();
    const res = await fetch('/api/admin/push-subscriptions/approve', { method: 'POST', headers, body: JSON.stringify({ ids: row.deviceIds }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      if (data.userId) {
        await fetch('/api/admin/notify-approved', { method: 'POST', headers, body: JSON.stringify({ userId: data.userId }) }).catch(() => {});
      }
      setApproveMessage(data.mondayOk
        ? `✔ ${label} אושר כמנוי ועבר ל"קבוצת סוחרים" במאנדיי.`
        : `✔ ${label} אושר כמנוי באתר, אבל ההעברה במאנדיי נכשלה (${data.mondayError || 'שגיאה'}) - צריך להעביר אותו ידנית ל"קבוצת סוחרים", אחרת הסנכרון היומי יבטל את האישור.`);
      await loadRows();
    } else {
      setApproveMessage(`שגיאה באישור: ${data.error || res.status}`);
    }
    setApprovingId('');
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

  const subscriberRows = rows.filter((r) => r.isSubscriber);
  const leadRows = rows.filter((r) => !r.isSubscriber && !r.isStaff);
  const staffRows = rows.filter((r) => r.isStaff);

  function renderRow(r: Row) {
    return (
      <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', borderRadius: '10px', padding: '12px 14px', marginBottom: '8px' }}>
        <div>
          <div style={{ fontSize: '13.5px', fontWeight: 700 }}>
            {r.name || 'ללא שם'}
            {r.isFormerSubscriber && <span style={{ fontWeight: 400, color: 'var(--text-tertiary)' }}> (מנוי וביטל)</span>}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-tertiary)', marginTop: '2px' }}>
            {[r.phone, r.email].filter(Boolean).join(' · ') || '—'} · הופעל ב-{formatDate(r.createdAt)}
            {r.deviceCount > 1 && ` · ${r.deviceCount} מכשירים`}
          </div>
          {r.mondaySyncError && (
            <div style={{ fontSize: '11.5px', color: 'var(--loss)', marginTop: '4px' }} title={r.mondaySyncError}>
              ⚠️ לא סונכרן למאנדיי - {r.mondaySyncError}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
          {!r.isSubscriber && !r.isStaff && (
            <button onClick={() => handleApprove(r)} disabled={approvingId === r.id || !(r.email || r.phone)} className="btn-outline" style={{ padding: '6px 12px', fontSize: '12.5px', borderColor: 'var(--teal)', color: 'var(--teal)' }}>
              {approvingId === r.id ? 'מאשר…' : '✔ אישור כמנוי'}
            </button>
          )}
          <button onClick={() => handleDelete(r)} disabled={deletingId === r.id} className="btn-outline" style={{ padding: '6px 12px', fontSize: '12.5px' }}>
            {deletingId === r.id ? '…' : 'הסרה'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="wrap">
      <header>
        <Link href="/admin" className="brand">מסחר <span>אחראי</span> במניות</Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <Link href="/" className="nav-link">בית</Link>
          <Link href="/admin" className="nav-link">← לניהול</Link>
          <button onClick={handleLogout} className="nav-link" style={{ background: 'none', border: 'none', cursor: 'pointer', font: 'inherit', padding: 0 }}>התנתקות</button>
        </div>
      </header>

      <div className="section-label">
        <h2>ניהול התראות פוש</h2>
        <span className="count">{rows.length}</span>
        {rows.filter((r) => r.mondaySyncError).length > 0 && (
          <span style={{ fontSize: '11.5px', color: 'var(--loss)', fontWeight: 700, marginRight: '8px' }}>
            ⚠️ {rows.filter((r) => r.mondaySyncError).length} לא סונכרנו למאנדיי
          </span>
        )}
      </div>
      <p style={{ fontSize: '12.5px', color: 'var(--text-tertiary)', marginBottom: '18px', lineHeight: 1.6 }}>
        כל מי שהפעיל התראות באתר - מנויים (מקבלים פרטים מלאים) ולידים שהגיעו דרך שער ההרשמה (מקבלים גרסה מטושטשת, גם נוצר להם ליד במאנדיי). מחיקה כאן מפסיקה לשלוח להם התראות, אבל לא מוחקת אותם ממאנדיי. ⚠️ ליד או מנוי עם שגיאת סנכרון מאנדיי כן מקבל התראות כרגיל, אבל הכרטיס שלו במאנדיי לא התעדכן.
      </p>

      {/* 17.12 (שירן: כפתורי סנכרון כפולים) - מופיע רק כשיש באמת מי שלא סונכרן */}
      {rows.some((r) => r.mondaySyncError) && (
        <button onClick={handleResyncMonday} disabled={resyncing} className="btn-outline" style={{ marginBottom: '8px' }}>
          {resyncing ? 'מסנכרן...' : `לסנכרן למאנדיי את ${rows.filter((r) => r.mondaySyncError).length} שלא עלו`}
        </button>
      )}
      {resyncMessage && <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '18px' }}>{resyncMessage}</p>}

      {approveMessage && <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginBottom: '18px' }}>{approveMessage}</p>}

      {loading && <p style={{ fontSize: '13px', color: 'var(--text-tertiary)' }}>טוענים...</p>}

      {!loading && (
        <>
          <details className="section-collapse">
            <summary>
              <h2>מנויים עם התראות{activeTotal ? ` · ${subscriberCount} מתוך ${activeTotal}` : ''}</h2>
              <div className="summary-right">
                <span className="count">{subscriberCount}</span>
                <span className="collapse-chevron">▾</span>
              </div>
            </summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
              {subscriberRows.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-tertiary)' }}>אין עדיין מנויים עם התראות פעילות</p>}
              {subscriberRows.map(renderRow)}
            </div>
          </details>

          {missing.length > 0 && (
            <details className="section-collapse" style={{ marginTop: '14px' }} open>
              <summary>
                <h2>מנויים בלי התראות - לא מקבלים עסקאות לנייד</h2>
                <div className="summary-right">
                  <span className="count" style={{ color: 'var(--loss)' }}>{missing.length}</span>
                  <span className="collapse-chevron">▾</span>
                </div>
              </summary>
              <p style={{ fontSize: '12.5px', color: 'var(--text-tertiary)', margin: '8px 0' }}>לבקש מהם להיכנס לאתר וללחוץ על הפעמון. לחיצה על שם פותחת את כרטיס המנוי.</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
                {missing.map((m) => (
                  <Link key={m.id} href={`/admin/subscribers/${m.id}`} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline)', borderRadius: '10px', padding: '8px 12px', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', textDecoration: 'none' }}>
                    {m.name}{m.trial && <span style={{ fontWeight: 400, color: 'var(--text-tertiary)' }}> · חודש ₪1</span>}
                  </Link>
                ))}
              </div>
            </details>
          )}

          <details className="section-collapse" style={{ marginTop: '14px' }}>
            <summary>
              <h2>לידים (לא מנויים)</h2>
              <div className="summary-right">
                <span className="count">{leadCount}</span>
                <span className="collapse-chevron">▾</span>
              </div>
            </summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
              {leadRows.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-tertiary)' }}>אין עדיין לידים עם התראות פעילות</p>}
              {leadRows.map(renderRow)}
            </div>
          </details>

          {staffRows.length > 0 && (
            <details className="section-collapse" style={{ marginTop: '14px' }}>
              <summary>
                <h2>צוות ובדיקות (לא נספרים)</h2>
                <div className="summary-right">
                  <span className="count">{staffRows.length}</span>
                  <span className="collapse-chevron">▾</span>
                </div>
              </summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>{staffRows.map(renderRow)}</div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
