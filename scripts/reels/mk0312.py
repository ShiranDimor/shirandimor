import json, subprocess
SRC='/tmp/claude-0/rec/live0312.mp4'
base=dict(cam=[477,185,1443,450],chart_x=0,chart_w=1440,chart_y=280,kicker="מתוך הלייב · 3.12",fps=24)
def rel(segs,chunks):
    out=[]
    for a,b,t in chunks:
        off=0
        for s0,s1 in segs:
            if s0-0.01<=a<=s1+0.01: out.append([round(off+max(a,s0)-s0,2),round(off+min(b,s1)-s0,2),t]); break
            off+=s1-s0
    return out
R={
'reasons':([[170.0,175.6],[186.8,194.5],[195.7,209.4],[216.4,228.9]],"3 סיבות שאנשים<br>לא מתחילים לסחור",[
 [170.1,175.5,"הסיבה העיקרית שאנשים לא נכנסים<br>לשוק ההון - אין להם זמן."],
 [186.8,194.4,"השעות שכולם חוזרים מהמסגרות -<br>אלה שעות קשות."],
 [195.7,203.0,"ידע. אנשים חושבים שצריך<br>המון ידע והמון מונחים."],
 [203.0,209.3,"זה חשוב. אבל זה הרבה פחות<br>מסובך ממה שחושבים."],
 [216.4,222.6,"וכסף. או שאין להם להתחיל,<br>או שיש - והם מפחדים."],
 [222.6,228.8,"ואז הם פשוט לא נכנסים<br>לתחום בכלל."]]),
'onehour':([[1005.0,1021.8],[1028.3,1034.6],[1091.5,1098.9]],"שעה וחצי ביום.<br>לא יותר.",[
 [1005.0,1009.3,"לא צריך יותר משעה,<br>שעה וחצי ביום. לא צריך."],
 [1009.3,1015.5,"אם תשבו יותר מזה<br>מול הגרפים -"],
 [1015.5,1021.7,"המוח והניתוח שלכם<br>כבר לא יהיו מספיק חדים."],
 [1028.3,1034.5,"ב-90% מהזמן, בחוזים,<br>אני עושה עסקה אחת ביום."],
 [1091.5,1098.4,"90% מהמסחר זה להסתכל, לנתח,<br>לא לעשות כלום - ולחכות."]]),
'loss':([[636.3,675.9]],"פי 20 ברווח?<br>אני מסתכלת על ההפסד.",[
 [636.3,646.0,"כשאנחנו נכנסים לעסקה,<br>על כל נקודה אנחנו מסכנים"],
 [646.0,652.9,"פי 20 ב-NQ, או פי 2 ב-MNQ.<br>העדיפות - פי 2."],
 [652.9,660.9,"נכון, אם נרוויח - נרוויח פי 20.<br>אבל לא מסתכלים על הרווח."],
 [660.9,664.4,"תמיד מסתכלים על ההפסד."],
 [664.4,675.8,"להפסיד פי 20 על כל תנועה<br>זה הרבה יותר מסוכן מפי 2."]]),
'where':([[1234.9,1262.0]],"באמצע הטווח?<br>אני לא נכנסת.",[
 [1234.9,1240.9,"השאלה הראשונה: איפה?<br>איפה אני קונה? קרוב לתמיכה."],
 [1240.9,1244.6,"איפה הסטופ?<br>מתחת לתמיכה."],
 [1244.6,1247.4,"איפה הרווח?<br>קצת לפני ההתנגדות."],
 [1247.4,1256.0,"אם החוזה באמצע הטווח<br>ולא קרוב לתמיכה - אני לא נכנסת."],
 [1256.0,1261.9,"גם אם אחכה שעתיים.<br>גם אם לא אכנס בכלל."]]),
}
for k,(segs,title,chunks) in R.items():
    name='reel0312_'+k; pre=f'/tmp/claude-0/rec/pre_{name}.mp4'
    segs2=[list(s) for s in segs]; segs2[0][0]-=1; segs2[-1][1]+=1
    files=[]
    for i,(a,b) in enumerate(segs2):
        f=f'/tmp/claude-0/rec/part_{name}_{i}.mp4'
        subprocess.run(['ffmpeg','-v','error','-y','-ss',str(a),'-t',str(round(b-a,2)),'-i',SRC,'-c:v','libx264','-preset','veryfast','-crf','16','-c:a','aac','-ar','48000',f],check=True)
        files.append(f)
    open('/tmp/claude-0/rec/lst.txt','w').write(''.join(f"file '{f}'\n" for f in files))
    subprocess.run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i','/tmp/claude-0/rec/lst.txt','-c','copy',pre],check=True)
    segsR=[]; off=1
    for a,b in segs: segsR.append([round(off,2),round(off+b-a,2)]); off+=b-a + (0 if True else 0)
    # pre clip: segment0 starts at 1s (1s padding), segments are contiguous in pre except paddings only at ends
    dur=sum(b-a for a,b in segs)
    spec=dict(src=pre,**base,name=name,segments=[[1,round(1+dur,2)]],title=title,chunks=rel(segs,chunks))
    json.dump(spec,open(f'spec_{name}.json','w'),ensure_ascii=False)
    print(name,round(dur,1),len(spec['chunks']))
