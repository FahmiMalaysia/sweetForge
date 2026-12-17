#!/bin/sh
# SweetForge dev server startup script.
# Usage: sh start-dev.sh
# - Reinstall node_modules kalau hilang (environment cleanup periodik)
# - Start Next.js dev server di port 3000
# - Output log ke /tmp/sweetforge-dev.log
cd "$(dirname "$0")" || exit 1

if [ ! -x node_modules/.bin/next ]; then
  echo "[start-dev] node_modules missing — installing..."
  npm install --no-audit --no-fund 2>&1 | tail -2
fi

echo "[start-dev] starting dev server on port 3000..."
rm -f /tmp/sweetforge-dev.log
( nohup sh -c 'exec node_modules/.bin/next dev -H 0.0.0.0 -p 3000' </dev/null >/tmp/sweetforge-dev.log 2>&1 & )

sleep 5

if ss -tlnp 2>/dev/null | grep -q 3000; then
  PID=$(ss -tlnp 2>/dev/null | grep 3000 | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1)
  echo "[start-dev] OK — server alive on port 3000 (PID=$PID)"
else
  echo "[start-dev] FAIL — server not listening. Check /tmp/sweetforge-dev.log"
  tail -10 /tmp/sweetforge-dev.log
fi
