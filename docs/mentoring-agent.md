# סוכן הליווי האישי - ספר ההפעלה

שירן (14.12.2026): "המצגת והשיעור של נטע אמורים לעלות עם המשימות והסיכום לשיעור שהיה לו היום".
אחרי כל שיעור ליווי אישי, הסוכן מעלה הכול לאזור האישי של התלמיד באתר - בלי ששירן תצטרך לעשות משהו.

## כללים קשיחים
- רק בחשבון דימור (shiran@shirandimor.com). אף פעם לא dizi.
- לא נוגעים בווטסאפ. לא שולחים לתלמיד הודעות בשם שירן.
- הסרטון ביוטיוב תמיד **לא-רשום** (unlisted). אף פעם לא ציבורי.
- תמלול/הקלטה של שיעור פרטי לא נשמרים בריפו (הוא ציבורי) ולא כ-artifact של GitHub.
- עותק זמני בדרייב (copy_file + share anyoneWithLink reader) - ותמיד trash_file אחרי שהעבודה נגמרה.
- טקסט לתלמיד: בקול של שירן, חם וישיר, פונים אליו בלשון זכר (התלמיד הנוכחי: נטע רון), בלי "כאן שירן".
- תלמיד: mentoring_students (נטע רון = student_id 58df4b70-84cf-41a3-af77-4d8006dffb96).

## מתי
לפי בקשה: שירן מעדכנת שהיה שיעור (14.12: "רק שיש שיעור עם נטע אני אעדכן"). מזהים את השיעור לפי תיקיית Meet בדרייב בשם "<שם התלמיד> - שיעור N\6 - <תאריך>"
שיש בה קובץ Recording (mp4), ושאין לו עדיין ב-mentoring_sessions שורה עם video_url לאותו lesson_number.

## השלבים
1. **סרטון**: copy_file להקלטה ("TEMP mentoring upload <slug>-N - delete after"), share anyoneWithLink reader.
   push לענף `lesson-job/<slug>-<N>` עם lesson-job.json:
   `{"drive_id":"<copy>","title":"<שם> - שיעור N/6 - ליווי אישי","description":"שיעור N מתוך 6 בליווי האישי: <נושא>.","tier":"subscriber","mentoring":{"studentId":"<id>","lessonNumber":N,"heldAt":"YYYY-MM-DD"}}`
   ה-workflow lesson-upload עורך, מוסיף כתוביות בעברית, מעלה ליוטיוב לא-רשום ושומר video_url בשורת השיעור.
   שם הסרטון תמיד באותו פורמט: "נטע רון - שיעור N/6 - ליווי אישי".
2. **תמלול**: push לענף `reel-job/tL<DDMM>-<slug>` עם reel-job.json
   `{"mode":"transcribe","drive_id":"<copy>","live_key":"L<DDMM>","title":"שיעור פרטי L<DDMM> (לשימוש פנימי - בלי פנים/שם של התלמיד)"}`.
   התמלול נשמר ב-reel_sources (live_key). התמלול של Gemini בדרייב לא שמיש לעברית - לא להסתמך עליו.
3. **מצגת**: Artifact list - מצגת Slides בשם "ליווי אישי – מפגש N: ...". Artifact read על project/deck.json, project/deck.css
   ו-project/slides/*.html. לחבר את השקפים לפי order (להחליף &#8235;/&#8236; בתווים עצמם, לכווץ שורות),
   ולשלוח דרך pg_net POST ל-https://www.shirandimor.com/api/internal/mentoring-slides עם Authorization: Bearer PG_CRON_SECRET
   וגוף `{"studentId","lessonNumber","slidesHtml","css"}` - השרת מפיק PDF (1920x1080), מעלה ל-bucket הפרטי ומצמיד לשיעור.
   השורה ב-mentoring_sessions צריכה להתקיים קודם (insert עם title ו-held_at אם אין).
4. **סיכום, נקודות ומשימות** (אחרי שהתמלול מוכן): לקרוא את התמלול מ-reel_sources ואת המצגת. לכתוב מה **באמת** נאמר בשיעור
   (לא רק מה שהיה במצגת):
   - `summary`: 2 פסקאות, גוף ראשון רבים ("עברנו", "דיברנו"), כמו בשיעורים 1-2.
   - `key_points`: 8-17 נקודות קצרות, עובדתיות, מה שחשוב לזכור.
   - `mentoring_tasks`: המשימות עד השיעור הבא (ממה שסוכם בשיעור + שקף המשימות), status 'open', session_id של השיעור,
     title קצר + details ברור מה לעשות ומה לצרף.
5. **בדיקה פעמיים**: שהסרטון נפתח (oembed), שה-PDF קיים ב-storage, שאין סתירה בין הסיכום לתמלול, בלי לוכסנים.
6. **ניקוי**: trash_file לעותק הזמני.
7. **דיווח**: agent_runs ('mentoring', 'ok', '<שם> שיעור N: סרטון, מצגת, סיכום ו-X משימות באזור האישי', false).
   ופוש אחד לשירן: "📚 שיעור N של <שם> עלה לאזור האישי" עם url /admin/mentoring.
