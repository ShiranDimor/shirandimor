// משלים במאנדיי את מה שהחיבור המובנה של מאנדיי למטא לא יודע להעביר: האוטומציה של מאנדיי יוצרת
// כרטיס עם שם/נייד/מייל בלבד, בלי התשובות לשאלות בטופס, בלי שם המודעה ובלי הפלטפורמה. כאן מושכים
// את הלידים ישירות מ-Meta (Graph API, עם טוקן העמוד) ומשלימים את העמודות האלה בכרטיס הקיים לפי נייד.
// לא יוצרים כרטיסים ולא דורסים ערך שכבר מולא ידנית (חוץ מ-campaign_name, שהאוטומציה ממלאת בערך כללי)

import { supabaseAdmin } from '@/lib/instantLogin';

const GRAPH = 'https://graph.facebook.com/v21.0';
const BOARD_ID = process.env.MONDAY_BOARD_ID;
// טפסי "מדברים עסקאות ₪1 - כוונה גבוהה 12.2026" ו"קמפיין לידים שירן | בידרנט 29.10.26-copy" (הקמפיין המקורי, חזר לרוץ 1.12). אפשר להוסיף טפסים נוספים ב-META_LEAD_FORM_IDS (מופרד בפסיקים)
const FORM_IDS = (process.env.META_LEAD_FORM_IDS || '1138706495712728,1613425606378251').split(',').map((s) => s.trim()).filter(Boolean);
const GENERIC_CAMPAIGN_VALUE = 'סרטונים 12.2026';
const CREATE_FROM = new Date('2026-11-24T00:00:00Z');

type Lead = {
  id: string;
  created_time: string;
  ad_name?: string;
  campaign_name?: string;
  platform?: string;
  field_data: { name: string; values: string[] }[];
};

async function graph(path: string, token: string) {
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${GRAPH}/${path}${sep}access_token=${encodeURIComponent(token)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) throw new Error(data?.error?.message || `HTTP ${res.status}`);
  return data;
}

async function pageToken(): Promise<string> {
  const pageId = process.env.META_PAGE_ID;
  const token = process.env.META_PAGE_ACCESS_TOKEN;
  if (!pageId || !token) throw new Error('META_PAGE_ID / META_PAGE_ACCESS_TOKEN חסרים');
  const data = await graph(`${pageId}?fields=access_token`, token);
  return data.access_token || token;
}

async function monday(query: string, variables: Record<string, unknown>) {
  const token = process.env.MONDAY_API_TOKEN;
  if (!token || !BOARD_ID) throw new Error('MONDAY_API_TOKEN / MONDAY_BOARD_ID חסרים');
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`Monday API error (${res.status}): ${JSON.stringify(json.errors || json)}`);
  return json.data;
}

const norm = (raw: string | null | undefined) => (raw || '').replace(/\D/g, '').slice(-9);

const PLATFORM_LABEL: Record<string, string> = { fb: 'פייסבוק', ig: 'אינסטגרם', msg: 'מסנג׳ר', an: 'Audience Network' };

