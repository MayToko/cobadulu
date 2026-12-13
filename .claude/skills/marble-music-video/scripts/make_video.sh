#!/usr/bin/env bash
# One-command pipeline: audio -> onsets -> path plan -> 3D render -> mux audio.
#
# usage: make_video.sh <audio file|video file> <out.mp4> [options]
#   --watermark "@NAME"     text top-right (like the reference)
#   --intro 6.5             seconds of zig-zag rail before the first hit
#   --outro 2.6             seconds at the end: rail into the red tube
#   --rail-at "15-17"       extra rail rides in the middle (comma separated ranges)
#   --min-gap 0.22          shortest time between two hits
#   --sensitivity 1.0       >1 = more hits, <1 = fewer
#   --band full             onset band: low (kick) | mid | high | full
#   --size 720x1280         output size (reference is 9:16)
#   --fps 30
#   --seed 7                layout variation
#   --workers 2             parallel render pages
#   --overlay clip.mp4      small video billboard in the 3D world (like the reference intro)
#   --overlay-start 0 --overlay-end 7
#   --trim START-END        use only this part of the audio
#   --hit-sound             mix a soft glass "tick" on every hit
#   --offset 0              shift all hits in seconds (+ later, - earlier) to fine-tune sync
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IN="$1"; OUT="$2"; shift 2
WM=""; INTRO=6.5; OUTRO=2.6; RAILAT=""; MINGAP=0.22; SENS=1.0; BAND=full; SIZE=720x1280; FPS=30
SEED=7; WORKERS=2; OVL=""; OS=0; OE=7; TRIM=""; HIT=0; OFFSET=0
while [ $# -gt 0 ]; do case "$1" in
  --watermark) WM="$2"; shift 2;; --intro) INTRO="$2"; shift 2;; --outro) OUTRO="$2"; shift 2;;
  --rail-at) RAILAT="$2"; shift 2;; --min-gap) MINGAP="$2"; shift 2;; --sensitivity) SENS="$2"; shift 2;;
  --band) BAND="$2"; shift 2;; --size) SIZE="$2"; shift 2;; --fps) FPS="$2"; shift 2;;
  --seed) SEED="$2"; shift 2;; --workers) WORKERS="$2"; shift 2;; --overlay) OVL="$2"; shift 2;;
  --overlay-start) OS="$2"; shift 2;; --overlay-end) OE="$2"; shift 2;; --trim) TRIM="$2"; shift 2;;
  --hit-sound) HIT=1; shift;; --offset) OFFSET="$2"; shift 2;;
  *) echo "unknown option $1"; exit 1;; esac; done
W="${SIZE%x*}"; H="${SIZE#*x}"

[ -d "$HERE/node_modules/three" ] || (cd "$HERE" && npm install --silent three@0.170.0)

WORK="$(mktemp -d "${TMPDIR:-/tmp}/marble.XXXXXX")"
echo "work dir: $WORK"
if [ -n "$TRIM" ]; then
  ffmpeg -v error -y -ss "${TRIM%-*}" -to "${TRIM#*-}" -i "$IN" -vn -ac 2 -ar 44100 "$WORK/audio.wav"
else
  ffmpeg -v error -y -i "$IN" -vn -ac 2 -ar 44100 "$WORK/audio.wav"
fi

python3 "$HERE/onsets.py" "$WORK/audio.wav" -o "$WORK/onsets.json" \
  --min-gap "$MINGAP" --sensitivity "$SENS" --band "$BAND" --offset "$OFFSET"

OVL_ARGS=()
if [ -n "$OVL" ]; then
  mkdir -p "$WORK/overlay"
  ffmpeg -v error -y -i "$OVL" -t "$(python3 -c "print($OE-$OS)")" -vf "fps=$FPS,scale=480:-2" -q:v 3 "$WORK/overlay/%05d.jpg"
  N=$(ls "$WORK/overlay" | wc -l)
  OVL_ARGS=(--overlay-dir "$WORK/overlay" --overlay-fps "$FPS" --overlay-start "$OS" --overlay-end "$OE" --overlay-count "$N")
fi

python3 "$HERE/plan.py" "$WORK/onsets.json" -o "$WORK/scene.json" --intro "$INTRO" --outro "$OUTRO" \
  --rail-at "$RAILAT" --seed "$SEED" --fps "$FPS" --width "$W" --height "$H" --watermark "$WM" "${OVL_ARGS[@]}"

node "$HERE/render.mjs" "$WORK/scene.json" "$WORK/silent.mp4" --workers "$WORKERS"

AUDIO="$WORK/audio.wav"
if [ "$HIT" = 1 ]; then
  python3 "$HERE/hits_audio.py" "$WORK/scene.json" "$WORK/audio.wav" "$WORK/mix.wav"
  AUDIO="$WORK/mix.wav"
fi
ffmpeg -v error -y -i "$WORK/silent.mp4" -i "$AUDIO" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k \
  -shortest -movflags +faststart "$OUT"
echo "done -> $OUT"
