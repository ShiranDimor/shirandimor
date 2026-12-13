set -u
B=https://vpkujbccfqevylsdpbyh.supabase.co/storage/v1/object/public/marketing-media/reels
TOK=$(curl -sS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=shirandimor.com" | jq -r .value)
curl -sS -X POST https://www.shirandimor.com/api/internal/ig-media -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' \
  -d '{"ig_ids":["17939376255416349","18123205853020728","18184074559448081","18157142482550337"]}' > ig.json
jq -c '.media[] | {id, err: .error, has: (.media_url != null)}' ig.json
mkdir -p sheets
an() { # file label
  echo "-- $2: $(ffprobe -v error -select_streams v -show_entries stream=width,height,r_frame_rate,avg_frame_rate,nb_frames -of csv=p=0 "$1") | a: $(ffprobe -v error -select_streams a -show_entries stream=start_time,sample_rate -of csv=p=0 "$1") | fmt dur $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$1")"
  echo "   freeze(first 6s): $(ffmpeg -v info -t 6 -i "$1" -vf freezedetect=n=0.002:d=0.12 -map 0:v -f null - 2>&1 | grep -oE 'freeze_(start|duration): [0-9.]+' | tr '\n' ' ')"
  echo "   pts first 2s: $(ffprobe -v error -select_streams v -show_entries frame=pts_time -of csv=p=0 -read_intervals %+2 "$1" | awk 'NR>1{printf "%.3f ", $1-p} {p=$1}')"
  ffmpeg -v error -y -t 3 -i "$1" -vf "fps=8,scale=180:-1,tile=8x3" -frames:v 1 "sheets/$2.jpg"
}
i=0
for pair in "e3b59d10-dd08-4c6d-b1c6-02aa5c46e944:17939376255416349" "40c860fe-3b63-445b-9cc8-0d56e6ef5725:18123205853020728" "1a97cbca-9901-4340-8789-e8c8c838f5ad:18184074559448081" "27e1afc1-2e02-498a-a9cb-4f67dea32983:18157142482550337"; do
  id=${pair%%:*}; ig=${pair##*:}; i=$((i+1))
  echo "===== $id"
  curl -sSfL -o ours.mp4 "$B/$id.mp4" && an ours.mp4 "r${i}_ours"
  u=$(jq -r --arg ig "$ig" '.media[] | select(.id==$ig) | .media_url // empty' ig.json)
  [ -n "$u" ] && curl -sSfL -o ig.mp4 "$u" && an ig.mp4 "r${i}_ig"
done
rm -f ig.json
