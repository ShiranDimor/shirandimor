-- שומר את קישור הכניסה המקורי (action_link) שלם, לא רק את ה-token_hash שחולץ ממנו - כדי
-- שאפשר יהיה לשלוח שוב בדיוק את אותו קוד/קישור במקום ליצור חדש כשמישהו/י מבקש/ת קוד כניסה
-- פעמיים בסמוך (ר' lib/instantLogin.ts - יצירת magiclink חדש מבטלת את הקודם אצל Supabase,
-- מה שגרם לכניסה אמיתית להיכשל עם "otp_expired" על קוד בן דקות ספורות בלבד)
alter table login_codes add column if not exists action_link text;
