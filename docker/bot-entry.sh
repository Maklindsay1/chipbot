#!/usr/bin/env bash
# Boot the bot desktop: X server, window manager and a screenshot helper.
set -euo pipefail

Xvfb :99 -screen 0 1280x800x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
sleep 1
fluxbox >/tmp/fluxbox.log 2>&1 &
# Optional VNC for debugging (no password, only reachable inside the network).
if [ "${ENABLE_VNC:-0}" = "1" ]; then
  x11vnc -display :99 -forever -nopw -quiet >/tmp/x11vnc.log 2>&1 &
fi
mkdir -p /home/chip/workspace
cd /home/chip/workspace
exec sleep infinity
