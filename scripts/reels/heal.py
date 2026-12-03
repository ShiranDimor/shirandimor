# replace isolated duplicate frames (source stalls) with a blend of their neighbours -> smoother motion
import sys, subprocess, numpy as np
src, out = sys.argv[1], sys.argv[2]
W,H=1080,1920; FS=W*H*3//2
dec=subprocess.Popen(['ffmpeg','-v','error','-i',src,'-f','rawvideo','-pix_fmt','yuv420p','-'],stdout=subprocess.PIPE)
enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','yuv420p','-s',f'{W}x{H}','-r','24','-i','-','-i',src,'-map','0:v','-map','1:a',
  '-c:v','libx264','-preset','medium','-profile:v','high','-level','4.1','-crf','17','-maxrate','9M','-bufsize','12M','-g','24','-keyint_min','24','-sc_threshold','0','-bf','0','-pix_fmt','yuv420p','-c:a','copy','-shortest','-movflags','+faststart',out],stdin=subprocess.PIPE)
def rd():
    b=dec.stdout.read(FS)
    return np.frombuffer(b,np.uint8) if len(b)==FS else None
def lum(f): return f[:W*H].reshape(H,W)[::4,::4].astype(np.int16)
prev=rd(); cur=rd(); fixed=0
enc.stdin.write(prev.tobytes())
while cur is not None:
    nxt=rd()
    if nxt is not None:
        d1=np.abs(lum(cur)-lum(prev)).mean(); d2=np.abs(lum(nxt)-lum(cur)).mean()
        if d2>0.3 and d1<0.35*d2:
            cur=((prev.astype(np.uint16)+nxt.astype(np.uint16))//2).astype(np.uint8); fixed+=1
    enc.stdin.write(cur.tobytes())
    prev,cur=cur,nxt
enc.stdin.close(); enc.wait()
print(out, 'healed', fixed)
