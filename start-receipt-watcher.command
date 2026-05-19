#!/bin/zsh
cd /Users/ericwang/Downloads
nohup node /Users/ericwang/Downloads/receipt-watcher-server.js >/tmp/receipt-watcher.log 2>&1 &
echo "receipt watcher started"
