import sys, subprocess, numpy as np
for f in sys.argv[1:]:
    p=subprocess.run(['ffmpeg','-v','error','-i',f,'-t','20','-vf','scale=270:480','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True)
    a=np.frombuffer(p.stdout,np.uint8).reshape(-1,480,270).astype(np.int16)
    d=np.array([np.abs(a[i]-a[i-1]).mean() for i in range(1,len(a))])
    idx=np.where((d<0.25*np.median(d)))[0]
    gaps=np.diff(idx)
    vals,cnt=np.unique(gaps,return_counts=True)
    top=sorted(zip(cnt,vals),reverse=True)[:3]
    print(f.split('/')[-1], 'dups/30f=%.1f'%(len(idx)/len(d)*30), 'common gaps', [(int(v),int(c)) for c,v in top])
