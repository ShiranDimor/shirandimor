'use client';

import Link from 'next/link';

// התצוגה של לוח הבקרה (דף הבית של האדמין). הנתונים מגיעים מ-/api/admin/board (lib/board.ts).
// בראש: הסקירה היומית. אחריה חמשת המספרים, ואז "מה מחכה לך היום" - רק מה שדורש את שירן.

export type BoardData = {
  kpis: {
    leads: { now: number; prev: number; bySource: { label: string; count: number }[] };
    trials: { now: number; prev: number };
    trialConversion: { eligible: number; continued: number; upcoming: { name: string; date: string }[] };
    paying: { now: number; trialsActive: number; revenueNow: number | null; revenuePrev: number | null };
    churn: { left: number; pct: number; names: string[] };
  };
  today: { key: string; title: string; people: { name: string; phone?: string | null; note?: string | null }[]; link?: string; boardItemIds?: number[] }[];
  review: { review_date: string; headline: string; numbers: string | null; agents_did: string | null; social_ads: string | null; decision: string | null; weekly: string | null } | null;
};

function trend(now: number, prev: number) {
  if (now === prev) return <span className="board-trend">כמו בשבוע שעבר</span>;
  const up = now > prev;
  return <span className={`board-trend ${up ? 'up' : 'down'}`}>{up ? '▲' : '▼'} מול {prev} בשבוע שעבר</span>;
}

function ils(n: number | null) {
  return n == null ? '-' : `₪${n.toLocaleString('he-IL')}`;
}

function formatDate(iso: string) {
  const [, m, d] = iso.split('-');
  return `${Number(d)}.${Number(m)}`;
}

