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

// אוסף את כל הנתונים האמיתיים שהעוזרת יכולה להתבסס עליהם - שום דבר מומצא, הכל נשלף ישירות
// מהטבלאות האמיתיות ברגע הקריאה עצמה, כדי שהתשובה תמיד תשקף את המצב העדכני
async function gatherRealContext() {
  const now = new Date();

  const [tasksRes, projectsRes, decisionsRes, areasRes, ideasRes, goalsRes, automationRes, subscribersRes] = await Promise.all([
    supabaseAdmin.from('tasks').select('id, title, status, priority, due_at, owner_name, business_area_id, project_id'),
    supabaseAdmin.from('projects').select('id, name, status, progress_pct, due_at, owner_name, business_area_id'),
    supabaseAdmin.from('decisions').select('id, title, status, requested_by, created_at').eq('status', 'pending'),
    supabaseAdmin.from('business_areas').select('id, name, owner_name, status'),
    supabaseAdmin.from('ideas').select('id, title, status, priority, domain').neq('status', 'rejected'),
    supabaseAdmin.from('goals').select('id, name, target_value, current_value, unit, period'),
    supabaseAdmin.from('automation_rules').select('key, name, enabled, last_run_at').eq('is_sequence_step', false),
    supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'subscriber').eq('subscription_status', 'active'),
  ]);

  const tasks = tasksRes.data || [];
  const projects = projectsRes.data || [];
  const decisions = decisionsRes.data || [];
  const areas = areasRes.data || [];
  const ideas = ideasRes.data || [];
  const goals = goalsRes.data || [];
  const automations = automationRes.data || [];
  const areaNameById = new Map(areas.map((a) => [a.id, a.name]));

  const openTasks = tasks.filter((t) => !['done', 'cancelled'].includes(t.status));
  const overdueTasks = openTasks.filter((t) => t.due_at && new Date(t.due_at) < now);
  const atRiskProjects = projects.filter((p) => ['at_risk', 'blocked'].includes(p.status));
  const staleAutomations = automations.filter((a) => a.enabled && (!a.last_run_at || now.getTime() - new Date(a.last_run_at).getTime() > 8 * 24 * 60 * 60 * 1000));
  const noOwnerTasks = openTasks.filter((t) => !t.owner_name);

  const lines: string[] = [];
  lines.push(`זמן הנתונים: ${now.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}`);
  lines.push('');
  lines.push(`תחומי העסק (${areas.length}): ${areas.map((a) => `${a.name} (אחראי/ת: ${a.owner_name}, סטטוס: ${a.status})`).join('; ') || 'אין עדיין'}`);
  lines.push('');
  lines.push(`משימות פתוחות: ${openTasks.length}, מתוכן ${overdueTasks.length} באיחור, ${noOwnerTasks.length} ללא אחראי/ת.`);
  if (overdueTasks.length) lines.push(`משימות באיחור: ${overdueTasks.map((t) => `"${t.title}" (${areaNameById.get(t.business_area_id || '') || 'ללא תחום'}, יעד: ${t.due_at ? new Date(t.due_at).toLocaleDateString('he-IL') : '—'}, אחראי/ת: ${t.owner_name || 'אין'})`).join('; ')}`);
  lines.push('');
  lines.push(`פרויקטים: ${projects.length} סה"כ, ${atRiskProjects.length} בסיכון/חסומים.`);
  if (atRiskProjects.length) lines.push(`פרויקטים בסיכון: ${atRiskProjects.map((p) => `"${p.name}" (${p.status}, ${p.progress_pct}% הושלם)`).join('; ')}`);
  lines.push('');
  lines.push(`החלטות הממתינות לאישור: ${decisions.length}${decisions.length ? ' - ' + decisions.map((d) => `"${d.title}"`).join('; ') : ''}`);
  lines.push('');
  lines.push(`אוטומציות: ${automations.filter((a) => a.enabled).length} פעילות מתוך ${automations.length}, ${staleAutomations.length} לא רצו מעל שבוע.`);
  if (staleAutomations.length) lines.push(`אוטומציות שדורשות בדיקה: ${staleAutomations.map((a) => `"${a.name}" (רצה לאחרונה: ${a.last_run_at ? new Date(a.last_run_at).toLocaleDateString('he-IL') : 'מעולם לא'})`).join('; ')}`);
  lines.push('');
  lines.push(`רעיונות פתוחים: ${ideas.length}${ideas.length ? ' - ' + ideas.map((i) => `"${i.title}" (${i.status})`).join('; ') : ''}`);
  lines.push('');
  lines.push(`יעדים מוגדרים: ${goals.length}${goals.length ? ' - ' + goals.map((g) => `"${g.name}": ${g.current_value ?? '—'}/${g.target_value ?? '—'} ${g.unit || ''}`).join('; ') : ''}`);
  lines.push('');
  lines.push(`מנויים פעילים באתר כרגע (נתון אמיתי מטבלת המנויים): ${subscribersRes.count ?? '—'}`);

  return lines.join('\n');
}

