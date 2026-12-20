#!/usr/bin/env bash
# Print the public ChipBot link, and make it live first if it is not.
# Use it from a phone after a break:  npm run link
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PORT="${PORT:-3000}"
URL_FILE="${CHIPBOT_URL_FILE:-$ROOT/.chipbot/live-link.txt}"

# 1. Make sure the watchdog runs, so both parts restart on their own.
if ! pgrep -f "scripts/keep-alive.sh" > /dev/null 2>&1; then
  setsid nohup "$ROOT/scripts/keep-alive.sh" >> /tmp/cb-watch.log 2>&1 < /dev/null &
  echo "Started the watchdog." >&2
fi

# 2. Print the link as soon as it answers.
for _ in $(seq 1 60); do
  url="$(tail -1 "$URL_FILE" 2>/dev/null)"
  if [ -n "$url" ] && curl -fsS -o /dev/null --max-time 15 "$url/" 2>/dev/null; then
    echo "$url"
    exit 0
  fi
  sleep 2
done

echo "No live link yet. The watchdog is still working." >&2
echo "Read /tmp/cb-watch.log to see what it is doing." >&2
exit 1
