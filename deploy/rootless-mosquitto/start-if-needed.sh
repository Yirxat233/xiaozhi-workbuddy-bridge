#!/usr/bin/env bash
set -euo pipefail

ROOT="$HOME/workbuddy-mqtt"
PID_FILE="$ROOT/run/mosquitto.pid"
if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  exit 0
fi
mkdir -p "$ROOT/run" "$ROOT/log"
nohup "$ROOT/config/start.sh" >>"$ROOT/log/launcher.log" 2>&1 &
echo $! >"$PID_FILE"
