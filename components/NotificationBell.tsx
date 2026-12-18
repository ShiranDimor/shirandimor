'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import PushNotificationButton from '@/components/PushNotificationButton';

type Item = {
  id: string;
  kind: 'trade' | 'lesson' | 'live' | 'announcement';
  title: string;
  body: string;
  url: string | null;
  created_at: string;
};

const LAST_SEEN_KEY = 'notif_last_seen';
const KIND_ICON: Record<Item['kind'], string> = { trade: '📈', lesson: '📚', live: '🎥', announcement: '📣' };

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `לפני ${mins} דק'`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `לפני ${hours} שעות`;
  const days = Math.round(hours / 24);
  return `לפני ${days} ימים`;
}

// פעמון התראות גלובלי - מופיע בכל עמוד (כמו כפתור הוואטסאפ/דור הצף), מציג היסטוריה של
// ההתראות האחרונות שנשלחו (עסקאות/שיעורים/לייבים/מודעות) ומכיל גם את כפתור הפעלת/כיבוי
// התראות הפוש עצמו - כך שהוא נגיש מכל מקום באתר, לא רק מהתיק. ה"חדש" מחושב מול זמן הביקור
// האחרון בפעמון שנשמר בדפדפן (בלי טבלת read-state בשרת, גם כדי שזה יעבוד ללידים אנונימיים)
export default function NotificationBell() {
  const pathname = usePathname();
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [ready, setReady] = useState(false);
  // 16.12: רק למחוברים (מנויים). למבקרים יש את עמוד ההתראות - הפעמון הצף ישב על הכותרת בנייד
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    load();
    // 17.12 (שירן: "למה אני לא רואה את ההודעה על העסקה שנסגרה"): הרשימה נטענה פעם אחת בכניסה לדף,
    // אז עמוד שנשאר פתוח לא הראה התראות חדשות. עכשיו - טעינה מחדש כשחוזרים לטאב/לאפליקציה וכל 2 דקות
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    const iv = window.setInterval(load, 120000);
    return () => { document.removeEventListener('visibilitychange', onVis); window.clearInterval(iv); };
  }, []);

  async function load() {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      setSignedIn(!!session);

      // מנוי פוש של המכשיר הזה (אם יש) - נשלח כגיבוי לזיהוי "מנוי" כשאין session מחובר
      // תקף בדפדפן הזה (ר' הערה ב-/api/notifications/feed); לא חוסם את הטעינה אם זה נכשל
      let deviceEndpoint = '';
      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub) deviceEndpoint = sub.endpoint;
      } catch (e) {
        // ללא Service Worker/הרשאה - פשוט אין endpoint לשלוח
      }

      const feedUrl = deviceEndpoint ? `/api/notifications/feed?endpoint=${encodeURIComponent(deviceEndpoint)}` : '/api/notifications/feed';
      const res = await fetch(feedUrl, {
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      });
      if (!res.ok) return;
      const data = await res.json();
      const list: Item[] = data.items || [];
      setItems(list);

      let lastSeen = 0;
      try {
        lastSeen = Number(localStorage.getItem(LAST_SEEN_KEY) || 0);
      } catch (e) {
        // localStorage חסום (למשל גלישה פרטית) - מתייחסים כאילו הכל חדש
      }
      setUnread(list.filter((it) => new Date(it.created_at).getTime() > lastSeen).length);
    } catch (e) {
      console.error('שגיאה בטעינת פעמון ההתראות', e);
    } finally {
      setReady(true);
    }
  }

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      load();
      setUnread(0);
      try {
        localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
      } catch (e) {
        // ignore
      }
    }
  }

  // /ad - דף נחיתה ייעודי למודעות, מטרה אחת בכוונה (ר' app/ad/page.tsx) - הפעמון (שיכול להראות
  // "9+" להודעות ישנות שלא קשורות לליד החדש) הוא בדיוק סוג ההסחה שהעמוד הזה בנוי להימנע ממנה
  if (pathname?.startsWith('/admin') || pathname?.startsWith('/dor-english') || pathname?.startsWith('/business') || pathname?.startsWith('/ad')) return null;
  if (!ready) return null;
  // 17.12 (שירן: "לא רואים את הפעמון"): גם למבקרים בלי חשבון יש פעמון - הוא מוביל להפעלת ההתראה החינמית
  // (עמוד ההתראות, עם שם וטלפון). בעמוד ההתראות עצמו אין צורך בו
  if (!signedIn) {
    if (pathname?.startsWith('/alerts')) return null;
    // 18.12 (בקר האיכות): בדף התשלום (/subscribe, וגם /trial שמפנה אליו) הפעמון המהבהב יושב על שדה הנייד
    // בטופס ה-₪1 ומוביל החוצה ל-/alerts - אותה הסחה שבגללה הוא מוסתר ב-/ad. שם המטרה היא אחת: להירשם
    if (pathname?.startsWith('/subscribe') || pathname?.startsWith('/trial') || pathname?.startsWith('/join')) return null;
    return (
      <a href="/alerts?src=bell" className="notif-bell-btn notif-bell-visitor" aria-label="הפעלת התראות לנייד בחינם" title="הפעלת התראות לנייד בחינם">
        🔔
      </a>
    );
  }

  return (
    <>
      <button type="button" className="notif-bell-btn" onClick={handleToggle} aria-label="עדכונים">
        🔔
        {unread > 0 && <span className="notif-bell-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div className="notif-bell-backdrop" onClick={() => setOpen(false)}>
          <div className="notif-bell-panel" onClick={(e) => e.stopPropagation()}>
            <div className="notif-bell-panel-header">
              <span>🔔 עדכונים</span>
              <button type="button" className="notif-bell-close" onClick={() => setOpen(false)}>✕</button>
            </div>
            {/* כפתור הפעלת העדכונים קודם, לפני ההיסטוריה - לא בסוף רשימה שצריך לגלול אליה.
                אנשים לא תמיד שמים לב שיש גלילה בתוך תיבה קטנה בתוך הדף, ולא מגיעים לכפתור
                שם - זה גרם בפועל למנויים "לפספס" אותו לגמרי */}
            <div className="notif-bell-settings">
              <PushNotificationButton leadsCard={false} />
            </div>
            <div className="notif-bell-list">
              {items.length === 0 && <p className="notif-bell-empty">אין עדיין עדכונים</p>}
              {items.map((it) => (
                <a key={it.id} href={it.url || '/'} className="notif-bell-item" onClick={() => setOpen(false)}>
                  <span className="notif-bell-icon">{KIND_ICON[it.kind] || '🔔'}</span>
                  <span>
                    <span className="notif-bell-item-title">{it.title}</span>
                    <span className="notif-bell-item-body">{it.body}</span>
                    <span className="notif-bell-item-time">{timeAgo(it.created_at)}</span>
                  </span>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
