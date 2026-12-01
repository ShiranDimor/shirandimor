// Layout משותף לכל אזור האדמין. מערכת "שיחות מכירה" (sales-leads) הוסרה ב-1.12.2026 -
// הלידים מנוהלים ממאנדיי ומלוח הבקרה (app/admin/page.tsx). הטבלאות sales_leads נשארו במסד.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
