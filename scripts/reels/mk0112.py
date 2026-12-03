import json, subprocess
SRC='/tmp/claude-0/rec/live0112.mp4'
base=dict(cam=[477,185,1443,432],chart_x=0,chart_w=1440,chart_y=250,kicker="מתוך הלייב · 1.12",fps=24)
def rel(segs,chunks):
    out=[]
    for a,b,t in chunks:
        off=0
        for s0,s1 in segs:
            if s0-0.01<=a<=s1+0.01: out.append([round(off+max(a,s0)-s0,2),round(off+min(b,s1)-s0,2),t]); break
            off+=s1-s0
    return out
R={
'start1630':([[84.6,93.3],[312.5,320.4],[338.5,347.8]],"למה אני לא נכנסת<br>בדקות הראשונות",[
 [84.75,87.29,"אנחנו מתחילים בכוונה ב-16:30."],
 [88.13,93.17,"כדי שלא נהיה בלחץ<br>להיכנס לעסקאות בדקות הראשונות."],
 [312.59,317.13,"ובימים רגילים כמו היום -<br>זה טיפה יותר קשה."],
 [317.35,320.35,"כי השוק לא באמת<br>יודע מה הכיוון."],
 [338.59,342.17,"כשאנחנו די באמצע..."],
 [342.95,347.71,"אלה ימים שהרבה פעמים<br>אנחנו מסיימים בלי עסקאות."]]),
'nochase':([[617.0,629.4],[633.8,653.0]],"אל תרדפו<br>אחרי מניות",[
 [617.04,623.36,"אתמול סגרנו שתי עסקאות<br>ברווח של אזור ה-20% לכל אחת."],
 [624.3,629.34,"זה נותן לנו קצת אוויר<br>אחרי רצף של עסקאות שנסגרו בסטופ."],
 [633.9,637.96,"אל תרדפו אחרי מניות.<br>תראו מה מתאים לכם."],
 [638.4,644.14,"מה מסתדר לכם בסיכון הכספי,<br>ובאיזו כמות להיכנס."],
 [644.36,652.92,"אם משהו לא מובן -<br>עדיף לא להיכנס ולשאול אותי,<br>מאשר להיכנס ולא לדעת מה אתם עושים."]]),
'plus20':([[1473.2,1487.4],[1496.4,1519.7]],"המניה עלתה 20%.<br>אני לא נוגעת בה.",[
 [1473.28,1479.92,"מניה עולה חזק, ואתם לא יודעים<br>איפה הרווח ואיפה ההפסד?"],
 [1480.46,1484.6,"אתם תלכו לאיבוד.<br>גם ברווח גדול וגם בהפסד גדול."],
 [1484.9,1487.36,"לכן חשוב שיהיו לכם<br>כללים מאוד ברורים."],
 [1496.52,1503.04,"CBRS למשל -<br>עולה היום 22%."],
 [1503.16,1513.68,"אבל יש לי יעד.<br>אני יודעת בדיוק מתי אקדם אותו,<br>והיעד שלי באזור ה-140."],
 [1513.98,1519.58,"יש תוכנית עבודה.<br>אני לא נוגעת בה רק כי היא עלתה 20%."]]),
}
for k,(segs,title,chunks) in R.items():
    name='reel0112_'+k; pre=f'/tmp/claude-0/rec/pre_{name}.mp4'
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
