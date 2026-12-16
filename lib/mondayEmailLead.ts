// 16.12: מי שנרשם/ה לעדכונים במייל בלבד (בלי נייד) - נכנס/ת גם למאנדיי, לקבוצת "לידים חדשים",
// כדי שכל הלידים מהאתר ומהקמפיין יהיו במקום אחד. אם המייל כבר קיים בכרטיס כלשהו בלוח (כולל קבוצות
// הסר / מנויים) - לא נפתח כרטיס חדש. לא שולחים כלום לאף אחד מכאן, רק כרטיס.

const LEAD_GROUP_NAME = 'לידים חדשים';

async function monday(token: string, query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`Monday API error (${res.status}): ${JSON.stringify(json.errors || json)}`);
  return json.data;
}

export async function addEmailLeadToMonday(emailRaw: string, name: string | undefined, source: string | undefined) {
  const token = process.env.MONDAY_API_TOKEN;
  const boardId = process.env.MONDAY_BOARD_ID;
  if (!token || !boardId) return { ok: false, reason: 'no_config' };
  const email = emailRaw.trim().toLowerCase();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const schema: any = await monday(token, `query ($b: ID!) { boards (ids: [$b]) { columns { id title type } groups { id title } } }`, { b: boardId });
  const board = schema?.boards?.[0];
  const emailCol: string | undefined = board?.columns?.find((c: { type: string }) => c.type === 'email')?.id;
  const campaignCol: string | undefined = board?.columns?.find((c: { title: string }) => c.title === 'campaign_name')?.id;
  const groupId: string | undefined = board?.groups?.find((g: { title: string }) => g.title === LEAD_GROUP_NAME)?.id;
  if (!emailCol) return { ok: false, reason: 'no_email_column' };

  let cursor: string | null = null;
  do {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d: any = await monday(token, `query ($b: ID!, $c: String, $cols: [String!]) { boards (ids: [$b]) { items_page (limit: 200, cursor: $c) { cursor items { id column_values (ids: $cols) { text } } } } }`, { b: boardId, c: cursor, cols: [emailCol] });
    const page = d?.boards?.[0]?.items_page;
    for (const it of page?.items || []) {
      if ((it.column_values?.[0]?.text || '').trim().toLowerCase() === email) return { ok: true, existing: it.id as string };
    }
    cursor = page?.cursor || null;
  } while (cursor);

  const label = `התראות במייל${source ? ` | ${source}` : ''}`;
  const cols: Record<string, unknown> = { [emailCol]: { email, text: email } };
  if (campaignCol) cols[campaignCol] = label;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const created: any = await monday(token, `mutation ($b: ID!, $g: String, $n: String!, $v: JSON) { create_item (board_id: $b, group_id: $g, item_name: $n, column_values: $v) { id } }`, { b: boardId, g: groupId || null, n: name || email, v: JSON.stringify(cols) });
  const id = created?.create_item?.id as string | undefined;
  if (id) await monday(token, `mutation ($i: ID!, $body: String!) { create_update (item_id: $i, body: $body) { id } }`, { i: id, body: `אימייל: ${email}\nמקור: ${label}\nנרשם/ה לעדכונים במייל בלבד - אין נייד` }).catch(() => {});
  return { ok: Boolean(id), created: id };
}
