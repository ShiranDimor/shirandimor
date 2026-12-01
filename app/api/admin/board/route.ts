import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/instantLogin';
import { computeBoard, resolveBoardItems, updateGoalTarget, confirmAllGoals } from '@/lib/board';

export const dynamic = 'force-dynamic';

async function requireAdmin(request: Request) {
  const token = (request.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await supabaseAdmin.auth.getUser(token);
  if (!user) return null;
  const { data: profile } = await supabaseAdmin.from('profiles').select('role').eq('id', user.id).single();
  return profile?.role === 'admin' ? user : null;
}

// GET - כל מה שלוח הבקרה צריך (מספרים, מה מחכה היום, הסקירה היומית). ר' lib/board.ts
export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  try {
    return NextResponse.json(await computeBoard());
  } catch (e) {
    console.error('שגיאה בחישוב לוח הבקרה', e);
    return NextResponse.json({ error: 'לא הצלחנו לטעון את לוח הבקרה' }, { status: 500 });
  }
}

// POST {resolve: number[]} - סימון פריטים שמורים כ"טופל" | {goal: {key, target}} - עדכון יעד
export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return NextResponse.json({ error: 'אין הרשאת ניהול' }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  if (body?.confirmGoals) {
    await confirmAllGoals();
    return NextResponse.json({ ok: true });
  }
  if (body?.goal?.key) {
    await updateGoalTarget(String(body.goal.key), Number(body.goal.target));
    return NextResponse.json({ ok: true });
  }
  const ids = Array.isArray(body?.resolve) ? body.resolve.map(Number).filter(Number.isFinite) : [];
  await resolveBoardItems(ids);
  return NextResponse.json({ ok: true });
}
