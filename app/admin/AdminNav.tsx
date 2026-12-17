'use client';

// סרגל העבודה של האדמין - מופיע בראש כל עמוד אדמין (app/admin/layout.tsx).
// הבורד הוא "לוח הבקרה"; כאן הגישה הישירה לעבודה השוטפת: התיק, מודעות, שיעורים, מפגשים וכו'.
// מוצג רק לאדמין (נבדק מול profiles.role), כדי שמנוי שנכנס בטעות לכתובת לא יראה תפריט.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';

const MAIN = [
  { href: '/admin', ic: '📊', label: 'לוח בקרה' },
  { href: '/admin/trades', ic: '📈', label: 'התיק שלי', badgeKey: 'trades' },
  { href: '/admin/announcements', ic: '📌', label: 'לוח מודעות' },
  { href: '/admin/lessons', ic: '🎓', label: 'שיעורים' },
  { href: '/admin/lives', ic: '🎥', label: 'לייבים' },
  { href: '/admin/subscribers', ic: '👥', label: 'מנויים' },
  { href: '/admin/mentoring', ic: '🧭', label: 'ליווי אישי' },
  { href: '/admin/marketing', ic: '📣', label: 'שיווק' },
  { href: '/admin/trading-plan', ic: '🛒', label: 'שאלון תוכנית מסחר' },
];
const MORE = [
  { href: '/admin/email-campaign', label: '✉️ קמפיין מיילים' },
  { href: '/admin/push-subscriptions', label: 'התראות פוש' },
  { href: '/admin/notifications', label: 'היסטוריית התראות' },
  { href: '/admin/automations', label: 'אוטומציות' },
  { href: '/admin/sequences', label: 'רצפי קליטה וטיפוח' },
  { href: '/admin/agreements', label: 'הסכמים וחתימות' },
  { href: '/admin/scanners', label: '🔎 הסורקים שלי (FINVIZ)' },
  { href: '/admin/support-bot', label: 'בוט תמיכה (דור)' },
  { href: '/admin/blocked-contacts', label: 'אנשי קשר חסומים' },
  { href: '/admin/google-calendar', label: 'חיבור יומן גוגל' },
];

// דפי "חדר הבקרה" החדשים (CeoShell) - יש להם כבר סיידבר ניווט משלהם, כולל קישורים לכל
// השאר. סרגל הניווט הישן הזה מוצג רק בדפי האדמין הישנים שעדיין לא עברו לעיצוב החדש - שתי
// מערכות ניווט מוצגות יחד זו מעל זו היה מבלבל ונראה כאילו שום דבר לא עודכן.
const CEO_SHELL_ROUTES = ['/admin', '/admin/my-workspace', '/admin/business-areas', '/admin/projects', '/admin/goals', '/admin/ceo-assistant', '/admin/ceo-settings', '/admin/push-campaign', '/admin/new-leads', '/admin/channel', '/admin/updates-group', '/admin/channel-invites', '/admin/agents', '/admin/trials', '/admin/today', '/admin/trial-stats', '/admin/cancellations', '/admin/member-lifetime', '/admin/automations'];

export default function AdminNav() {
  const path = usePathname() || '';
  const [ok, setOk] = useState(false);
  const [openTrades, setOpenTrades] = useState<number | null>(null);
  const [more, setMore] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { data } = await supabase.from('profiles').select('role').eq('id', session.user.id).single();
      if (data?.role !== 'admin') return;
      setOk(true);
      const { count } = await supabase.from('trades').select('id', { count: 'exact', head: true }).eq('status', 'open');
      setOpenTrades(count ?? null);
    })();
  }, []);
  useEffect(() => { setMore(false); }, [path]);

  if (!ok) return null;
  if (CEO_SHELL_ROUTES.includes(path)) return null;
  const active = (h: string) => (h === '/admin' ? path === '/admin' : path.startsWith(h));
  const moreActive = MORE.some((m) => active(m.href));

  return (
    <nav className="admin-nav" aria-label="תפריט ניהול">
      <div className="admin-nav-in">
        {MAIN.map((m) => (
          <Link key={m.href} href={m.href} className={active(m.href) ? 'on' : ''}>
            <span className="ic">{m.ic}</span>{m.label}
            {m.badgeKey === 'trades' && openTrades ? <em>{openTrades}</em> : null}
          </Link>
        ))}
        <button className={moreActive || more ? 'on' : ''} onClick={() => setMore((v) => !v)} aria-expanded={more}>⋯ עוד</button>
      </div>
      {more && (
        <div className="admin-nav-more">
          {MORE.map((m) => <Link key={m.href} href={m.href} className={active(m.href) ? 'on' : ''}>{m.label}</Link>)}
        </div>
      )}
    </nav>
  );
}
