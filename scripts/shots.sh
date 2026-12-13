#!/usr/bin/env bash
# Screenshots of the production build: scripts/shots.sh "query width height name" ...
# Query is appended to the URL, for example "?shot=play" (see the shot hook in play.ts).
set -e
port=$((4700 + RANDOM % 200))
python3 -m http.server $port -d dist >/dev/null 2>&1 &
srv=$!
trap 'kill $srv 2>/dev/null' EXIT
for i in $(seq 1 40); do curl -sf "http://127.0.0.1:$port/" >/dev/null && break; sleep 0.25; done
for spec in "$@"; do
  read -r q w h name <<<"$spec"
  [ "$q" = "-" ] && q=""
  prof=$(mktemp -d)
  HOME=$prof firefox --headless --no-remote --profile "$prof" --screenshot "$PWD/docs/$name.png" --window-size="$w,$h" "http://127.0.0.1:$port/$q" >/dev/null 2>&1 || true
  rm -rf "$prof"
  echo "docs/$name.png"
done
