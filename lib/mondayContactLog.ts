// עמודת "שלחתי ווטסאפ" (date_mm0c2z84) בלוח "מדברים עסקאות" במאנדיי - שירן מסמנת שם ידנית מתי
// שלחה למישהו הודעה. לוח הבקרה רק *קורא* את התאריך (לא נוגע בוואטסאפ עצמו), כדי לסמן שמנוי ₪1
// כבר קיבל ממנה הודעה לפני החיוב הראשון, ולסגור לבד את המשימה "לדבר עם X לפני החיוב הראשון".
const SENT_COL = 'date_mm0c2z84';
const TRADERS_GROUP = 'new_group95562';

function digits9(raw: string | null | undefined) {
  return (raw || '').replace(/\D/g, '').slice(-9);
}

export async function getWhatsappSentDates(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const token = process.env.MONDAY_API_TOKEN;
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!token || !boardId) return out;
  const query = `query ($board: [ID!], $group: [String!], $cols: [String!]) {
    boards (ids: $board) { groups (ids: $group) { items_page (limit: 500) { items { name column_values (ids: $cols) { id text } } } } }
  }`;
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify({ query, variables: { board: [boardId], group: [TRADERS_GROUP], cols: ['contact_phone', SENT_COL] } }),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  const items = json?.data?.boards?.[0]?.groups?.[0]?.items_page?.items || [];
  for (const it of items as { column_values: { id: string; text: string | null }[] }[]) {
    const phone = digits9(it.column_values.find((c) => c.id === 'contact_phone')?.text);
    const sent = it.column_values.find((c) => c.id === SENT_COL)?.text || '';
    if (phone && /^\d{4}-\d{2}-\d{2}/.test(sent)) out.set(phone, sent.slice(0, 10));
  }
  return out;
}
