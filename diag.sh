set -u
mkdir -p sheets
for id in 1zYaFMCNrxOL08k5jQ2CI2Ke7O7jNN3zD 1lgEZo2MnQax9Sidsrir6_aqOCwO-1xKk; do
  curl -sSL --fail -o s.mp4 "https://drive.usercontent.google.com/download?id=$id&export=download&confirm=t" || { echo "dl fail $id"; continue; }
  echo "== $id"; ffprobe -v error -show_entries stream=codec_type,width,height,r_frame_rate:format=duration -of compact s.mp4
  i=0; for t in 120 600 1200 1800 2400 3000 3600 4200; do ffmpeg -v error -y -ss $t -i s.mp4 -frames:v 1 -vf scale=640:-2 f$(printf %02d $i).png && i=$((i+1)); done
  ffmpeg -v error -y -pattern_type glob -i 'f*.png' -vf tile=4x2 -frames:v 1 sheets/$id.jpg; rm -f f*.png s.mp4
done
