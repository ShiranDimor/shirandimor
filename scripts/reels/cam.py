import sys, subprocess, numpy as np, json
f=sys.argv[1]; T=float(sys.argv[2]) if len(sys.argv)>2 else 4
fps=eval(json.loads(subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=r_frame_rate','-of','json',f],capture_output=True,text=True).stdout)['streams'][0]['r_frame_rate'])
w,h=270,480
p=subprocess.run(['ffmpeg','-v','error','-i',f,'-t',str(T),'-vf',f'scale={w}:{h}','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True)
a=np.frombuffer(p.stdout,np.uint8).reshape(-1,h,w).astype(np.int16)
# find the band with most motion over the clip (cam band) - rows
mot=np.abs(np.diff(a,axis=0)).mean(axis=(0,2))
band=np.argsort(mot)[-80:]
d=[np.abs(a[i][band]-a[i-1][band]).mean() for i in range(1,len(a))]
thr=0.25
s=''.join('0' if x<thr else ('.' if x<1.5 else '|') for x in d)
lead=len(s)-len(s.lstrip('0'))
print(f'{f:22s} fps={fps:.0f} lead_freeze={lead/fps:.2f}s  ', s[:int(fps*3)])
