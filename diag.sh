set -u
TOK=$(curl -sS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=shirandimor.com" | jq -r .value)
IDS='["18184074559448081","17956449723343121","18123205853020728","18157142482550337","17939376255416349","18147857026612853","18380852188209633","18136745248883468"]'
curl -sS -X POST https://www.shirandimor.com/api/internal/ig-media -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d "{\"ig_ids\":$IDS}" > ig.json
jq -c '.media[] | {id, err: .error, has: (.media_url != null)}' ig.json
mkdir -p sheets
for ig in $(echo $IDS | jq -r '.[]'); do
  u=$(jq -r --arg ig "$ig" '.media[] | select(.id==$ig) | .media_url // empty' ig.json); [ -z "$u" ] && { echo "== $ig no url"; continue; }
  curl -sSfL -o v.mp4 "$u" || { echo "== $ig dl fail"; continue; }
  echo "===== $ig"
  ffprobe -v error -show_entries stream=codec_type,width,height,r_frame_rate,avg_frame_rate,bit_rate,nb_frames:format=duration,bit_rate -of compact v.mp4
  D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 v.mp4)
  echo "dupes(mpdecimate kept/total): $(ffmpeg -v error -i v.mp4 -vf mpdecimate=hi=64*4:lo=64:frac=0.33,showinfo -an -f null - 2>&1 | grep -c 'n:') / $(ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames -of csv=p=0 v.mp4)"
  echo "freezes>=0.3s: $(ffmpeg -v info -i v.mp4 -vf freezedetect=n=0.002:d=0.3 -map 0:v -f null - 2>&1 | grep -oE 'freeze_(start|duration): [0-9.]+' | paste -sd' ' | cut -c1-600)"
  echo "frame-interval spread: $(ffprobe -v error -select_streams v -show_entries frame=pts_time -of csv=p=0 v.mp4 | awk 'NR>1{d=$1-p; if(d>mx)mx=d; s+=d; n++} {p=$1} END{printf "avg %.4f max %.4f", s/n, mx}')"
  echo "a/v start: $(ffprobe -v error -show_entries stream=codec_type,start_time,duration -of csv=p=0 v.mp4 | paste -sd' ')"
  echo "mean luma: $(ffmpeg -v error -i v.mp4 -vf "fps=1,scale=64:-1,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-" -f null - 2>/dev/null | grep -oE 'YAVG=[0-9.]+' | cut -d= -f2 | awk '{s+=$1;n++} END{printf "%.0f", s/n}')"
  i=0; for t in 0.3 2 6 15 30; do awk -v t=$t -v d=$D 'BEGIN{exit !(t<d)}' && ffmpeg -v error -y -ss $t -i v.mp4 -frames:v 1 -vf scale=540:-2 f$i.png && i=$((i+1)); done
  ffmpeg -v error -y -i f%d.png -vf tile=${i}x1 -frames:v 1 sheets/$ig.jpg; rm -f f*.png
done
rm -f ig.json
