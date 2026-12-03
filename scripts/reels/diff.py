import sys, subprocess, numpy as np
f=sys.argv[1]; T=float(sys.argv[2]) if len(sys.argv)>2 else 6
w,h=270,480
p=subprocess.run(['ffmpeg','-v','error','-i',f,'-t',str(T),'-vf',f'scale={w}:{h}','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True)
a=np.frombuffer(p.stdout,np.uint8).reshape(-1,h,w).astype(np.int16)
d=[np.abs(a[i]-a[i-1]).mean() for i in range(1,len(a))]
s=''.join('0' if x<0.15 else ('.' if x<1 else '|') for x in d)
print(f, len(a)); 
for i in range(0,len(s),30): print(f'{i/30 if "24" not in f else i/24:5.1f}s', s[i:i+30])