export default function BoardView({
  board, error, openToday, setOpenToday, onResolve,
}: {
  board: BoardData | null;
  error: string;
  openToday: string | null;
  setOpenToday: (k: string | null) => void;
  onResolve: (ids: number[]) => void;
}) {
  if (error) return <p style={{ color: 'var(--loss)', textAlign: 'center', padding: '20px 0' }}>{error}</p>;
  if (!board) return <p style={{ color: 'var(--text-tertiary)', textAlign: 'center', padding: '20px 0' }}>טוענים את לוח הבקרה...</p>;

  const { kpis, today, review } = board;
  const isFriday = new Date().toLocaleDateString('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short' }) === 'Fri';

  return (
    <div className="board">
      {/* הסקירה היומית */}
      <section className="board-review">
        <div className="board-card-head">
          <h2>הסקירה היומית</h2>
          <span className="board-sub">{review ? `נכתבה ${formatDate(review.review_date)}` : 'כל בוקר, 10 דקות'}</span>
        </div>
        {review ? (
          <>
            <p className="board-headline">{review.headline}</p>
            {review.numbers && <ReviewBlock title="אתמול במספרים" text={review.numbers} />}
            {review.agents_did && <ReviewBlock title="מה הסוכנים עשו לבד" text={review.agents_did} />}
            {review.social_ads && <ReviewBlock title="סושיאל וקמפיין" text={review.social_ads} />}
            {(isFriday || review.weekly) && review.weekly && <ReviewBlock title="המגמה של השבוע" text={review.weekly} />}
            {review.decision && (
              <div className="board-decision">
                <span>החלטה אחת להיום</span>
                <p>{review.decision}</p>
              </div>
            )}
          </>
        ) : (
          <p className="board-empty">הסקירה הראשונה תופיע כאן מחר בבוקר.</p>
        )}
      </section>

      {/* חמשת המספרים */}
      <section className="board-kpis">
        <div className="board-kpi">
          <div className="board-kpi-label">לידים השבוע</div>
          <div className="board-kpi-value">{kpis.leads.now}</div>
          {trend(kpis.leads.now, kpis.leads.prev)}
          {kpis.leads.bySource.length > 0 && (
            <div className="board-kpi-note">{kpis.leads.bySource.map((s) => `${s.label} ${s.count}`).join(' · ')}</div>
          )}
        </div>
        <div className="board-kpi">
          <div className="board-kpi-label">הרשמות ₪1 השבוע</div>
          <div className="board-kpi-value">{kpis.trials.now}</div>
          {trend(kpis.trials.now, kpis.trials.prev)}
        </div>
        <div className="board-kpi">
          <div className="board-kpi-label">₪1 שהמשיכו כמשלמים</div>
          {kpis.trialConversion.eligible > 0 ? (
            <>
              <div className="board-kpi-value">{Math.round((kpis.trialConversion.continued / kpis.trialConversion.eligible) * 100)}%</div>
              <span className="board-trend">{kpis.trialConversion.continued} מתוך {kpis.trialConversion.eligible} · יעד 60%</span>
            </>
          ) : (
            <>
              <div className="board-kpi-value">-</div>
              <span className="board-trend">עוד אין מי שעבר חיוב</span>
            </>
          )}
          {kpis.trialConversion.upcoming.length > 0 && (
            <div className="board-kpi-note">חיוב קרוב: {kpis.trialConversion.upcoming.map((u) => `${u.name} ${formatDate(u.date)}`).join(' · ')}</div>
          )}
        </div>
        <div className="board-kpi">
          <div className="board-kpi-label">משלמים והכנסה</div>
          <div className="board-kpi-value">{kpis.paying.now}</div>
          <span className="board-trend">+{kpis.paying.trialsActive} בחודש ₪1</span>
          <div className="board-kpi-note">החודש {ils(kpis.paying.revenueNow)} · החודש שעבר {ils(kpis.paying.revenuePrev)}</div>
        </div>
        <div className="board-kpi">
          <div className="board-kpi-label">עזבו החודש</div>
          <div className={`board-kpi-value ${kpis.churn.pct > 6 ? 'bad' : ''}`}>{kpis.churn.left}</div>
          <span className={`board-trend ${kpis.churn.pct > 6 ? 'down' : ''}`}>{kpis.churn.pct}% · יעד מתחת ל-6%</span>
        </div>
      </section>

      {/* מה מחכה לך היום */}
      <section className="board-today">
        <div className="board-card-head">
          <h2>מה מחכה לך היום</h2>
          <span className="board-sub">רק מה שדורש אותך, מסודר לפי כסף</span>
        </div>
        {today.length === 0 ? (
          <p className="board-empty">אין כלום שמחכה לך. הכול רץ.</p>
        ) : (
          <ul className="board-today-list">
            {today.map((item) => {
              const open = openToday === item.key;
              return (
                <li key={item.key}>
                  <div className="board-today-row" onClick={() => item.people.length && setOpenToday(open ? null : item.key)} style={{ cursor: item.people.length ? 'pointer' : 'default' }}>
                    <span className="board-today-title">{item.title}</span>
                    {item.people.length > 0 && <span className="board-today-count">{item.people.length}</span>}
                    {item.link && (
                      <Link href={item.link} className="board-today-link" onClick={(e) => e.stopPropagation()}>לעמוד ←</Link>
                    )}
                  </div>
                  {open && (
                    <div className="board-today-people">
                      {item.people.map((p, i) => (
                        <div key={i} className="board-person">
                          <span>{p.name}</span>
                          {p.phone && <a href={`tel:${p.phone}`} className="board-phone">{p.phone}</a>}
                          {p.note && <span className="board-person-note">{p.note}</span>}
                        </div>
                      ))}
                      {item.boardItemIds && item.boardItemIds.length > 0 && (
                        <button className="btn-outline" style={{ marginTop: '8px', width: '100%' }} onClick={() => onResolve(item.boardItemIds!)}>סימון כטופל</button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function ReviewBlock({ title, text }: { title: string; text: string }) {
  return (
    <div className="board-review-block">
      <span>{title}</span>
      <p>{text}</p>
    </div>
  );
}
