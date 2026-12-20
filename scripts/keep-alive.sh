#!/usr/bin/env bash
# Keep the ChipBot dev server and its public tunnel alive.
# Start it once with:  npm run keepalive
# It checks every 20 seconds and starts again anything that stopped.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PORT="${PORT:-3000}"
LOG="${CHIPBOT_LOG:-/tmp/cb-team.log}"
WATCH_LOG="${CHIPBOT_WATCH_LOG:-/tmp/cb-watch.log}"
TUNNEL_LOG="${CHIPBOT_TUNNEL_LOG:-/tmp/cb-tunnel.log}"
URL_FILE="${CHIPBOT_URL_FILE:-$ROOT/.chipbot/live-link.txt}"
CF="${CHIPBOT_CLOUDFLARED:-/tmp/cloudflared}"
CHECK_EVERY="${CHECK_EVERY:-20}"

mkdir -p "$(dirname "$URL_FILE")"
: >> "$WATCH_LOG"

say() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >> "$WATCH_LOG"; }

server_up() { curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:$PORT/" 2>/dev/null; }

server_pid() { pgrep -f "next dev -p $PORT" | head -1; }

start_server() {
  if ! [ -d node_modules ]; then
    say "installing dependencies"
    npm install --no-audit --no-fund >> "$LOG" 2>&1 < /dev/null || say "npm install failed"
  fi
  say "starting dev server"
  setsid nohup npm run dev >> "$LOG" 2>&1 < /dev/null &
  for _ in $(seq 1 60); do
    sleep 2
    if server_up; then say "dev server up"; return 0; fi
  done
  say "dev server did not come up yet, will try again"
  return 1
}

ensure_cloudflared() {
  [ -x "$CF" ] && return 0
  say "downloading cloudflared"
  arch="amd64"
  [ "$(uname -m)" = "aarch64" ] && arch="arm64"
  curl -fsSL -o "$CF" \
    "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$arch" \
    && chmod +x "$CF" && return 0
  say "cloudflared download failed"
  return 1
}

start_tunnel() {
  ensure_cloudflared || return 1
  old="$(pgrep -f "$CF tunnel" | head -1)"
  [ -n "$old" ] && kill "$old" 2>/dev/null
  : > "$TUNNEL_LOG"
  say "starting tunnel"
  setsid nohup "$CF" tunnel --url "http://localhost:$PORT" --no-autoupdate \
    >> "$TUNNEL_LOG" 2>&1 < /dev/null &
  for _ in $(seq 1 45); do
    sleep 2
    url="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" 2>/dev/null | head -1)"
    if [ -n "$url" ]; then
      printf '%s\n' "$url" > "$URL_FILE"
      say "tunnel up $url"
      return 0
    fi
  done
  say "no tunnel link yet, will try again"
  return 1
}

say "watchdog started (pid $$), port $PORT"
tunnel_fails=0

while true; do
  if ! server_up; then
    sleep 3
    if ! server_up; then
      say "dev server is down"
      start_server || true
    fi
  fi

  url="$(tail -1 "$URL_FILE" 2>/dev/null)"
  tunnel_alive="$(pgrep -f "$CF tunnel" | head -1)"
  if [ -z "$url" ] || [ -z "$tunnel_alive" ]; then
    tunnel_fails=$((tunnel_fails + 1))
    say "tunnel is down"
    start_tunnel || true
    tunnel_fails=0
  elif ! curl -fsS -o /dev/null --max-time 15 "$url/" 2>/dev/null; then
    tunnel_fails=$((tunnel_fails + 1))
    say "link $url did not answer ($tunnel_fails)"
    if [ "$tunnel_fails" -ge 2 ]; then
      say "replacing the link"
      start_tunnel || true
      tunnel_fails=0
    fi
  else
    tunnel_fails=0
  fi

  sleep "$CHECK_EVERY"
done
