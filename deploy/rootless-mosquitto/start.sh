#!/usr/bin/env bash
set -euo pipefail

ROOT="$HOME/workbuddy-mqtt"
export LD_LIBRARY_PATH="$ROOT/runtime/root/usr/lib/x86_64-linux-gnu:$ROOT/runtime/root/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
mkdir -p "$ROOT/data" "$ROOT/log" "$ROOT/run"
exec "$ROOT/runtime/root/usr/sbin/mosquitto" -c "$ROOT/config/mosquitto.conf"
