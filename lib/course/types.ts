// "המסלול" - מסלול הלמידה למנויים (שירן 3.12): תחנות שנפתחות אחת אחרי השנייה, בכל תחנה שיעור
// מונפש (סצנות) ואחריו בדיקה קצרה שחייבים לעבור. אחיד לגמרי: בלי צילום ובלי קול - שקופיות,
// גרפים מונפשים ודוגמאות מספריות. מונחים בטקסט מסומנים [[מונח]] ונפתחים בלחיצה (ר' glossary.ts)

export type ChartPreset = 'uptrend' | 'downtrend' | 'range' | 'energyBall' | 'failedBreakdown' | 'failedBreakout' | 'tradePlan' | 'shortPlan' | 'gap';

export type ChartLine = { y: number; label: string; tone: 'support' | 'resistance' | 'entry' | 'stop' | 'target' | 'neutral' };

export type Visual =
  | { type: 'chart'; preset: ChartPreset; lines?: ChartLine[]; note?: string }
  | { type: 'alert'; symbol: string; direction: 'long' | 'short'; entry: number; maxEntry?: number; stop: number; target: number; half?: boolean }
  | { type: 'ticket'; side: 'קנייה' | 'מכירה'; order: 'מרקט' | 'לימיט' | 'סטופ'; symbol: string; qty: number; price?: number; note?: string }
  | { type: 'calc'; rows: [string, string][]; result: [string, string] }
  | { type: 'versus'; left: { title: string; points: string[] }; right: { title: string; points: string[] } }
  | { type: 'terms'; items: string[] }
  | { type: 'big'; text: string; sub?: string }
  | { type: 'steps'; items: string[] };

export type Scene = { title: string; text: string; visual?: Visual };

export type QuizQuestion = { q: string; options: string[]; correct: number; why: string; visual?: Visual };

export type Station = {
  key: string;
  title: string;
  short: string; // משפט אחד: מה לומדים כאן
  scenes: Scene[];
  quiz: QuizQuestion[];
};
