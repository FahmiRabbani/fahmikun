// server/pty-server.js
// Simple PTY WebSocket server for Fahmikun custom terminal
// Run with: node server/pty-server.js

const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const pty = require('node-pty');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Optional whitelist configuration – see config.js
let whitelist = [];
try {
  const cfg = require('./config');
  whitelist = cfg.commandWhitelist || [];
} catch (_) {}

function isCommandAllowed(cmd) {
  if (whitelist.length === 0) return true; // no restrictions
  const first = cmd.split(/\s+/)[0];
  return whitelist.includes(first);
}

wss.on('connection', (ws) => {
  // spawn a PTY per connection
  const shell = process.platform === 'win32' ? 'powershell.exe' : 'bash';
  const ptyProcess = pty.spawn(shell, [], {
    name: 'xterm-color',
    cols: 80,
    rows: 30,
    cwd: process.cwd(),
    env: process.env,
  });

  // forward PTY output to client
  ptyProcess.on('data', (data) => {
    // For cwd updates, we can send a special prefix; for now just raw data
    ws.send(data);
  });

  ws.on('message', (msg) => {
    try {
      const payload = JSON.parse(msg);
      if (payload.type === 'run' && typeof payload.data?.command === 'string') {
        const cmd = payload.data.command.trim();
        if (!isCommandAllowed(cmd)) {
          ws.send(`Command not allowed: ${cmd}\n`);
          return;
        }
        // Write command followed by CR to PTY
        ptyProcess.write(`${cmd}\r`);
      } else if (payload.type === 'input' && typeof payload.data === 'string') {
        ptyProcess.write(payload.data);
      } else if (payload.type === 'resize') {
        const { cols, rows } = payload.data || {};
        if (cols && rows) ptyProcess.resize(cols, rows);
      }
    } catch (e) {
      ws.send(`Error parsing message: ${e.message}\n`);
    }
  });

  ws.on('close', () => {
    ptyProcess.kill();
  });
});

const PORT = process.env.PTY_PORT || 3001;
server.listen(PORT, () => {
  console.log(`PTY WebSocket server listening on http://localhost:${PORT}`);
});
