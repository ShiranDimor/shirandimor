'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import SiteHeader from '@/components/SiteHeader';
import { STATIONS, STATION_COLOR } from '@/lib/course/stations';
import { loadAccess, FREE_LEAD_STATIONS, type Access } from '@/lib/course/progress';
import PathFreeGate from '@/components/course/PathFreeGate';

// "המסלול" - מפת התחנות. כל תחנה נפתחת אחרי שעוברים את הקודמת.
// מ-6.12 פתוח בחינם לכולם; מ-9.12 "סולם": תחנה 1 בלי הרשמה, שם+נייד פותחים 4 תחנות, הפעלת התראות פותחת הכל (ר' lib/course/progress.ts)
const EMPTY: Access = { userId: null, allowed: false, isAdmin: false, passed: new Set(), tier: 'none', openCount: 0 };

export default function PathPage() {
  const [acc, setAcc] = useState<Access | null>(null);
  const reload = () => loadAccess().then(setAcc).catch(() => setAcc(EMPTY));
  useEffect(() => { reload(); }, []);

  const passedCount = acc ? STATIONS.filter((s) => acc.passed.has(s.key)).length : 0;
  const currentIdx = acc ? STATIONS.findIndex((s) => !acc.passed.has(s.key)) : -1;
  const guest = !!acc && acc.tier !== 'member';

  return (
    <div className="wrap">
      <SiteHeader />
      <div style={{ margin: '18px 0 22px' }}>
        <h1 style={{ fontSize: 32, fontWeight: 800, margin: '0 0 6px', letterSpacing: '-0.5px' }}>מסלול הסוחר שלי</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 15, lineHeight: 1.6, margin: 0 }}>איך אני בוחרת עסקאות, מנהלת סיכון ויוצאת מהן - תחנה אחרי תחנה. מתחילים מהבסיס, ומי שכבר סוחר עובר ישר לשאלות ומתקדם מהר. כל תחנה כמה דקות, בקצב שלך.</p>
        {acc?.allowed && (
          <div style={{ marginTop: 14 }}>
            <div style={{ display: 'flex', gap: 4 }}>
              {STATIONS.map((s) => <div key={s.key} style={{ flex: 1, height: 6, borderRadius: 6, background: acc.passed.has(s.key) ? STATION_COLOR[s.key] : 'var(--border-hairline-strong)' }} />)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 6 }}>{passedCount === STATIONS.length ? 'סיימת את כל התחנות 🎯' : `${passedCount} מתוך ${STATIONS.length} תחנות`}</div>
          </div>
        )}
      </div>

      {acc && guest && <PathFreeGate tier={acc.tier} onChange={reload} />}

      {acc && guest && passedCount === STATIONS.length && (
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-hairline-strong)', borderRadius: 16, padding: 18, margin: '0 0 18px' }}>
          <div style={{ fontSize: 16.5, fontWeight: 800, marginBottom: 4 }}>את הבסיס כבר יש לך. עכשיו לראות את זה קורה באמת</div>
          <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>בקהילה רואים את העסקאות שלי בזמן אמת - כניסה, סטופ, יעד ולמה - פלוס לייבים וספריית שיעורים. <b style={{ color: 'var(--text-primary)' }}>החודש הראשון ב-₪1 (עד 31.12).</b></p>
          <Link href="/subscribe?src=path_done" className="btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}>להצטרפות - חודש ראשון ב-₪1</Link>
        </div>
      )}

      <ol style={{ listStyle: 'none', padding: 0, margin: 0, position: 'relative' }}>
        <div aria-hidden style={{ position: 'absolute', top: 18, bottom: 18, right: 17, width: 2, background: 'var(--border-hairline-strong)' }} />
        {STATIONS.map((s, i) => {
          const passed = !!acc?.passed.has(s.key);
          const withinTier = !!acc && i < acc.openCount;
          const open = !!acc?.allowed && withinTier && (acc.isAdmin || passed || i === currentIdx);
          const isCurrent = !!acc?.allowed && withinTier && i === currentIdx;
          const lockedByPush = !!acc?.allowed && !withinTier;
          const dot: React.CSSProperties = passed
            ? { background: 'var(--profit)', color: '#1A181C' }
            : isCurrent ? { background: STATION_COLOR[s.key], color: '#1A181C', boxShadow: `0 0 0 5px ${STATION_COLOR[s.key]}33` }
            : { background: 'var(--bg-surface)', color: 'var(--text-tertiary)', border: '1px solid var(--border-hairline-strong)' };
          const body = (
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: isCurrent ? '14px 12px' : '12px 0', margin: isCurrent ? '4px -12px' : 0, borderRadius: 16, opacity: open ? 1 : 0.5,
              background: isCurrent ? `radial-gradient(120% 120% at 100% 0%, ${STATION_COLOR[s.key]}26, transparent 70%)` : 'transparent', border: isCurrent ? `1px solid ${STATION_COLOR[s.key]}55` : '1px solid transparent' }}>
              <span style={{ width: 36, height: 36, flex: 'none', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, position: 'relative', zIndex: 1, ...dot }}>{passed ? '✓' : i + 1}</span>
              <div style={{ flex: 1, paddingTop: 2 }}>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{s.title}</div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>{s.short}</div>
                {isCurrent && <div style={{ fontSize: 12.5, color: STATION_COLOR[s.key], marginTop: 6, fontWeight: 700 }}>{passedCount === 0 ? 'מתחילים כאן ←' : 'התחנה הבאה שלך ←'}</div>}
                {lockedByPush && <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 4 }}>{acc?.tier === 'none' && i < FREE_LEAD_STATIONS ? '🎁 נפתחת עם שם ונייד (חינם)' : '🔔 נפתחת עם הפעלת התראות (חינם)'}</div>}
                {!open && !lockedByPush && acc?.allowed && <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 4 }}>נפתחת אחרי התחנה הקודמת</div>}
              </div>
            </div>
          );
          return <li key={s.key}>{open ? <Link href={`/path/${s.key}`} style={{ color: 'inherit', textDecoration: 'none', display: 'block' }}>{body}</Link> : body}</li>;
        })}
      </ol>

      <div style={{ display: 'flex', gap: 10, margin: '22px 0 40px', flexWrap: 'wrap' }}>
        <Link href="/path/glossary" className="btn-outline" style={{ textDecoration: 'none', padding: '9px 16px' }}>המילון</Link>
        <button type="button" className="btn-outline" style={{ padding: '9px 16px' }} onClick={() => window.dispatchEvent(new CustomEvent('dor:open'))}>לשאול את דור</button>
      </div>
    </div>
  );
}