export async function syncMetaLeadsToMonday(dryRun = false) {
  const token = await pageToken();

  // שאלות הטופס: מפתח תשובה (למשל "some") -> הטקסט שהליד ראה בטופס, ושם הטופס
  const forms = new Map<string, { name: string; questions: { key: string; label: string; options: Map<string, string> }[] }>();
  const leads: (Lead & { formId: string })[] = [];
  // מלבד הטפסים הקבועים - כל טופס פעיל בעמוד ששמו מתחיל ב"מדברים עסקאות ₪1" (כשמשכפלים טופס
  // לשינוי, למשל מסך הסיום ב-26.11, הוא מקבל מזהה חדש - וכך הוא נקלט אוטומטית בלי לעדכן הגדרות).
  // מ-13.12 גם "קמפיין לידים שירן..." - עריכת הטופס במודעה המנצחת (מסך סיום ₪1) יצרה גרסה חדשה עם מזהה חדש
  const formIds = new Set(FORM_IDS);
  try {
    const list = await graph(`${process.env.META_PAGE_ID}/leadgen_forms?fields=id,name,status&limit=50`, token);
    for (const f of list.data || []) if (f.status === 'ACTIVE' && /^(מדברים עסקאות ₪1|קמפיין לידים שירן)/.test(String(f.name || ''))) formIds.add(f.id);
  } catch { /* נשארים עם הרשימה הקבועה */ }
  for (const formId of formIds) {
    const f = await graph(`${formId}?fields=name,questions`, token);
    forms.set(formId, {
      name: f.name,
      questions: (f.questions || []).map((q: { key: string; label: string; options?: { key: string; value: string }[] }) => ({
        key: q.key,
        label: q.label,
        options: new Map((q.options || []).map((o) => [o.key, o.value])),
      })),
    });
    const data = await graph(`${formId}/leads?fields=id,created_time,ad_name,campaign_name,platform,field_data&limit=100`, token);
    for (const l of data.data || []) leads.push({ ...l, formId });
  }

  // למאנדיי יש מכסת קריאות יומית (נגמרה ב-24.11 וחסמה גם לידים מהאתר). פונים למאנדיי רק אם
  // הגיע ליד ב-6 השעות האחרונות - אחרת אין מה להשלים
  // (13.12) הסנכרון רץ כל 10 דקות - פונים למאנדיי רק אם הגיע ליד בשעה וחצי האחרונות
  const fresh = leads.some((l) => Date.now() - new Date(l.created_time).getTime() < 90 * 60_000);
  if (!fresh && !dryRun) return { leads: leads.length, skipped: 'no fresh leads', dryRun };
  // 16.12: המכסה היומית במאנדיי נגמרה שוב - כל ליד גרם לסריקה מלאה של הלוח 9 פעמים (כל 10 דקות במשך שעה וחצי).
  // עכשיו: סורקים רק אם יש ליד טרי שעוד לא טופל בריצה מוצלחת
  const freshIds = leads.filter((l) => Date.now() - new Date(l.created_time).getTime() < 90 * 60_000).map((l) => String(l.id));
  const { data: doneKv } = await supabaseAdmin.from('admin_kv').select('value').eq('key', 'meta-leads-synced').maybeSingle();
  let doneIds: string[] = [];
  try { doneIds = JSON.parse(doneKv?.value || '[]'); } catch { /* */ }
  if (!dryRun && freshIds.every((id) => doneIds.includes(id))) return { leads: leads.length, skipped: 'fresh leads already synced', dryRun };

  const board = await monday(
    `query ($b: ID!) { boards(ids: [$b]) { columns { id title type } } }`,
    { b: BOARD_ID }
  );
  const columns: { id: string; title: string; type: string }[] = board.boards[0].columns;
  const col = (pred: (t: string) => boolean) => columns.find((c) => pred(c.title.trim()))?.id;
  const phoneCol = columns.find((c) => c.type === 'phone')?.id;
  const knowledgeCol = col((t) => t.includes('ידע שלך'));
  const formNameCol = col((t) => t === 'form_name');
  const platformCol = col((t) => t === 'platform');
  const campaignCol = col((t) => t === 'campaign_name');
  const leadIdCol = col((t) => t === 'lead_id' || t === 'Lead ID');

  // כל הכרטיסים בלוח עם הערכים הנוכחיים של העמודות הרלוונטיות
  const wanted = [phoneCol, knowledgeCol, formNameCol, platformCol, campaignCol].filter(Boolean) as string[];
  const items: { id: string; name: string; group: string; created: string; values: Record<string, string> }[] = [];
  let cursor: string | null = null;
  do {
    const d: any = await monday(
      `query ($b: ID!, $c: String, $ids: [String!]) { boards(ids: [$b]) { items_page(limit: 200, cursor: $c) { cursor items { id name created_at group { title } column_values(ids: $ids) { id text } } } } }`,
      { b: BOARD_ID, c: cursor, ids: wanted }
    );
    const page = d.boards[0].items_page;
    for (const it of page.items) {
      items.push({ id: it.id, name: it.name || '', group: it.group?.title || '', created: it.created_at || '', values: Object.fromEntries(it.column_values.map((v: { id: string; text: string | null }) => [v.id, v.text || ''])) });
    }
    cursor = page.cursor;
  } while (cursor);
  // אותו נייד יכול להופיע בכמה קבוצות (לידים כפולים, לא רלוונטיים, הסר...). משלימים רק את הכרטיס
  // הפעיל: עדיפות לקבוצת "לידים חדשים", ואחריה לכרטיס שנוצר אחרון
  const rank = (i: { group: string; created: string }) => (i.group.trim() === 'לידים חדשים' ? '1' : '0') + i.created;
  const byPhone = new Map<string, (typeof items)[number]>();
  for (const i of items) {
    if (!phoneCol || !i.values[phoneCol]) continue;
    const k = norm(i.values[phoneCol]);
    const cur = byPhone.get(k);
    if (!cur || rank(i) > rank(cur)) byPhone.set(k, i);
  }

  const updates: { itemId: string; changes: Record<string, string> }[] = [];
  let notInMonday = 0;
  const missing: { name: string; phone: string; email?: string; knowledge: string; ad?: string; form?: string }[] = [];
  const recent: { name: string; created: string; ad?: string; monday: string | null }[] = [];
  // לידים "פנימיים" שלא פותחים להם כרטיס: הטלפון של שירן/אדמינים (בדיקות של הטופס מחשבון הפייסבוק שלה,
  // קרה ב-28.11) ואנשי קשר חסומים
  // המספר הישן של שירן (חסום מ-1.11) מופיע בפרופיל הפייסבוק שלה, ולכן כל בדיקה/תצוגה מקדימה של טופס
  // מחשבון הפייסבוק שלה נכנסת כליד עם המספר הזה. אסור שיופיע במאנדיי בשום מקרה (קרה ב-3.12)
  const skipPhones = new Set<string>([norm('0547167419')]);
  const blockedPhones = new Set<string>();
  try {
    const { data: admins } = await supabaseAdmin.from('profiles').select('phone').eq('role', 'admin');
    for (const a of admins || []) if (a.phone) skipPhones.add(norm(a.phone));
    const { data: blocked } = await supabaseAdmin.from('blocked_contacts').select('phone_normalized');
    for (const b of blocked || []) if (b.phone_normalized) { skipPhones.add(norm(b.phone_normalized)); blockedPhones.add(norm(b.phone_normalized)); }
  } catch { /* בלי החרגה אם ה-DB לא זמין */ }
  // איש קשר חסום שמילא שוב טופס - האוטומציה של מאנדיי פותחת לו כרטיס ב"לידים חדשים" בכל מקרה.
  // מעבירים אותו ל"הסר - מדברים עסקאות" (לא מוחקים), כדי שלא יופיע לשירן כליד (גיא קווין, 29.11)
  const toRemoveGroup: string[] = [];
  for (const lead of leads) {
    const fields: Record<string, string> = Object.fromEntries(lead.field_data.map((f) => [f.name, f.values?.[0] || '']));
    // טפסים ישנים (למשל "קמפיין לידים שירן | בידרנט 29.10.26-copy") משתמשים במפתחות בעברית לשם ולנייד -
    // בלי זה הליד לא נמצא במאנדיי ולא נפתח לו כרטיס (קרה 1-2.12)
    if (!fields.full_name) fields.full_name = fields['שם_מלא'] || [fields.first_name, fields.last_name].filter(Boolean).join(' ');
    if (!fields.phone_number) fields.phone_number = fields['מספר_טלפון'] || fields['מספר_whatsapp'] || '';
    const item = byPhone.get(norm(fields.phone_number));
    // רשימת הלידים האחרונים (רק בהרצת בדיקה) - כדי לראות מי הגיע ואם יש לו כרטיס במאנדיי
    if (dryRun && Date.now() - new Date(lead.created_time).getTime() < 3 * 86400_000) {
      recent.push({ name: fields.full_name || '', created: lead.created_time, ad: lead.ad_name, monday: item ? item.group : null });
    }
    if (item && blockedPhones.has(norm(fields.phone_number)) && item.group?.trim() === 'לידים חדשים') {
      toRemoveGroup.push(item.id);
      continue;
    }
    if (!item) {
      notInMonday++;
      // האוטומציה של מאנדיי לפעמים לא יוצרת כרטיס (קרה ב-24.11), ולגרסה חדשה של טופס (13.12) היא לא מחוברת בכלל. ליד חדש בלי כרטיס אחרי 8 דקות -
      // יוצרים לו כרטיס ב"לידים חדשים" בעצמנו. רק לידים מ-24.11 והלאה, כדי לא לפתוח מחדש ישנים
      const age = Date.now() - new Date(lead.created_time).getTime();
      if (new Date(lead.created_time) >= CREATE_FROM && age > 8 * 60_000 && fields.phone_number && !skipPhones.has(norm(fields.phone_number))) {
        const form = forms.get(lead.formId)!;
        const answers = form.questions
          .filter((q) => fields[q.key] && !['full_name', 'phone_number', 'email', 'first_name', 'last_name', 'שם_מלא', 'מספר_טלפון', 'מספר_whatsapp'].includes(q.key))
          .map((q) => q.options.get(fields[q.key]) || fields[q.key]);
        missing.push({ name: fields.full_name || fields.phone_number, phone: fields.phone_number, email: fields.email, knowledge: answers.join(' · '), ad: lead.ad_name, form: form.name });
      }
      continue;
    }
    const form = forms.get(lead.formId)!;

    // תשובות לשאלות שאינן שם/נייד/מייל - בטקסט שהליד ראה
    const answers = form.questions
      .filter((q) => fields[q.key] && !['full_name', 'phone_number', 'email', 'first_name', 'last_name', 'שם_מלא', 'מספר_טלפון', 'מספר_whatsapp'].includes(q.key))
      .map((q) => q.options.get(fields[q.key]) || fields[q.key]);

    const changes: Record<string, string> = {};
    const setIfEmpty = (colId: string | undefined, value: string | undefined) => {
      if (colId && value && !item.values[colId]) changes[colId] = value;
    };
    setIfEmpty(knowledgeCol, answers.join(' · '));
    setIfEmpty(formNameCol, form.name);
    setIfEmpty(platformCol, PLATFORM_LABEL[lead.platform || ''] || lead.platform);
    // שם המודעה = איזה סרטון הביא את הליד. מחליפים רק את הערך הכללי שהאוטומציה של מאנדיי שמה
    const curCampaign = campaignCol ? item.values[campaignCol] || '' : '';
    const isGenericCampaign = !curCampaign || curCampaign === GENERIC_CAMPAIGN_VALUE || (curCampaign.includes('סרטונים') && curCampaign.includes('12.2026') && !curCampaign.includes('·'));
    if (campaignCol && lead.ad_name && isGenericCampaign) {
      changes[campaignCol] = `${GENERIC_CAMPAIGN_VALUE} · ${lead.ad_name}`;
    }
    if (Object.keys(changes).length) updates.push({ itemId: item.id, changes });
  }

  if (!dryRun && toRemoveGroup.length) {
    const g2 = await monday(`query ($b: ID!) { boards(ids: [$b]) { groups { id title } } }`, { b: BOARD_ID });
    const removeGroupId = g2.boards[0].groups.find((x: { title: string }) => x.title.trim() === 'הסר - מדברים עסקאות')?.id;
    if (removeGroupId) {
      for (const id of [...new Set(toRemoveGroup)]) {
        await monday(`mutation ($i: ID!, $g: String!) { move_item_to_group(item_id: $i, group_id: $g) { id } }`, { i: id, g: removeGroupId }).catch(() => {});
      }
    }
  }

  let created = 0;
  if (!dryRun && missing.length) {
    const g = await monday(`query ($b: ID!) { boards(ids: [$b]) { groups { id title } } }`, { b: BOARD_ID });
    const groupId = g.boards[0].groups.find((x: { title: string }) => x.title.trim() === 'לידים חדשים')?.id;
    const emailCol = columns.find((c) => c.type === 'email')?.id;
    for (const m of missing) {
      const digits = m.phone.replace(/\D/g, '');
      const vals: Record<string, unknown> = {};
      if (phoneCol) vals[phoneCol] = { phone: digits.startsWith('0') ? `972${digits.slice(1)}` : digits, countryShortName: 'IL' };
      if (emailCol && m.email) vals[emailCol] = { email: m.email, text: m.email };
      if (knowledgeCol && m.knowledge) vals[knowledgeCol] = m.knowledge;
      if (campaignCol) vals[campaignCol] = m.ad ? `${GENERIC_CAMPAIGN_VALUE} · ${m.ad}` : GENERIC_CAMPAIGN_VALUE;
      if (formNameCol && m.form) vals[formNameCol] = m.form;
      const res = await monday(
        `mutation ($b: ID!, $g: String, $n: String!, $v: JSON) { create_item(board_id: $b, group_id: $g, item_name: $n, column_values: $v) { id } }`,
        { b: BOARD_ID, g: groupId || null, n: m.name, v: JSON.stringify(vals) }
      );
      // אותו שם מלא (2 מילים+) כבר קיים בלוח עם נייד אחר - כנראה אותו אדם עם מספר נוסף (איתן פאר, 13.12). מסמנים בכרטיס
      const nm = m.name.trim();
      const twin = nm.split(/\s+/).length >= 2 ? items.find((i) => i.name.trim() === nm) : undefined;
      if (twin && res?.create_item?.id) {
        await monday(`mutation ($i: ID!, $t: String!) { create_update(item_id: $i, body: $t) { id } }`, { i: res.create_item.id, t: `ייתכן ליד כפול: כבר יש כרטיס בשם "${nm}" בקבוצה "${twin.group.trim()}" עם נייד אחר (${twin.values[phoneCol || ''] || ''}).` }).catch(() => {});
      }
      created++;
    }
  }

  if (!dryRun) {
    for (const u of updates) {
      await monday(
        `mutation ($b: ID!, $i: ID!, $v: JSON!) { change_multiple_column_values(board_id: $b, item_id: $i, column_values: $v) { id } }`,
        { b: BOARD_ID, i: u.itemId, v: JSON.stringify(u.changes) }
      );
    }
  }

  if (!dryRun) {
    const keep = Array.from(new Set([...freshIds, ...doneIds])).slice(0, 300);
    await supabaseAdmin.from('admin_kv').upsert({ key: 'meta-leads-synced', value: JSON.stringify(keep), updated_at: new Date().toISOString() });
  }

  return {
    leads: leads.length,
    updated: updates.length,
    notInMonday,
    created,
    toCreate: missing.map((m) => m.name),
    columns: { knowledgeCol: !!knowledgeCol, formNameCol: !!formNameCol, platformCol: !!platformCol, campaignCol: !!campaignCol, leadIdCol: !!leadIdCol },
    questions: [...forms.entries()].map(([id, f]) => ({ id, form: f.name, questions: f.questions.map((q) => ({ key: q.key, label: q.label, options: [...q.options.entries()] })) })),
    dryRun,
    ...(dryRun ? { recent } : {}),
  };
}
