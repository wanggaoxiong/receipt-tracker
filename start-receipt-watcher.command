#!/bin/zsh
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"
nohup node "$SCRIPT_DIR/receipt-watcher-server.js" >/tmp/receipt-watcher.log 2>&1 &
echo "receipt watcher started from $SCRIPT_DIR"
