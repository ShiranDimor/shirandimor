import { supabaseAdmin } from '@/lib/instantLogin';
import { verifyOptout } from '@/lib/deadlineCampaign';
import { normalizeEmail, sendPushToAdmins } from '@/lib/webPush';

async function monday(query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: process.env.MONDAY_API_TOKEN || '', 'API-Version': '2024-10' },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

async function moveToRemoveGroup(email: string) {
  const board = process.env.MONDAY_BOARD_ID || '1815901970';
  if (!process.env.MONDAY_API_TOKEN) return;
  const found: any = await monday(`query ($b: ID!, $v: [String]!) { items_page_by_column_values(board_id: $b, limit: 20, columns: [{column_id: "contact_email", column_values: $v}]) { items { id name group { id } } } }`, { b: board, v: [email] });
  const items: { id: string; name?: string; group: { id: string } }[] = found?.data?.items_page_by_column_values?.items || [];
  const names: string[] = [];
  for (const it of items) {
    // מנוי/ה פעיל/ה לא זז/ה מקבוצת הסוחרים - רק מפסיק/ה לקבל מיילים שיווקיים
    if (it.group?.id === 'new_group95562') continue;
    names.push((it as { name?: string }).name || email);
    // שירן 2.12.2026: מ"נרשם וביטל" → "נרשם ביטל וביקש הסר"; כל השאר → "הסר - מדברים עסקאות"
    const target = it.group?.id === 'group_mknpf333' ? 'group_mm0w4x7' : 'group_mkp6ahax';
    if (it.group?.id !== 'group_mkp6ahax' && it.group?.id !== 'group_mm0w4x7') await monday(`mutation ($i: ID!, $g: String!) { move_item_to_group(item_id: $i, group_id: $g) { id } }`, { i: it.id, g: target });
    await monday(`mutation ($b: ID!, $i: ID!, $v: JSON!) { change_multiple_column_values(board_id: $b, item_id: $i, column_values: $v, create_labels_if_missing: true) { id } }`, { b: board, i: it.id, v: JSON.stringify({ status: { label: 'הסר' } }) });
    await monday(`mutation ($i: ID!, $t: String!) { create_update(item_id: $i, body: $t) { id } }`, { i: it.id, t: `✉️ ביקש/ה הסרה מרשימת התפוצה במייל (${new Date().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}). הועבר/ה אוטומטית לקבוצת ההסרה.` });
  }
  return names;
}

// שירן 2.12.2026: רוצה לדעת על כל מי שמבקש/ת הסר - התראה + שורה ב"היום שלך" בלוח הבקרה
async function notifyShiran(email: string, names: string[]) {
  const who = names[0] || email;
  await supabaseAdmin.from('board_items').insert({ kind: 'email_optout', title: 'ביקש/ה הסרה מהמיילים', person_name: who, detail: `${email} · הועבר/ה אוטומטית לקבוצת ההסרה במאנדיי ("נרשם ביטל וביקש הסר" אם היה/תה בנרשם וביטל, אחרת "הסר - מדברים עסקאות"). אין צורך לעשות כלום, רק לידיעה.`, priority: 60, source: 'email_optout' }).then(() => {}, () => {});
  await sendPushToAdmins({ title: '✉️ ביקש/ה הסרה מהמיילים', body: `${who} (${email}) - הועבר/ה ל"הסר" במאנדיי`, url: '/admin' }, 'announcement').catch(() => {});
}

// הסרה מרשימת התפוצה של מיילים שיווקיים (לינק חתום בתחתית כל מייל)
async function handle(request: Request) {
  const url = new URL(request.url);
  const email = normalizeEmail(url.searchParams.get('e'));
  const token = url.searchParams.get('t') || '';
  const ok = verifyOptout(email, token);
  if (ok) {
    await supabaseAdmin.from('email_optouts').upsert({ email }, { onConflict: 'email' });
    // שירן 2.12.2026: מי שמבקש/ת הסרה עובר/ת מיד במאנדיי לקבוצת "הסר - מדברים עסקאות" + סטטוס "הסר"
    const names = await moveToRemoveGroup(email).catch((e) => { console.error('email-optout: העברה במאנדיי נכשלה', e); return [] as string[]; });
    await notifyShiran(email, names || []);
  }
  const msg = ok ? 'הוסרת מרשימת התפוצה. לא יישלחו אליך עוד מיילים שיווקיים. תודה, שירן' : 'הקישור לא תקין.';
  return new Response(`<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="font-family:Arial;background:#121013;color:#F2EFF1;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><p style="font-size:18px">${msg}</p></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
// GET (לחיצה על הלינק במייל) = דף אישור עם כפתור, בלי להסיר עדיין. סורקי אבטחה של ארגונים "לוחצים"
// על כל לינק במייל שניות אחרי שהוא מגיע - בלי זה הם הסירו אנשים שלא ביקשו (2.12.2026: 3 כתובות עסקיות
// "הוסרו" תוך דקה מהשליחה). ההסרה עצמה = POST: הכפתור בדף, או "הסר" של Gmail/Outlook (one-click, RFC 8058).
async function confirmPage(request: Request) {
  const url = new URL(request.url);
  const email = normalizeEmail(url.searchParams.get('e'));
  const token = url.searchParams.get('t') || '';
  const ok = verifyOptout(email, token);
  const body = ok
    ? `<p style="font-size:18px;margin:0 0 18px">להסיר את <b dir="ltr">${email.replace(/</g, '')}</b> מרשימת התפוצה?</p>
       <form method="POST"><button type="submit" style="font:inherit;font-size:16px;font-weight:700;padding:12px 26px;border:0;border-radius:10px;background:#FF2D78;color:#fff;cursor:pointer">כן, להסיר אותי</button></form>`
    : '<p style="font-size:18px">הקישור לא תקין.</p>';
  return new Response(`<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"></head><body style="font-family:Arial;background:#121013;color:#F2EFF1;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center;padding:16px">${'<div>' + body + '</div>'}</body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
export const GET = confirmPage;
export const POST = handle;
