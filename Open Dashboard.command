#!/bin/zsh
set -eu
cd "$(dirname "$0")"
url='http://127.0.0.1:4177/'
if /usr/bin/curl -fs --max-time 2 "$url" | /usr/bin/grep -Fq '<title>Equipment Placement Planner</title>'; then
    exec /usr/bin/open "$url"
fi
exec python3 -B dashboard.py --open
