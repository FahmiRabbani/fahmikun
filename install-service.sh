#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_FILE="$SCRIPT_DIR/fahmikun-ui.service"

if [ ! -f "$SERVICE_FILE" ]; then
  echo "Error: fahmikun-ui.service not found in $SCRIPT_DIR"
  exit 1
fi

echo "Installing Fahmikun UI service..."
echo "Make sure you've edited fahmikun-ui.service with your username and paths first!"
echo ""

sudo cp "$SERVICE_FILE" /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable fahmikun-ui
sudo systemctl start fahmikun-ui
sudo systemctl status fahmikun-ui
