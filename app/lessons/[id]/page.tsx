'use client';

import { getJoinSource } from '@/lib/attribution';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { logMemberActivity } from '@/lib/memberActivity';

type LessonDetail = {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  videoProvider: string;
  durationMinutes: number | null;
  thumbnailUrl: string | null;
  videoId: string | null;
  locked: boolean;
};

export default function LessonDetailPage() {
  const params = useParams();
  const id = typeof params.id === 'string' ? params.id : Array.isArray(params.id) ? params.id[0] : '';

  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [viewerTier, setViewerTier] = useState<'public' | 'registered' | 'subscriber'>('public');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [gateStep, setGateStep] = useState<'phone' | 'name'>('phone');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [entering, setEntering] = useState(false);
  const [gateError, setGateError] = useState('');
  const [enterResult, setEnterResult] = useState<'subscriber' | 'updates' | null>(null);

  useEffect(() => {
    if (id) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function load() {
    setLoading(true);
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`/api/lessons?id=${encodeURIComponent(id)}`, {
      credentials: 'include',
      headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
    });
    if (res.ok) {
      const data = await res.json();
      setLesson(data.lesson);
      setViewerTier(data.viewerTier || 'public');
      // מסלול החודש הראשון: נפתח שיעור שאפשר לצפות בו
      if (data.lesson && !data.lesson.locked) logMemberActivity('lesson_view', data.lesson.id);
    } else {
      setNotFound(true);
    }
    setLoading(false);
  }

  function isValidPhone(v: string) {
    return /^05\d{8}$/.test(v.replace(/\D/g, ''));
  }

  async function handleEnter() {
    if (gateStep === 'phone' && !isValidPhone(phone)) {
      setGateError('צריך מספר נייד תקין (לדוגמה 0501234567)');
      return;
    }
    if (gateStep === 'name' && !name.trim()) {
      setGateError('צריך שם');
      return;
    }

    setEntering(true);
    setGateError('');

    let matched: string | undefined;
    let needsName = false;
    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() || undefined, phone: phone.trim(), source: 'ספריית שיעורים', refSrc: getJoinSource() }),
      });
      const data = await res.json().catch(() => ({}));
      matched = data.matched;
      needsName = Boolean(data.needsName);
    } catch {}

    setEntering(false);

    if (matched === 'subscriber' || matched === 'updates') {
      setEnterResult(matched as 'subscriber' | 'updates');
      return;
    }

    if (needsName) {
      setGateStep('name');
      return;
    }

    await load();
  }

  async function continueToLesson() {
    setEnterResult(null);
    await load();
  }

  return (
    <div className="wrap">
      <header>
        <Link href="/" className="brand">מסחר <span>אחראי</span> במניות</Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <Link href="/lessons" className="nav-link">← לספריית השיעורים</Link>
        </div>
      </header>

      {loading && <p style={{ fontSize: '13px', color: 'var(--text-tertiary)' }}>טוענים...</p>}
      {notFound && !loading && <p style={{ fontSize: '13px', color: 'var(--text-tertiary)' }}>השיעור לא נמצא</p>}

      {lesson && !loading && (
        <>
          <div className="form-title" style={{ fontSize: '22px' }}>{lesson.title}</div>
          <div style={{ fontSize: '12.5px', color: 'var(--text-tertiary)', marginBottom: '18px' }}>
            {lesson.category && <span style={{ color: '#E8A33D', fontWeight: 600 }}>{lesson.category}</span>}
            {lesson.category && lesson.durationMinutes ? ' · ' : ''}
            {lesson.durationMinutes ? `${lesson.durationMinutes} דק'` : ''}
          </div>

          {!lesson.locked && lesson.videoId && lesson.videoProvider === 'gamma' && (
            <div style={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: '12px', overflow: 'hidden', marginBottom: '18px' }}>
              <iframe
                src={lesson.videoId.replace('gamma.app/docs/', 'gamma.app/embed/')}
                title={lesson.title}
                allow="fullscreen"
                allowFullScreen
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none' }}
              />
            </div>
          )}

          {!lesson.locked && lesson.videoId && lesson.videoProvider !== 'gamma' && (
            <div style={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: '12px', overflow: 'hidden', marginBottom: '18px' }}>
              <iframe
                src={`https://www.youtube.com/embed/${lesson.videoId}?rel=0&cc_load_policy=1&cc_lang_pref=he&hl=he`}
                title={lesson.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none' }}
              />
            </div>
          )}

          {lesson.locked && viewerTier !== 'public' && (
            <div className="lock-banner">
              <div className="lb-icon">🔒</div>
              <div className="lb-text">
                <p className="lb-title">השיעור הזה שמור למנויים</p>
                <p className="lb-sub">חודש ניסיון ב&quot;מדברים עסקאות&quot; פותח גישה לשיעור הזה ולכל שאר הספרייה.</p>
              </div>
              <div className="lb-cta-row">
                <Link href="/subscribe" className="lb-cta">לחודש ניסיון ←</Link>
              </div>
            </div>
          )}

          {lesson.locked && viewerTier === 'public' && !enterResult && gateStep === 'phone' && (
            <div className="tp-question-card">
              <div className="tp-question-title">רק נייד, וזה שלך</div>
              <div className="tp-step-intro" style={{ marginBottom: '14px' }}>
                בלי שאלונים ובלי מייל. אם כבר מכירים אותך אצלנו - נכנסים מיד, ואם לא - נבקש רק שם.
              </div>

              <input className="tp-text-input" style={{ minHeight: 'auto', marginBottom: '10px' }} type="tel" placeholder="נייד" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} autoFocus />

              {gateError && <p style={{ color: 'var(--loss)', fontSize: '13px', marginBottom: '10px' }}>{gateError}</p>}

              <button type="button" className="btn-primary" onClick={handleEnter} disabled={entering}>
                {entering ? 'בודקים...' : 'כניסה לספרייה'}
              </button>
            </div>
          )}

          {lesson.locked && viewerTier === 'public' && !enterResult && gateStep === 'name' && (
            <div className="tp-question-card">
              <div className="tp-question-title">עוד רגע - איך קוראים לך?</div>
              <div className="tp-step-intro" style={{ marginBottom: '14px' }}>
                לא זיהינו אתכם אצלנו - השארת שם פותחת גישה חינמית לספרייה ולעדכונים שלנו.
              </div>

              <input className="tp-text-input" style={{ minHeight: 'auto', marginBottom: '10px' }} placeholder="שם" value={name} onChange={(e) => setName(e.target.value)} autoFocus />

              {gateError && <p style={{ color: 'var(--loss)', fontSize: '13px', marginBottom: '10px' }}>{gateError}</p>}

              <button type="button" className="btn-primary" onClick={handleEnter} disabled={entering}>
                {entering ? 'נכנסים...' : 'כניסה לספרייה'}
              </button>
            </div>
          )}

          {lesson.locked && enterResult === 'subscriber' && (
            <div className="tp-question-card">
              <div className="tp-question-title">כבר יש לך גישה מלאה 🎉</div>
              <div className="tp-step-intro" style={{ marginBottom: '14px' }}>
                יש לך כבר מנוי ב&quot;מדברים עסקאות&quot; - אין צורך להשאיר שום פרטים, הכל כבר פתוח לך.
              </div>
              <button type="button" className="btn-primary" onClick={continueToLesson}>צפייה בשיעור</button>
            </div>
          )}

          {lesson.locked && enterResult === 'updates' && (
            <div className="tp-question-card">
              <div className="tp-question-title">כבר מכירים אותך 👋</div>
              <div className="tp-step-intro" style={{ marginBottom: '14px' }}>
                השיעור פתוח לך. רוצה גם <strong style={{ color: 'var(--lavender)' }}>ללמוד לסחור לצדי</strong>? זה &quot;מדברים עסקאות&quot;.
              </div>
              <a
                href="/subscribe"
                className="btn-outline"
                style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginBottom: '10px' }}
              >
                הצטרפות ל&quot;מדברים עסקאות&quot; ←
              </a>
              <button type="button" className="btn-primary" onClick={continueToLesson}>צפייה בשיעור</button>
            </div>
          )}

          {lesson.description && (
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.7, marginTop: '20px' }}>{lesson.description}</p>
          )}

          {/* הצעד הבא אחרי שיעור פתוח, למי שעוד לא מנוי (מבקר או ליד): עד עכשיו השיעור החינמי הכי נצפה
              ("אז איך תכלס מתחילים לסחור?") נגמר בלי שום המשך. from=lesson_free נרשם ב-page_views.came_from */}
          {!lesson.locked && viewerTier !== 'subscriber' && (
            <div className="lock-banner" style={{ marginTop: '22px' }}>
              <div className="lb-icon">📈</div>
              <div className="lb-text">
                <p className="lb-title">רוצים לראות את זה קורה בזמן אמת?</p>
                <p className="lb-sub">בחודש הראשון ב&quot;מדברים עסקאות&quot; ב-₪1: כל עסקה שלי עם כניסה, סטופ ויעד, לייבים של מסחר חי וכל השיעורים בספרייה.</p>
              </div>
              <div className="lb-cta-row">
                <Link href="/subscribe?from=lesson_free" className="lb-cta">לחודש הראשון ב-₪1 ←</Link>
              </div>
            </div>
          )}
        </>
      )}

    </div>
  );
}