const SYSTEM_PROMPT = `את/ה "העוזרת הניהולית" של שירן דימור - עוזרת חכמה שמחוברת לנתוני העסק האמיתיים שלה ("חדר הבקרה של שירן"), בתוך אזור הניהול של האתר shirandimor.com.

כללי ברזל:
1. כל התשובות שלך תמיד בעברית מלאה, ברורה ומקצועית.
2. מותר לך להתבסס *רק* על הנתונים שסופקו לך למטה תחת "נתוני המערכת" - אסור בהחלט להמציא נתונים, מספרים, שמות או עובדות שלא מופיעים שם. אם אין מספיק מידע לענות על משהו - תגידי את זה בפירוש ("אין לי מספיק מידע על זה כרגע").
3. הפרידי בבירור בין: עובדות מהמערכת (מה שכתוב בנתונים), ניתוח (הסקת מסקנות מהעובדות), והמלצות (מה שהיית מציעה לעשות) - כשרלוונטי.
4. אסור לך לטעון שפעולה כלשהי בוצעה בפועל (למשל "יצרתי משימה", "שלחתי הודעה") - את יכולה רק *להציע* פעולות כאלה, לא לבצע אותן. כל פעולה שמשנה נתונים דורשת אישור מפורש של שירן ומתבצעת רק דרך הממשק עצמו, לא על ידך.
5. היי תמציתית וממוקדת - לא לחזור על כל הנתונים בכל תשובה, רק מה שרלוונטי לשאלה.
6. אם השאלה כללית ("מה מצב העסק?") - תני תמונת מצב קצרה וממוקדת, לא רשימה ארוכה של הכל.
7. כשאת ממליצה על פעולה קונקרטית וספציפית שניתן לבצע במערכת (יצירת משימה/פרויקט/החלטה/רעיון) - תמיד השתמשי בכלי propose_action כדי להציע אותה כהצעה מובנית, בנוסף לכל הסבר בטקסט. אל תסתפקי בלתאר את הפעולה רק במילים. ה-kind חייב להיות task/project/decision/idea בלבד. אם מתאים לשייך לתחום עסק, use business_area_name עם שם מדויק מתוך רשימת תחומי העסק האמיתית שסופקה לך - לא שם מומצא.`;

const TOOLS = [
  {
    name: 'propose_action',
    description: 'הצעת פעולה קונקרטית ליצירת רשומה אמיתית במערכת (משימה, פרויקט, החלטה או רעיון). הפעולה לא מתבצעת אוטומטית - היא רק מוצגת לשירן כהצעה, והיא זו שמחליטה אם לאשר ולבצע.',
    input_schema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['task', 'project', 'decision', 'idea'], description: 'סוג הרשומה המוצעת' },
        title: { type: 'string', description: 'שם/כותרת הרשומה' },
        description: { type: 'string', description: 'תיאור קצר, לא חובה' },
        business_area_name: { type: 'string', description: 'שם מדויק של תחום עסק קיים מהרשימה שסופקה, אם רלוונטי - לא חובה' },
        owner_name: { type: 'string', description: 'אחראי/ת מוצע/ת, לא חובה' },
        priority: { type: 'string', enum: ['critical', 'high', 'medium', 'low'], description: 'רלוונטי רק אם kind הוא task' },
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
    context = await gatherRealContext();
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
        max_tokens: 1024,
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
