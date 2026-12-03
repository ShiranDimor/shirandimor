import sys, subprocess, numpy as np, json
# pulldown check: dup frames = mean abs diff much smaller than both neighbours' diffs (relative), counted over first 10s
for f in sys.argv[1:]:
    fps=eval(json.loads(subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=r_frame_rate','-of','json',f],capture_output=True,text=True).stdout)['streams'][0]['r_frame_rate'])
    p=subprocess.run(['ffmpeg','-v','error','-i',f,'-t','10','-vf','scale=270:480','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True)
    a=np.frombuffer(p.stdout,np.uint8).reshape(-1,480,270).astype(np.int16)
    d=np.array([np.abs(a[i]-a[i-1]).mean() for i in range(1,len(a))])
    n=sum(1 for i in range(1,len(d)-1) if d[i] < 0.35*min(d[i-1],d[i+1]) and min(d[i-1],d[i+1])>0.3)
    print(f'{f.split("/")[-1]:16s} fps={fps:.0f} isolated-dup frames/10s: {n}')
