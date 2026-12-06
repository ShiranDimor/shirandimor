// Layout משותף לכל אזור האדמין. מערכת "שיחות מכירה" (sales-leads) הוסרה ב-1.12.2026 -
// הלידים מנוהלים ממאנדיי ומלוח הבקרה (app/admin/page.tsx). הטבלאות sales_leads נשארו במסד.
// AdminNav: סרגל עבודה קבוע (התיק, מודעות, שיעורים...) בראש כל עמוד אדמין.
import AdminNav from './AdminNav';
import AdminRefresh from '@/components/admin/AdminRefresh';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <><AdminNav />{children}<AdminRefresh /></>;
}
