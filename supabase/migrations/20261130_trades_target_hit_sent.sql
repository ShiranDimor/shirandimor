-- מקביל ל-stop_loss_alert_sent, אבל לכיוון ההפוך (יעד רווח) - מסמן עסקה שכבר נסגרה
-- אוטומטית בהגיעה ליעד הרווח (target_price) כדי שלא תיסגר שוב/תיבדק שוב בכל ריענון מחיר.
-- שם השדה נשאר "_sent" מההיסטוריה (ר' stop_loss_alert_sent) גם שאין יותר מייל/התראת-ניהול
-- בפועל - זה עדיין בדיוק מה שהוא מייצג: "כבר טיפלנו בחציית הנקודה הזו"
alter table trades add column if not exists target_hit_sent boolean not null default false;
