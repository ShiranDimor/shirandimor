import sys,subprocess,numpy as np
f=sys.argv[1]; w,h=270,480
p=subprocess.run(['ffmpeg','-v','error','-i',f,'-vf',f'scale={w}:{h}','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True)
a=np.frombuffer(p.stdout,np.uint8).reshape(-1,h,w).astype(np.int16)
fps=float(eval(subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=r_frame_rate','-of','csv=p=0',f],capture_output=True,text=True).stdout.strip()))
mot=np.abs(np.diff(a,axis=0)).mean(axis=(0,2)); band=np.argsort(mot)[-80:]
d=np.array([9]+[np.abs(a[i][band]-a[i-1][band]).mean() for i in range(1,len(a))])
z=np.where(d<0.25)[0]; runs=[]
for i in z:
    if runs and i==runs[-1][1]+1: runs[-1][1]=i
    else: runs.append([i,i])
long=[(round(s/fps,2),e-s+1) for s,e in runs if e-s+1>=2]
print(f,'frames',len(a),'dupframes',len(z),'runs>=2:',len(long),long[:15])
