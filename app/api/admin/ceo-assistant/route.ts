import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';

async function requireAdmin(request: Request) {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: profile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return profile?.role === 'admin' ? user : null;
}

// אוסף את הנתונים האמיתיים שהלוח עצמו מציג (שירן 8.12: התשובות היו על טבלאות ישנות שהיא לא משתמשת בהן -
// "אוטומציה שלא רצה", "יעדים בלי נתונים" - ולא על מה שבאמת מחכה לה). עכשיו: סקירת הבוקר, "לעשות היום",
// התורים בעמוד הלידים (לידים חדשים, מנויים חדשים), הזמנות לערוץ, יעדים עם מספרים אמיתיים,
// כסף בסכנה וסוכנים שנכשלו. כל מקור נשלף בנפרד - אם אחד נופל, השאר ממשיכים ונאמר שחסר.
const ilDate = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

async function internal(request: Request, path: string): Promise<any | null> {
  try {
    const res = await fetch(new URL(path, request.url), { headers: { Authorization: request.headers.get('Authorization') || '' }, cache: 'no-store', signal: AbortSignal.timeout(25000) });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

async function gatherRealContext(request: Request) {
  const now = new Date();
  const today = ilDate(now);
  const since24 = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();

  const [reviewRes, ceoTasksRes, boardRes, runsRes, decisionsRes, trialRes, metrics, leadsJ, warmJ, membersJ] = await Promise.all([
    supabaseAdmin.from('daily_reviews').select('review_date, headline, numbers, agents_did, social_ads, calendar').order('review_date', { ascending: false }).limit(1).maybeSingle(),
    supabaseAdmin.from('ceo_tasks').select('title, note, dept, due_date, urgent').is('done_at', null).is('deleted_at', null).order('due_date'),
    supabaseAdmin.from('board_items').select('kind, title, detail, person_name, priority').is('resolved_at', null).order('priority'),
    supabaseAdmin.from('agent_runs').select('agent_key, status, summary, needs_shiran, ran_at').gte('ran_at', since24).order('ran_at', { ascending: false }),
    supabaseAdmin.from('decisions').select('title, status, updated_at').eq('status', 'doing'),
    supabaseAdmin.from('trial_watch').select('needs_shiran, level, summary, user_id, profiles(full_name)'),
    internal(request, '/api/admin/ceo-metrics'),
    internal(request, '/api/admin/new-leads'),
    internal(request, '/api/admin/warm-outreach'),
    internal(request, '/api/admin/new-members'),
  ]);

  const L: string[] = [];
  L.push(`עכשיו: ${now.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}`);

  const r = reviewRes.data;
  L.push('', '## סקירת הבוקר');
  if (r) {
    L.push(`(${r.review_date}${r.review_date === today ? ', של היום' : ', לא של היום - ייתכן שהסקירה של היום עוד לא נכתבה'})`);
    if (r.headline) L.push(`הדבר הכי חשוב לפי הסקירה: ${r.headline}`);
    for (const k of ['calendar', 'numbers', 'agents_did', 'social_ads'] as const) {
      const v = (r as any)[k];
      if (v) L.push(`${{ calendar: 'יומן היום', numbers: 'מספרים', agents_did: 'מה הצוות עשה', social_ads: 'סושיאל וקמפיין' }[k]}: ${Array.isArray(v) ? v.join(' | ') : String(v)}`);
    }
  } else L.push('אין סקירה.');

  const tasks = ceoTasksRes.data || [];
  const due = tasks.filter((t) => !t.due_date || t.due_date <= today);
  L.push('', `## "לעשות היום" בלוח (משימות שלה): ${due.length} להיום/באיחור, ${tasks.length - due.length} לימים הבאים`);
  due.forEach((t) => L.push(`- ${t.urgent ? '[דחוף - כסף] ' : ''}${t.title}${t.due_date && t.due_date < today ? ` (באיחור, מ-${t.due_date})` : ''}${t.note ? ` — ${String(t.note).split('\n')[0]}` : ''}`));

  const board = boardRes.data || [];
  L.push('', `## כסף בסכנה (חיובים שנכשלו / ביטולים פתוחים): ${board.length || 'אין'}`);
  board.forEach((b) => L.push(`- ${b.title}${b.person_name ? ` (${b.person_name})` : ''}${b.detail ? ` — ${b.detail}` : ''}`));

  const tw = (trialRes.data || []) as any[];
  L.push('', `## כרטיס "החודש הראשון ב-₪1" בראש הלוח: ${tw.length} מנויי ₪1 לפני החיוב הראשון, ${tw.filter((t) => t.needs_shiran).length} צריכים אותה עכשיו`);
  tw.filter((t) => t.needs_shiran || t.level === 'red').forEach((t) => L.push(`- ${t.profiles?.full_name || ''} (${t.level === 'red' ? 'אדום' : t.level === 'orange' ? 'כתום' : 'ירוק'}${t.needs_shiran ? ', מחכה לה' : ''}): ${t.summary || ''}`));

  L.push('', '## עמוד "לידים חדשים" - מה מחכה לה שם עכשיו');
  if (leadsJ?.leads) {
    const leads = leadsJ.leads as { step: number; name: string }[];
    const first = leads.filter((l) => l.step === 1 || l.step === 6);
    L.push(`- לידים חדשים שמחכים להודעה ראשונה: ${first.length}${first.length ? ` (${first.slice(0, 8).map((l) => l.name).join(', ')})` : ''}`);
    L.push(`- לידים להודעת המשך: ${leads.length - first.length}`);
    L.push(`- לידים שהפעילו התראות: ${(leadsJ.onPushLeads || []).length}${(leadsJ.onPushLeads || []).length ? ` (${leadsJ.onPushLeads.map((x: any) => x.name).join(', ')})` : ''}`);
  } else L.push('- הלידים ממאנדיי לא נטענו כרגע (לא ידוע).');
  if (membersJ?.members) {
    const m = membersJ.members as { name: string; stage: string; groupAdded: boolean; groupInvitedAt: string | null; welcomeSentAt: string | null; loggedIn: boolean; onPush: boolean }[];
    L.push(`- מנויים חדשים שמחכים לה: ${m.length}${m.length ? ' - ' + m.map((x) => `${x.name}: ${x.stage === 'nudge' ? 'תזכורת (עוד לא נכנס/לא הפעיל התראות)' : (!x.welcomeSentAt ? 'הודעת פתיחה (עם לינק לערוץ)' : 'בסדר')}`).join('; ') : ''}`);
  } else L.push('- מנויים חדשים: לא נטען כרגע.');
  // 16.12: קבוצת הווטסאפ נסגרה; במקום פנייה אישית - הזמנות לערוץ במנות של 30 (שירן שולחת בעצמה)
  {
    const { count: invSent } = await supabaseAdmin.from('channel_invites').select('pos', { count: 'exact', head: true }).not('sent_at', 'is', null);
    const { count: invAll } = await supabaseAdmin.from('channel_invites').select('pos', { count: 'exact', head: true });
    L.push(`- הזמנות לערוץ הווטסאפ: נשלחו ${invSent ?? 0} מתוך ${invAll ?? 0} (מנות של 30, עד 2 מנות ביום).`);
  }
  void warmJ;

  L.push('', '## יעדים (מספרים אמיתיים, כמו בלוח)');
  const goals = (metrics?.goals || []) as { label: string; target: number; unit: string; current: number | null; direction?: string }[];
  if (goals.length) goals.forEach((g) => L.push(`- ${g.label}: ${g.current ?? 'אין עדיין נתון'} מתוך ${g.target} ${g.unit}${g.direction === 'down' ? ' (כאן נמוך יותר = טוב)' : ''}`));
  else L.push('- היעדים לא נטענו כרגע.');
  L.push('- התוכנית מ-16.12: קבוצת הווטסאפ נסגרה (15.12) והוחלפה בערוץ. קמפיין "התראות בחינם" (₪100 ביום עד 31.12) מביא לידים שמשאירים שם ומייל ומקבלים את מסלול הסוחר במייל. מבצע: 30 הרשמות ₪1 עד 31.12.');

  const runs = runsRes.data || [];
  const bad = runs.filter((x) => x.status === 'error' || x.status === 'warn');
  const needs = runs.filter((x) => x.needs_shiran);
  L.push('', `## הצוות (סוכנים) ב-24 שעות: ${runs.length} דיווחים, ${bad.length} עם בעיה, ${needs.length} מחכים לה`);
  [...new Map([...bad, ...needs].map((x) => [x.agent_key + x.summary, x])).values()].slice(0, 8).forEach((x) => L.push(`- ${x.agent_key} (${x.status}${x.needs_shiran ? ', מחכה לה' : ''}): ${x.summary}`));

  const stale = (decisionsRes.data || []).filter((d) => now.getTime() - new Date(d.updated_at).getTime() > 7 * 24 * 3600 * 1000);
  if (stale.length) L.push('', `## החלטות בביצוע שתקועות מעל שבוע: ${stale.map((d) => d.title).join('; ')}`);

  return L.join('\n');
}

const SYSTEM_PROMPT = `את "עוזרת המנכ"לית" של שירן דימור (מסחר אחראי במניות, shirandimor.com). את מכירה את העסק כמו ראש מטה טובה: יודעת מה באמת מזיז כסף ומנויים, ואומרת לה בדיוק מה לעשות ואיפה.

איך העסק עובד עכשיו (רקע קבוע):
- היעד הכי חשוב עד 31.12: מנויים חדשים במבצע ₪1. הדרך: לידים חמים ← הודעה אישית בווטסאפ (היא שולחת בעצמה מכפתור בלוח) ← הרשמה.
- הכול בלוח: כרטיס "החודש הראשון ב-₪1" בראש הלוח (כל מנוי ₪1 עד החיוב, מי צריך אותה), "לעשות היום" בדף הבית, ועמוד "📲 לידים חדשים" (מנויים חדשים לקבל בברכה, ולכל ליד חדש הודעה ראשונה אחת עם לינק לערוץ ולאתר). עמוד "📣 הערוץ" - עדכון הבוקר ו-3-4 סטוריז ביום, עמוד "📨 הזמנות לערוץ" - מנות של 30, ועמוד "💬 קבוצת העדכונים" - הודעה מוכנה ביום שלה. קבוצת הווטסאפ "מדברים עסקאות" נסגרה ב-15.12 - לא להציע להוסיף אנשים לקבוצה.
- הסוכנים עושים את השאר לבד. היא מאשרת רק כסף, מיילים לרשימות ושינויים באתר. אף פעם לא לשלוח אותה לעשות עבודה טכנית או לבדוק מערכות - זה של הצוות.

כללי ברזל:
1. עברית מלאה, חמה ומקצועית, במילים של כל יום. בלי מונחים באנגלית.
2. רק מהנתונים שלמטה. לא להמציא מספרים, שמות או סיבות. אם משהו לא נטען - להגיד במשפט קצר, לא לבנות עליו.
3. סדר עדיפויות: (א) כסף בסכנה ומשימות דחופות; (ב) אנשים שמחכים לה עכשיו - מנויים חדשים, לידים חדשים (כל שעה שעוברת מקררת אותם); (ג) הפעולות שמקדמות את היעד - הזמנות לערוץ, הסטוריז בערוץ, הודעות קבוצת העדכונים; (ד) מה שהצוות מבקש ממנה. תקלות של סוכנים - רק אם הן משפיעות על משהו שהיא צריכה לדעת, ובמשפט אחד ("הצוות מטפל").
4. כל פריט = שורה אחת או שתיים: מה לעשות (פועל בהתחלה, עם שמות ומספרים), למה עכשיו, ואיפה בלוח. בלי כותרות "עובדה / ניתוח / המלצה".
5. לא למלא מספר: אם שואלים על 5 ויש 3 אמיתיים - לתת 3 ולהגיד שזה הכול. לא להפוך דבר תקין לבעיה.
6. תמציתי: בלי הקדמות, בלי סיכום בסוף, בלי לחזור על הנתונים.
7. אסור לטעון שביצעת פעולה. כשיש משימה קונקרטית שלא קיימת כבר ב"לעשות היום" - אפשר להציע אותה עם propose_action (kind: task), והיא תיכנס ל"לעשות היום" רק אם שירן תאשר.
8. לא לכתוב "את/ה" ושום לוכסן כזה.`;

const TOOLS = [
  {
    name: 'propose_action',
    description: 'הצעת פעולה קונקרטית ליצירת רשומה אמיתית במערכת (משימה, פרויקט, החלטה או רעיון). הפעולה לא מתבצעת אוטומטית - היא רק מוצגת לשירן כהצעה, והיא זו שמחליטה אם לאשר ולבצע.',
    input_schema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['task', 'decision', 'idea'], description: 'task = משימה ל"לעשות היום" (כמעט תמיד זה)' },
        title: { type: 'string', description: 'שם/כותרת הרשומה' },
        description: { type: 'string', description: 'תיאור קצר, לא חובה' },
        dept: { type: 'string', enum: ['שיווק', 'מכירות', 'מנויים', 'תוכן', 'ליווי', 'כללי'], description: 'מחלקה, למשימה' },
        due_at: { type: 'string', description: 'תאריך יעד מוצע בפורמט YYYY-MM-DD, לא חובה' },
      },
      required: ['kind', 'title'],
    },
  },
];

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'not_connected', message: 'העוזרת עדיין לא מחוברת - חסר מפתח API בשרת.' }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));
  const { messages } = body as { messages?: { role: 'user' | 'assistant'; content: string }[] };
  if (!Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json({ error: 'חסרה שאלה' }, { status: 400 });
  }

  let context: string;
  try {
    context = await gatherRealContext(request);
  } catch (e) {
    console.error('ceo-assistant: שגיאה באיסוף נתוני המערכת', e);
    return NextResponse.json({ error: 'שגיאה בשליפת נתוני המערכת' }, { status: 500 });
  }

  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model,
        max_tokens: 2000,
        system: [{ type: 'text', text: `${SYSTEM_PROMPT}\n\n--- נתוני המערכת (עכשיו) ---\n${context}`, cache_control: { type: 'ephemeral' } }],
        messages,
        tools: TOOLS,
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.error('ceo-assistant: שגיאה מ-Anthropic', res.status, text);
      return NextResponse.json({ error: 'שגיאה בפנייה לעוזרת' }, { status: 502 });
    }

    const data = await res.json();
    const blocks: { type: string; text?: string; name?: string; input?: Record<string, unknown> }[] = data?.content || [];
    const reply = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    const proposals = blocks
      .filter((b) => b.type === 'tool_use' && b.name === 'propose_action')
      .map((b) => b.input);
    return NextResponse.json({ reply, proposals });
  } catch (e) {
    console.error('ceo-assistant: שגיאה כללית', e);
    return NextResponse.json({ error: 'שגיאה בפנייה לעוזרת' }, { status: 500 });
  }
}
