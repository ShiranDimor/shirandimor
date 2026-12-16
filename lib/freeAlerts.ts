import { supabaseAdmin } from '@/lib/instantLogin';
import { FIRST_MONTH_PRICE } from '@/lib/grow';

// עדכונים חינמיים במייל (שירן 14.12: "ההתראות מסובכות... תעשה כל מה שאתה חושב").
// במקום 6 צעדים באייפון - שדה מייל אחד. מי שנרשם מקבל:
//  - כשנפתחת עסקה חדשה: שנפתחה עסקה (בלי הסימבול - הפרטים למנויים)
//  - כשעסקה נסגרת: הסימבול והתוצאה, גם ברווח וגם בהפסד (מסחר אחראי = שקיפות מלאה)
// מנויים פעילים לא מקבלים את המיילים האלה (יש להם את הכל). כל מייל עם קישור להסרה בלחיצה אחת.
// אין כאן שום קשר לווטסאפ.

const SITE = 'https://www.shirandimor.com';
const FROM = 'שירן דימור - מסחר אחראי במניות <noreply@shirandimor.com>';
const MAX_PER_EVENT = 120; // מכסת המיילים היומית של האתר היא 200 - לא לגזול את כולה באירוע אחד

export function offerLine() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  return today <= '2026-12-31' ? `החודש הראשון בקהילה ב-₪${FIRST_MONTH_PRICE} (עד 31.12)` : 'להצטרפות לקהילה';
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function freeAlertHtml(opts: { title: string; lines: string[]; accent?: string; token: string; showOffer?: boolean }) {
  const accent = opts.accent || '#E0186A';
  const body = opts.lines.map((l) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.7;color:#1F2128;">${l}</p>`).join('');
  const offer = opts.showOffer === false ? '' : `
      <div style="text-align:center;margin:22px 0 6px;">
        <a href="${SITE}/subscribe?src=free_email" style="display:inline-block;background:#E0186A;color:#fff;text-decoration:none;font-weight:700;font-size:16px;padding:13px 26px;border-radius:10px;">${offerLine()}</a>
        <div style="font-size:13px;color:#6B7080;margin-top:8px;">במנוי: כל עסקה בזמן אמת עם כניסה, סטופ ויעד · לייבים · ספריית שיעורים</div>
      </div>`;
  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"></head>
<body style="margin:0;padding:0;background:#F4F5F8;">
  <div dir="rtl" style="font-family:Arial,Helvetica,sans-serif;padding:24px 12px;">
    <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #E6E7EC;">
      <div style="height:5px;background:${accent};"></div>
      <div style="padding:24px 24px 8px;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;">
          <img src="${SITE}/shiran-photo.jpg" width="44" height="44" alt="שירן דימור" style="width:44px;height:44px;border-radius:50%;object-fit:cover;">
          <div style="font-size:14px;color:#4B5160;font-weight:700;">&nbsp;שירן דימור · מסחר אחראי במניות</div>
        </div>
        <h1 style="margin:0 0 14px;font-size:22px;line-height:1.35;color:#151821;">${opts.title}</h1>
        ${body}
        ${offer}
      </div>
      <div style="padding:14px 24px 20px;font-size:12px;color:#8A90A0;line-height:1.6;border-top:1px solid #F0F1F4;margin-top:14px;">
        זה לא ייעוץ השקעות ולא המלצה - זה מה שאני עושה בתיק שלי.<br>
        קיבלת את המייל כי נרשמת לעדכונים החינמיים באתר. <a href="${SITE}/api/alerts/unsubscribe?t=${opts.token}" style="color:#8A90A0;">להסרה בלחיצה אחת</a>
      </div>
    </div>
  </div>
</body></html>`;
}

async function sendOne(to: string, subject: string, html: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ from: FROM, to, subject, html, text }),
    });
    return r.ok;
  } catch { return false; }
}

// מי מקבל: רשומים פעילים שאינם מנויים פעילים
async function recipients() {
  const [list, members] = await Promise.all([
    supabaseAdmin.from('free_alert_emails').select('email, token').is('unsubscribed_at', null).limit(1000),
    supabaseAdmin.from('profiles').select('email').eq('subscription_status', 'active'),
  ]);
  const memberEmails = new Set((members.data || []).map((m: { email: string | null }) => (m.email || '').toLowerCase()).filter(Boolean));
  return (list.data || []).filter((r: { email: string }) => !memberEmails.has(r.email.toLowerCase())) as { email: string; token: string }[];
}

async function broadcast(kind: string, ref: string, build: (token: string) => { subject: string; html: string; text: string }) {
  const list = (await recipients()).slice(0, MAX_PER_EVENT);
  let sent = 0;
  for (const r of list) {
    // פעם אחת לכל אירוע לכל כתובת (אינדקס ייחודי) - גם אם הפונקציה נקראת פעמיים
    const { error } = await supabaseAdmin.from('free_alert_email_sends').insert({ kind, ref, email: r.email });
    if (error) continue;
    const m = build(r.token);
    const ok = await sendOne(r.email, m.subject, m.html, m.text);
    if (!ok) await supabaseAdmin.from('free_alert_email_sends').update({ ok: false }).eq('kind', kind).eq('ref', ref).eq('email', r.email);
    else {
      sent++;
      await supabaseAdmin.from('free_alert_emails').update({ last_sent_at: new Date().toISOString() }).eq('email', r.email);
    }
  }
  return sent;
}

export async function freeEmailTradeOpened(t: { symbol: string; direction?: string }) {
  const dir = t.direction === 'short' ? 'שורט' : 'לונג';
  const ref = `${t.symbol}-${new Date().toISOString().slice(0, 13)}`;
  return broadcast('opened', ref, (token) => ({
    subject: '🆕 פתחתי עכשיו עסקה חדשה בתיק',
    text: `פתחתי עכשיו עסקה חדשה בתיק (${dir}). הכניסה, הסטופ והיעד - אצל המנויים. כשהיא תיסגר, תקבלו כאן את הסימבול והתוצאה, גם אם זה הפסד. ${SITE}/subscribe?src=free_email`,
    html: freeAlertHtml({
      token,
      title: '🆕 פתחתי עכשיו עסקה חדשה בתיק',
      lines: [
        `עסקת ${dir} חדשה נכנסה לתיק לפני רגע.`,
        'המנויים כבר רואים את הסימבול, הכניסה, הסטופ והיעד - ואת ההסבר למה נכנסתי.',
        '<b>כשהעסקה תיסגר, תקבלו כאן את הסימבול ואת התוצאה. גם אם זה הפסד.</b>',
      ],
    }),
  }));
}

export async function freeEmailTradeClosed(t: { symbol: string; direction: string; entry_price: number; exit_price: number; byStop?: boolean }) {
  const f = t.direction === 'short' ? -1 : 1;
  const pct = ((t.exit_price - t.entry_price) / t.entry_price) * 100 * f;
  const win = pct >= 0;
  const pctLabel = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
  const ref = `${t.symbol}-${t.exit_price}`;
  const subject = `${win ? '✅' : '🔻'} ${t.symbol} נסגרה ${win ? 'ברווח' : 'בהפסד'}: ${pctLabel}`;
  return broadcast('closed', ref, (token) => ({
    subject,
    text: `${t.symbol} נסגרה ${win ? 'ברווח' : 'בהפסד'} (${pctLabel}). כניסה $${t.entry_price}, יציאה $${t.exit_price}. כל העסקאות: ${SITE}/portfolio`,
    html: freeAlertHtml({
      token,
      accent: win ? '#12A150' : '#DC2626',
      title: `${win ? '✅' : '🔻'} ${esc(t.symbol)} נסגרה ${win ? 'ברווח' : 'בהפסד'}: <span dir="ltr">${pctLabel}</span>`,
      lines: [
        `כניסה <b dir="ltr">$${t.entry_price}</b> · יציאה <b dir="ltr">$${t.exit_price}</b>${t.byStop ? ' · נסגרה בסטופ' : ''}`,
        win
          ? 'עוד עסקה שנסגרה לפי התוכנית. כל העסקאות, גם ההפסדים, פתוחות לכולם בתיק באתר.'
          : 'גם זה חלק מהמסחר. הסטופ עשה בדיוק את מה שהוא אמור לעשות - שמר על התיק. כל העסקאות, גם ההפסדים, פתוחות לכולם בתיק באתר.',
        `<a href="${SITE}/portfolio?src=free_email" style="color:#E0186A;font-weight:700;">לכל העסקאות בתיק ←</a>`,
      ],
    }),
  }));
}

// מייל ברוכים הבאים מיד אחרי ההרשמה - עם 3 העסקאות האחרונות שנסגרו, כדי לראות מה מקבלים כבר עכשיו
export async function freeEmailWelcome(email: string, token: string, name?: string) {
  const { data: closed } = await supabaseAdmin.from('trades').select('symbol, direction, entry_price, exit_price, closed_at')
    .eq('status', 'closed').not('exit_price', 'is', null).is('parent_trade_id', null).order('closed_at', { ascending: false }).limit(3);
  const rows = (closed || []).map((t: { symbol: string; direction: string; entry_price: number; exit_price: number }) => {
    const pct = ((t.exit_price - t.entry_price) / t.entry_price) * 100 * (t.direction === 'short' ? -1 : 1);
    return `<span dir="ltr">${pct >= 0 ? '✅' : '🔻'} ${esc(t.symbol)} ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</span>`;
  });
  const hi = name ? `היי ${esc(name.split(/\s+/)[0])}, ` : '';
  // 16.12: המסלול הוא מה שהבטחנו בטופס - הוא בראש המייל, עם קישור אישי (k) שפותח את כל 10 התחנות בכל מכשיר
  const pathUrl = `${SITE}/path/start?src=free_email&k=${encodeURIComponent(token)}`;
  return sendOne(email, 'מסלול הסוחר שלך מחכה ✓', freeAlertHtml({
    token,
    showOffer: false,
    title: `${hi}מסלול הסוחר שלך פתוח ✓`,
    lines: [
      '10 תחנות קצרות, מהבסיס ועד העסקה הראשונה. כל תחנה כמה דקות, ואפשר לעצור ולהמשיך מתי שנוח.',
      `<a href="${pathUrl}" style="display:inline-block;background:#E0186A;color:#fff;text-decoration:none;font-weight:700;font-size:16px;padding:13px 26px;border-radius:999px;">להתחיל את המסלול ←</a>`,
      'ומעכשיו, בכל פעם שאני פותחת עסקה חדשה בתיק - תקבלו כאן מייל. וכשעסקה נסגרת - הסימבול והתוצאה, ברווח וגם בהפסד, בלי לייפות.',
      ...(rows.length ? [`<b>העסקאות האחרונות שנסגרו:</b><br>${rows.join('<br>')}`] : []),
      // 16.12: הזמנה לערוץ (לינק בלבד) - שם עדכונים קצרים מהשוק ותזכורות ללייבים הפתוחים
      `ויש לי גם ערוץ ווטסאפ עם עדכונים קצרים מהשוק: <a href="https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21" style="color:#E0186A;font-weight:700;">להצטרפות לערוץ</a> (ובערוץ לוחצים על הפעמון 🔔 - ההתראות שם כבויות כברירת מחדל)`,
    ],
  }), `מסלול הסוחר שלך: ${pathUrl}\nומעכשיו - מייל בכל עסקה חדשה ובכל סגירה.\nהערוץ שלי בווטסאפ: https://whatsapp.com/channel/0029Vb9nCc7FSAt9uD2RZN21`);
}

// קישור אישי מהמייל (k) - בודק שהטוקן שייך לנרשם/ת פעיל/ה, כדי לפתוח את המסלול גם במכשיר אחר
export async function verifyFreeEmailToken(k: string) {
  if (!k || k.length > 80) return null;
  const { data } = await supabaseAdmin.from('free_alert_emails').select('name').eq('token', k).is('unsubscribed_at', null).maybeSingle();
  return data ? { name: (data as { name: string | null }).name || '' } : null;
}

export async function signupFreeEmail(emailRaw: string, name: string | undefined, source: string | undefined) {
  const email = emailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) return { ok: false as const, error: 'צריך כתובת מייל תקינה' };
  const { data: existing } = await supabaseAdmin.from('free_alert_emails').select('token, unsubscribed_at').eq('email', email).maybeSingle();
  let token = existing?.token as string | undefined;
  if (existing) {
    await supabaseAdmin.from('free_alert_emails').update({ unsubscribed_at: null, ...(name ? { name } : {}) }).eq('email', email);
  } else {
    const { data, error } = await supabaseAdmin.from('free_alert_emails').insert({ email, name: name || null, source: source || null }).select('token').single();
    if (error || !data) return { ok: false as const, error: 'לא נשמר - כדאי לנסות שוב' };
    token = data.token;
    await supabaseAdmin.from('signup_sources').insert({ email, source: source ? `free_email:${source}` : 'free_email' }).then(() => {}, () => {});
  }
  if (!existing || existing.unsubscribed_at) await freeEmailWelcome(email, token!, name);
  return { ok: true as const };
}
