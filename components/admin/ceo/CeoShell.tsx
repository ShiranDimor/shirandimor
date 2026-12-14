'use client';

import { useState, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { enterMemberMode } from '@/lib/memberMode';
import { ceo, CEO_NAV } from '@/lib/ceoTheme';

const ICONS: Record<string, ReactNode> = {
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  workspace: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></>,
  areas: <><path d="M3 21V9l9-6 9 6v12" /><path d="M9 21v-6h6v6" /></>,
  projects: <><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" /></>,
  automations: <><rect x="3" y="11" width="18" height="10" rx="2" /><circle cx="12" cy="5" r="2" /><path d="M12 7v4" /><path d="M8 16h.01M16 16h.01" /></>,
  goals: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
  team: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M15 20c0-2.5 1.5-4.5 4-4.8" /></>,
  assistant: <path d="M12 3l1.9 4.6 4.9.5-3.7 3.4 1 4.9L12 14l-4.1 2.4 1-4.9-3.7-3.4 4.9-.5z" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" /></>,
  site: <><path d="M3 11l9-8 9 8" /><path d="M5 10v10h14V10" /><path d="M9 20v-6h6v6" /></>,
  portfolio: <><path d="M3 3v18h18" /><path d="M7 15l4-5 3 3 5-7" /></>,
};

function Icon({ name }: { name: string }) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">{ICONS[name] || null}</svg>;
}

