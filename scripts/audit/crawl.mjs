// בקר האיכות (שירן 5.12): עובר על האתר כמו שבאמת רואים אותו - פעם כמבקר/ת שלא מחובר/ת
// ופעם כמנוי/ה (חשבון הבדיקה), בנייד. לכל עמוד: צילום מסך, כל הטקסט שמופיע, שגיאות בדפדפן,
// בקשות שנכשלו וקישורים. רק גלישה - לא לוחצים על כפתורים ולא שולחים טפסים (לא נוצרים לידים).
// מעקב ופיקסלים חסומים לגמרי כדי שהבדיקה לא תיספר במספרים של השיווק.
// הריפו ציבורי - לכן שום תוצאה לא נשמרת בריפו או בלוגים: כל עמוד נשלח ישר למסד הנתונים
// (טבלה site_audit_pages, רק לאדמין) דרך /api/internal/audit-results עם אימות OIDC
import { chromium, devices } from 'playwright';

const SITE = process.env.SITE || 'https://www.shirandimor.com';
const RUN_ID = process.env.GITHUB_RUN_ID || String(Date.now());
const MAX_PAGES = Number(process.env.MAX_PAGES || 45);
const SEEDS = ['/', '/subscribe', '/lessons', '/lives', '/portfolio', '/path', '/trading-plan', '/announcements', '/business',
  '/mentoring', '/alerts', '/trial', '/ad', '/account', '/journal', '/my-mentoring', '/login', '/terms', '/privacy', '/accessibility'];
const SKIP = /^\/(admin|api|auth)(\/|$)|logout|signout/i;
const BLOCK = /facebook\.(net|com)\/tr|connect\.facebook|googletagmanager|google-analytics|clarity\.ms|\/_vercel\/insights|\/api\/track-event|doubleclick/i;

const projectRef = new URL(process.env.SUPABASE_URL || 'https://vpkujbccfqevylsdpbyh.supabase.co').hostname.split('.')[0];

// טוקן OIDC חדש לכל שליחה (הם קצרי-מועד)
async function oidc() {
  const r = await fetch(`${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=shirandimor.com`, { headers: { Authorization: `bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } });
  return (await r.json()).value;
}
async function send(row) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${SITE}/api/internal/audit-results`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await oidc()}` }, body: JSON.stringify({ run_id: RUN_ID, ...row }) });
      if (r.ok) return true;
      console.log('send failed', r.status);
    } catch {
      console.log('send error');
    }
  }
  return false;
}

async function crawl(browser, persona) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  await ctx.addInitScript(([key, sess]) => {
    try {
      localStorage.setItem('sd_notrack', '1');
      if (sess) localStorage.setItem(key, JSON.stringify(sess));
    } catch {}
  }, [`sb-${projectRef}-auth-token`, persona === 'member' ? session : null]);
  await ctx.route('**/*', (r) => (BLOCK.test(r.request().url()) ? r.abort() : r.continue()));

  const queue = [...SEEDS];
  const seen = new Set();
  const pages = [];
  const external = new Set();

  while (queue.length && pages.length < MAX_PAGES) {
    const p = queue.shift();
    if (seen.has(p) || SKIP.test(p)) continue;
    seen.add(p);
    const page = await ctx.newPage();
    const errors = [];
    const failed = [];
    // "Failed to load resource" של הדפדפן לא אומר איזה קובץ - במקומו רושמים את הבקשה שנכשלה עם הכתובת,
    // חוץ ממה שהבדיקה עצמה חסמה (פיקסלים ומעקב) - אחרת כל עמוד נראה שבור
    page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    page.on('requestfailed', (r) => { const u = r.url(); if (!BLOCK.test(u)) failed.push(`failed ${u.replace(/\?.*/, '')} (${r.failure()?.errorText || ''})`.slice(0, 200)); });
    page.on('pageerror', (e) => errors.push(('uncaught: ' + (e.message || e)).slice(0, 300)));
    page.on('response', (r) => {
      const u = r.url();
      if (r.status() >= 400 && (u.startsWith(SITE) || u.includes('supabase.co'))) failed.push(`${r.status()} ${u.replace(/\?.*/, '')}`.slice(0, 200));
    });
    let status = 0;
    const t0 = Date.now();
    try {
      const res = await page.goto(SITE + p, { waitUntil: 'networkidle', timeout: 45000 });
      status = res?.status() || 0;
    } catch (e) {
      errors.push('load: ' + String(e.message || e).slice(0, 200));
    }
    await page.waitForTimeout(1500);
    const loadMs = Date.now() - t0;
    const finalPath = new URL(page.url()).pathname;
    let text = '';
    let links = [];
    let shot = null;
    try {
      text = await page.evaluate(() => document.body.innerText);
      links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.href));
      // המסך הראשון בלבד (מה שרואים בלי לגלול), קטן - הטקסט המלא נשמר בנפרד
      shot = (await page.screenshot({ type: 'jpeg', quality: 50, scale: 'css' })).toString('base64');
    } catch (e) {
      errors.push('capture: ' + String(e.message || e).slice(0, 200));
    }
    const pageLinks = [];
    for (const l of links) {
      try {
        const u = new URL(l);
        if (u.origin === new URL(SITE).origin || u.hostname === 'shirandimor.com') {
          const lp = u.pathname.replace(/\/$/, '') || '/';
          if (!seen.has(lp) && !queue.includes(lp)) queue.push(lp);
          pageLinks.push(lp);
        } else if (/^https?:/.test(u.protocol)) { external.add(u.origin + u.pathname); pageLinks.push(u.origin + u.pathname); }
      } catch {}
    }
    const row = { persona, path: p, final_path: finalPath, status, load_ms: loadMs, errors, failed, links: [...new Set(pageLinks)].slice(0, 80), text: text.slice(0, 60000), shot };
    row.saved = await send(row);
    pages.push({ path: p, finalPath, status, errors: errors.length, failed: failed.length, saved: row.saved });
    await page.close();
  }
  await ctx.close();
  return { persona, pages, external: [...external].sort() };
}

// כניסה זמנית לחשבון הבדיקה (מנוי/ה) - לא מודפסת לשום מקום
let session = null;
let sessionError = null;
try {
  const r = await fetch(`${SITE}/api/internal/audit-session`, { method: 'POST', headers: { Authorization: `Bearer ${await oidc()}` } });
  const j = await r.json().catch(() => ({}));
  session = j.session || null;
  if (!session) sessionError = j.error || `status ${r.status}`;
} catch {
  sessionError = 'network';
}

const browser = await chromium.launch();
const results = [await crawl(browser, 'visitor')];
if (session) results.push(await crawl(browser, 'member'));
else results.push({ persona: 'member', error: `no member session (${sessionError}) - the member view was not checked` });
await browser.close();
const summary = results.map((r) => ({ persona: r.persona, pages: r.pages?.length || 0, notSaved: r.pages?.filter((x) => !x.saved).length || 0, error: r.error || null, external: r.external || [] }));
await send({ persona: '_summary', path: '_summary', status: 0, load_ms: 0, errors: [], failed: [], links: [], text: JSON.stringify(summary), shot: null });
// ללוגים (ציבוריים) רק מספרים
console.log(summary.map((r) => `${r.persona}: ${r.pages} pages, not saved ${r.notSaved}${r.error ? ' - ' + r.error : ''}`).join('\n'));
