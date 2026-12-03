import sys, subprocess, numpy as np, json
f=sys.argv[1]
r=json.loads(subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=r_frame_rate','-of','json',f],capture_output=True,text=True).stdout)['streams'][0]['r_frame_rate']
fps=eval(r)
w,h=180,320
p=subprocess.run(['ffmpeg','-v','error','-i',f,'-vf',f'scale={w}:{h}','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True)
a=np.frombuffer(p.stdout,np.uint8).reshape(-1,h,w).astype(np.int16)
d=np.array([np.abs(a[i]-a[i-1]).mean() for i in range(1,len(a))])
dup=d<0.15
runs=[];i=0
while i<len(dup):
  if dup[i]:
    j=i
    while j<len(dup) and dup[j]: j+=1
    if j-i>=3: runs.append((round((i+1)/fps,2),j-i))
    i=j
  else: i+=1
print(f, f'fps={fps:.0f}', f'dup%={dup.mean()*100:.0f}', 'first2s_dup=',int(dup[:int(2*fps)].sum()), 'freezes>=3:', runs[:8])