export default function CeoShell({
  title,
  subtitle,
  headerActions,
  children,
}: {
  title: string;
  subtitle?: string;
  headerActions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setChecking(false); return; }
      setUserEmail(user.email || '');
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
      setIsAdmin(profile?.role === 'admin');
      setChecking(false);
    })();
  }, []);

  // סוגרים את תפריט הניווט הנייד אוטומטית בכל מעבר דף - בלי זה הוא נשאר פתוח מעל התוכן החדש
  useEffect(() => { setMobileNavOpen(false); }, [pathname]);
  // שירן 14.12 ("מה בשימוש"): רושמים כל כניסה לעמוד בחדר הבקרה - הבדיקה השבועית יודעת מה באמת בשימוש ומה אפשר לקפל
  useEffect(() => { if (pathname) supabase.from('admin_page_views').insert({ path: pathname }).then(() => {}, () => {}); }, [pathname]);

  async function handleLogout() {
    await supabase.auth.signOut();
    window.location.href = '/';
  }

  if (checking) {
    return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: ceo.textTertiary, fontSize: '13px', fontFamily: ceo.font, background: ceo.bg }}>בודקים הרשאות...</div>;
  }

  if (!userEmail) {
    return (
      <div dir="rtl" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: ceo.bg, color: ceo.textPrimary, fontFamily: ceo.font }}>
        <p style={{ fontSize: '13.5px' }}>צריך להתחבר קודם. <Link href="/login" style={{ color: ceo.accent, fontWeight: 600 }}>כניסה</Link></p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div dir="rtl" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: ceo.bg, color: ceo.textPrimary, fontFamily: ceo.font }}>
        <p style={{ fontSize: '13.5px' }}>אין הרשאת ניהול לחשבון המחובר ({userEmail})</p>
      </div>
    );
  }

  return (
    <div dir="rtl" className="ceoShell" style={{ display: 'flex', minHeight: '100vh', width: '100%', color: ceo.textPrimary, fontSize: '14px', background: ceo.bg, fontFamily: ceo.font }}>
      <style>{`
        /* כפתורים/שדות בדפדפן לא יורשים צבע טקסט - בלי זה יצא טקסט שחור על רקע כהה */
        .ceoShell button, .ceoShell input, .ceoShell select, .ceoShell textarea { color: inherit; }
        .ceoShell input::placeholder, .ceoShell textarea::placeholder { color: ${ceo.textTertiary}; opacity: 1; }
        .ceoShell-mobileToggle { display: none; }
        .ceoShell-overlay { display: none; }
        @media (max-width: 860px) {
          .ceoShell-sidebar {
            position: fixed !important; inset-inline-start: 0; top: 0; z-index: 200;
            width: 82% !important; max-width: 300px; flex: none !important;
            transform: translateX(100%); transition: transform .25s ease;
            box-shadow: -10px 0 28px rgba(17,24,39,0.18);
          }
          .ceoShell-sidebar.open { transform: translateX(0); }
          .ceoShell-main { padding: 70px 16px 50px !important; }
          .ceoShell-mobileToggle { display: flex !important; }
          .ceoShell-overlay.open { display: block; position: fixed; inset: 0; background: rgba(17,24,39,0.35); z-index: 150; }
        }
      `}</style>

      <button
        aria-label="פתיחת תפריט ניווט"
        className="ceoShell-mobileToggle"
        onClick={() => setMobileNavOpen((v) => !v)}
        style={{ position: 'fixed', top: '14px', insetInlineEnd: '16px', zIndex: 210, width: '40px', height: '40px', borderRadius: '10px', border: `1px solid ${ceo.border}`, background: ceo.surfaceRaised, color: ceo.textPrimary, alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      <div className={`ceoShell-overlay${mobileNavOpen ? ' open' : ''}`} onClick={() => setMobileNavOpen(false)} />

      <nav className={`ceoShell-sidebar${mobileNavOpen ? ' open' : ''}`} style={{ width: '264px', flex: '0 0 264px', background: ceo.sidebarBg, color: ceo.sidebarText, minHeight: '100vh', display: 'flex', flexDirection: 'column', padding: '22px 16px', gap: '4px', position: 'sticky', top: 0, alignSelf: 'flex-start', height: '100vh', overflowY: 'auto', borderLeft: `1px solid ${ceo.border}` }}>
        <Link href="/" title="חזרה לאתר הציבורי" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 10px 22px', textDecoration: 'none' }}>
          <div className="grad-ring" style={{ width: '34px', height: '34px', flexShrink: 0 }}>
            <div style={{ width: '100%', height: '100%', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: ceo.textPrimary, fontSize: '15px', background: ceo.surface }}>ש</div>
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '14.5px', color: ceo.textPrimary, lineHeight: 1.3 }}>חדר הבקרה של שירן</div>
            <div style={{ fontSize: '10.5px', color: ceo.sidebarTextMuted }}>מערכת ניהול העסק</div>
          </div>
        </Link>

        {CEO_NAV.map((item) => {
          const active = item.href === '/admin' ? pathname === '/admin' : pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              style={{
                display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '9px',
                background: active ? ceo.sidebarActiveBg : 'transparent',
                color: active ? ceo.accent : ceo.sidebarText,
                fontWeight: active ? 600 : 400, fontSize: '13px', textDecoration: 'none',
              }}
            >
              <Icon name={item.icon} />
              {item.label}
            </Link>
          );
        })}

        <div style={{ flex: 1 }} />

        <div style={{ height: '1px', background: ceo.sidebarDivider, margin: '8px 6px 10px' }} />
        <Link href="/admin/trades" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '9px', color: ceo.sidebarTextMuted, fontSize: '12.5px', textDecoration: 'none' }}>
          <Icon name="portfolio" />
          תיק המסחר
        </Link>
        <Link href="/admin/email-campaign" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '9px', color: ceo.sidebarTextMuted, fontSize: '12.5px', textDecoration: 'none' }}>
          <span style={{ width: 18, textAlign: 'center' }}>✉️</span>
          מיילים לאישור
        </Link>
        <button type="button" onClick={async () => { const err = await enterMemberMode(false); if (err) window.alert(err); }}
          style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '9px', color: ceo.sidebarTextMuted, fontSize: '12.5px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', width: '100%', textAlign: 'right' }}>
          <span style={{ width: 18, textAlign: 'center' }}>👤</span>
          לראות כמנויה
        </button>
        <button type="button" onClick={async () => { if (!window.confirm('להיכנס כמנויה חדשה לגמרי (יום 1)? ההתקדמות של חשבון הבדיקה תתאפס.')) return; const err = await enterMemberMode(true); if (err) window.alert(err); }}
          style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '9px', color: ceo.sidebarTextMuted, fontSize: '12.5px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', width: '100%', textAlign: 'right' }}>
          <span style={{ width: 18, textAlign: 'center' }}>🌱</span>
          כמנויה חדשה (מאפס)
        </button>
        <Link href="/admin/path-progress" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '9px', color: ceo.sidebarTextMuted, fontSize: '12.5px', textDecoration: 'none' }}>
          <span style={{ width: 18, textAlign: 'center' }}>🗺️</span>
          התקדמות במסלול
        </Link>
        <Link href="/admin/retention" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '9px', color: ceo.sidebarTextMuted, fontSize: '12.5px', textDecoration: 'none' }}>
          <span style={{ width: 18, textAlign: 'center' }}>🤝</span>
          סוכן השימור
        </Link>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '9px', color: ceo.sidebarTextMuted, fontSize: '12.5px', textDecoration: 'none' }}>
          <Icon name="site" />
          חזרה לאתר הציבורי
        </Link>
        <Link href="/admin/ceo-settings" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '9px', color: ceo.sidebarTextMuted, fontSize: '12.5px', textDecoration: 'none' }}>
          <Icon name="settings" />
          הגדרות המערכת
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', marginTop: '2px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
            <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: ceo.surfaceRaised, border: `1px solid ${ceo.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 700, color: ceo.accent }}>ש.ד</div>
            <div style={{ fontSize: '12.5px', color: ceo.sidebarText, fontWeight: 600 }}>שירן דימור</div>
          </div>
          <button onClick={handleLogout} style={{ background: 'none', border: 'none', color: ceo.sidebarTextMuted, fontSize: '11px', cursor: 'pointer', fontFamily: 'inherit' }}>יציאה</button>
        </div>
      </nav>

      <main className="ceoShell-main" style={{ flex: 1, minWidth: 0, padding: '28px 34px 60px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h1 style={{ margin: '0 0 6px', fontSize: '22px', fontWeight: 800, color: ceo.textPrimary }}>{title}</h1>
            {subtitle && <div style={{ fontSize: '12.5px', color: ceo.textTertiary }}>{subtitle}</div>}
          </div>
          {headerActions && <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>{headerActions}</div>}
        </div>
        {children}
      </main>
    </div>
  );
}
