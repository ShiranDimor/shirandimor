# drop isolated camera-band duplicate frames from a 25fps reel and re-time to 24fps (audio untouched).
# מקור שכבר ב-24fps (הקלטות Meet): אין מה להוריד - במקום זה כל פריים כפול בודד מוחלף בממוצע של השכן שלפניו ושאחריו,
# כך שהתנועה ממשיכה בלי "קפיצה" והאורך והסנכרון עם הקול לא משתנים.
import sys, subprocess, numpy as np, json
src, out = sys.argv[1], sys.argv[2]
w,h=270,480
p=subprocess.run(['ffmpeg','-v','error','-i',src,'-vf',f'scale={w}:{h}','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True)
a=np.frombuffer(p.stdout,np.uint8).reshape(-1,h,w).astype(np.int16)
n=len(a)
mot=np.abs(np.diff(a,axis=0)).mean(axis=(0,2))
band=np.argsort(mot)[-80:]
d=np.array([0]+[np.abs(a[i][band]-a[i-1][band]).mean() for i in range(1,n)])
dup=[i for i in range(1,n-1) if d[i]<0.25 and d[i+1]>0.6 and d[i-1]>0.6]
# keep only ~one drop per second: greedy, min spacing 15 frames
drops=[]; last=-99
for i in dup:
    if i-last>=15: drops.append(i); last=i
dur=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',src],capture_output=True,text=True).stdout)
target=n-round(dur*24)   # frames we must remove so 24fps keeps duration
# if too few detected, remove extra from lowest-diff frames; if too many, keep only the best
cand=sorted(range(1,n-1),key=lambda i:d[i])
S=set(drops)
if len(S)>target:
    S=set(sorted(S,key=lambda i:d[i])[:target])
for i in cand:
    if len(S)>=target: break
    if all(abs(i-j)>=10 for j in S): S.add(i)
W,H=1080,1920; FS=W*H*3//2
if target<=0:
    blend=set(dup)
    dec=subprocess.Popen(['ffmpeg','-v','error','-i',src,'-f','rawvideo','-pix_fmt','yuv420p','-'],stdout=subprocess.PIPE)
    enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','yuv420p','-s',f'{W}x{H}','-r','24','-i','-','-i',src,'-map','0:v','-map','1:a',
      '-c:v','libx264','-preset','medium','-profile:v','high','-level','4.1','-crf','17','-maxrate','9M','-bufsize','12M','-g','24','-keyint_min','24','-sc_threshold','0','-bf','0','-pix_fmt','yuv420p','-c:a','copy','-shortest','-movflags','+faststart',out],stdin=subprocess.PIPE)
    prev=dec.stdout.read(FS); cur=dec.stdout.read(FS); i=1
    enc.stdin.write(prev)
    while len(cur)==FS:
        nxt=dec.stdout.read(FS)
        if i in blend and len(nxt)==FS:
            enc.stdin.write(((np.frombuffer(prev,np.uint8).astype(np.uint16)+np.frombuffer(nxt,np.uint8))//2).astype(np.uint8).tobytes())
        else:
            enc.stdin.write(cur)
        prev,cur=cur,nxt; i+=1
    enc.stdin.close(); enc.wait()
    print(out,'frames',n,'blended',len(blend))
    sys.exit(0)
dec=subprocess.Popen(['ffmpeg','-v','error','-i',src,'-f','rawvideo','-pix_fmt','yuv420p','-'],stdout=subprocess.PIPE)
enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','yuv420p','-s',f'{W}x{H}','-r','24','-i','-','-i',src,'-map','0:v','-map','1:a',
  '-c:v','libx264','-preset','medium','-profile:v','high','-level','4.1','-crf','17','-maxrate','9M','-bufsize','12M','-g','24','-keyint_min','24','-sc_threshold','0','-bf','0','-pix_fmt','yuv420p','-c:a','copy','-shortest','-movflags','+faststart',out],stdin=subprocess.PIPE)
i=0
while True:
    b=dec.stdout.read(FS)
    if len(b)<FS: break
    if i not in S: enc.stdin.write(b)
    i+=1
enc.stdin.close(); enc.wait()
print(out, 'frames',n,'detected',len(drops),'dropped',len(S),'target',target)
