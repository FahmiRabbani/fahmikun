// static/js/terminal.js

import * as Modals from './modalManager.js';
import uiModule from './ui.js';
import { makeWindowDraggable } from './windowDrag.js';
import { snapModalToZone } from './tileManager.js';
import { applyEdgeDock } from './modalSnap.js';

let _open = false;
let _terminalDragWired = false;
let _modal = null;
let _minimizeBtn = null;
let _closeBtn = null;
let _opencodeBtn = null;

let _terminal = null;
let _fitAddon = null;

// ─── PTY WebSocket ─────────────────────────────────────────────────────────
let _ptyWs = null;
let _ptyReconnectTimer = null;
let _ptyConnected = false;
const PTY_MAX_RECONNECT_DELAY = 5000; // ms
let _ptyReconnectDelay = 1000;

function _getPtyUrl() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const cols = _terminal ? _terminal.cols : 120;
  const rows = _terminal ? _terminal.rows : 30;
  // Always use powershell on Windows host; server picks the right shell
  const shell = 'powershell';
  return `${protocol}//${window.location.host}/ws/pty?command=${shell}&cols=${cols}&rows=${rows}`;
}

function _updateStatus(state) {
  const statusEl = document.getElementById('terminal-status');
  if (!statusEl) return;
  if (state === 'connected') {
    statusEl.textContent = 'Connected';
    statusEl.style.color = '#3fb950';
    statusEl.style.background = 'rgba(63, 185, 80, 0.1)';
  } else if (state === 'disconnected') {
    statusEl.textContent = 'Disconnected';
    statusEl.style.color = '#ff7b72';
    statusEl.style.background = 'rgba(255, 123, 114, 0.1)';
  } else if (state === 'connecting') {
    statusEl.textContent = 'Connecting...';
    statusEl.style.color = '#d29922';
    statusEl.style.background = 'rgba(210, 153, 34, 0.1)';
  }
}

function _connectPty(retryOnClose = true) {
  // Don't open duplicate connections
  if (_ptyWs && (_ptyWs.readyState === WebSocket.CONNECTING || _ptyWs.readyState === WebSocket.OPEN)) {
    return _ptyWs;
  }

  const ws = new WebSocket(_getPtyUrl());
  ws.binaryType = 'arraybuffer';
  _ptyWs = ws;
  window.__ptySocket = ws;

  ws.addEventListener('open', () => {
    console.log('[PTY] WebSocket connected');
    _ptyConnected = true;
    _ptyReconnectDelay = 1000; // reset backoff on successful connect

    // Send current terminal size now that connection is open
    if (_terminal) {
      ws.send(JSON.stringify({ type: 'resize', cols: _terminal.cols, rows: _terminal.rows }));
    }

    _updateStatus('connected');
  });

  ws.addEventListener('message', async (event) => {
    let data = '';
    if (typeof event.data === 'string') {
      data = event.data;
    } else if (event.data instanceof ArrayBuffer) {
      data = new TextDecoder().decode(event.data);
    } else if (window.Blob && event.data instanceof Blob) {
      data = await event.data.text();
    }
    if (!data) return;
    if (_terminal) {
      _terminal.write(data);
    }
  });

  ws.addEventListener('close', (event) => {
    console.warn('[PTY] WebSocket closed, code:', event.code, event.reason);
    _ptyConnected = false;
    _ptyWs = null;
    window.__ptySocket = null;

    if (_open) {
      _updateStatus('disconnected');
    }

    // Auto-reconnect if terminal is still open and close wasn't intentional
    if (retryOnClose && _open && event.code !== 1000 && event.code !== 1008) {
      clearTimeout(_ptyReconnectTimer);
      _ptyReconnectTimer = setTimeout(() => {
        if (_open) {
          console.log('[PTY] Reconnecting... delay:', _ptyReconnectDelay);
          _updateStatus('connecting');
          _connectPty(true);
          _ptyReconnectDelay = Math.min(_ptyReconnectDelay * 2, PTY_MAX_RECONNECT_DELAY);
        }
      }, _ptyReconnectDelay);
    }
  });

  ws.addEventListener('error', (err) => {
    console.error('[PTY] WebSocket error', err);
    // error will be followed by close event, which handles reconnect
  });

  return ws;
}

function _sendTopty(msg) {
  const ws = _ptyWs;
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
    return true;
  }
  return false;
}

// ─── Drag ──────────────────────────────────────────────────────────────────
function _wireTerminalDrag() {
  if (_terminalDragWired) return;
  const content = _modal?.querySelector('.modal-content');
  const header  = _modal?.querySelector('.modal-header');
  if (!_modal || !content || !header) return;
  _terminalDragWired = true;
  makeWindowDraggable(_modal, {
    content,
    header,
    skipSelector: 'button, input, select, label',
    enableDock: true,
    enableLeftDock: true,
    onEnterFullscreen: () => {
      snapModalToZone(_modal, {
        name: 'fullscreen',
        rect: {
          left: 0,
          top: 0,
          width: window.innerWidth  || document.documentElement.clientWidth  || 0,
          height: window.innerHeight || document.documentElement.clientHeight || 0,
        },
      });
      setTimeout(() => {
        _doFitAndResize();
      }, 150);
    },
  });
}

function _doFitAndResize() {
  try {
    if (_fitAddon) {
      _fitAddon.fit();
      _sendTopty({ type: 'resize', cols: _terminal.cols, rows: _terminal.rows });
    }
  } catch (_) {}
}

// ─── Public API ─────────────────────────────────────────────────────────────
export function openTerminal(options = {}) {
  _modal = document.getElementById('terminal-modal');
  if (!_modal) return;

  _minimizeBtn = document.getElementById('terminal-minimize-btn');
  _closeBtn    = document.getElementById('close-terminal-modal');
  _opencodeBtn = document.getElementById('terminal-opencode-btn');

  // Lazy initialize xterm Terminal inside #terminal-container
  const container = document.getElementById('terminal-container');
  if (container && !_terminal) {
    _terminal = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: '"Fira Code", "Cascadia Code", "Consolas", "Courier New", monospace',
      theme: {
        background: '#0d1117',
        foreground: '#c9d1d9',
        cursor: '#58a6ff',
        cursorAccent: '#0d1117',
        black:   '#484f58',
        red:     '#ff7b72',
        green:   '#3fb950',
        yellow:  '#d29922',
        blue:    '#58a6ff',
        magenta: '#bc8cff',
        cyan:    '#39c5cf',
        white:   '#b1bac4',
        brightBlack:   '#6e7681',
        brightRed:     '#ffa198',
        brightGreen:   '#56d364',
        brightYellow:  '#e3b341',
        brightBlue:    '#79c0ff',
        brightMagenta: '#d2a8ff',
        brightCyan:    '#56d4dd',
        brightWhite:   '#f0f6fc',
      },
      scrollback: 5000,
      allowProposedApi: true,
    });

    // xterm-addon-fit exposes FitAddon as the class directly;
    // @xterm/addon-fit exposes it as a namespace with FitAddon.FitAddon
    const _FitAddonClass = (typeof FitAddon === 'function') ? FitAddon : FitAddon.FitAddon;
    _fitAddon = new _FitAddonClass();
    _terminal.loadAddon(_fitAddon);
    _terminal.open(container);

    // Send keyboard input → PTY
    _terminal.onData((data) => {
      if (!_sendTopty({ type: 'input', data })) {
        // Buffer: try to reconnect if not connected
        if (!_ptyWs || _ptyWs.readyState === WebSocket.CLOSED) {
          _connectPty(true);
        }
      }
    });

    // Send resize events → PTY
    _terminal.onResize(({ cols, rows }) => {
      _sendTopty({ type: 'resize', cols, rows });
    });

    // ResizeObserver: fit terminal when container size changes
    if (window.ResizeObserver) {
      new ResizeObserver(() => {
        _doFitAndResize();
      }).observe(container);
    }
  }

  _wireTerminalDrag();

  if (!Modals.isMinimized('terminal-modal')) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        try { applyEdgeDock(_modal, 'right'); } catch (_) {}
      });
    });
  }

  if (Modals.isMinimized('terminal-modal')) {
    Modals.restore('terminal-modal');
    setTimeout(() => {
      if (_terminal) {
        _terminal.focus();
        _doFitAndResize();
      }
    }, 50);
    if (options.runOpenCode) {
      _runOpenCode();
    }
    return;
  }

  _modal.classList.remove('hidden');
  _open = true;

  Modals.register('terminal-modal', {
    railBtnId:   'rail-terminal',
    sidebarBtnId: 'tool-terminal-btn',
    restoreFn: () => {
      setTimeout(() => {
        if (_terminal) {
          _terminal.focus();
          _doFitAndResize();
        }
      }, 50);
    },
    closeFn: () => { _forceClose(); },
  });

  document.getElementById('tool-terminal-btn')?.classList.add('active');
  document.getElementById('rail-terminal')?.classList.add('active-section');

  // Establish PTY WebSocket connection
  _updateStatus('connecting');
  _connectPty(true);

  // Fit and focus after layout settles
  setTimeout(() => {
    if (_terminal) {
      _terminal.focus();
      _doFitAndResize();
    }
  }, 100);

  _minimizeBtn?.removeEventListener('click', _handleMinimize);
  _minimizeBtn?.addEventListener('click', _handleMinimize);

  _closeBtn?.removeEventListener('click', _handleClose);
  _closeBtn?.addEventListener('click', _handleClose);

  _opencodeBtn?.removeEventListener('click', _handleOpenCode);
  _opencodeBtn?.addEventListener('click', _handleOpenCode);

  if (options.runOpenCode) {
    _runOpenCode();
  }
}

// ─── Event handlers ──────────────────────────────────────────────────────────
function _handleMinimize(e) {
  e.preventDefault(); e.stopPropagation();
  closeTerminal(true);
}

function _handleOpenCode(e) {
  e.preventDefault(); e.stopPropagation();
  _runOpenCode();
}

function _handleClose(e) {
  e.preventDefault(); e.stopPropagation();
  closeTerminal(false);
}

function _runOpenCode() {
  const send = () => _sendTopty({ type: 'run', data: { command: 'opencode' } });

  if (_ptyWs && _ptyWs.readyState === WebSocket.OPEN) {
    send();
  } else {
    // Connect first, then send opencode
    const ws = _connectPty(true);
    ws.addEventListener('open', () => send(), { once: true });
  }
}

// ─── Close ─────────────────────────────────────────────────────────────────
export function closeTerminal(minimize = false) {
  if (!_open) return;
  if (minimize) {
    Modals.minimize('terminal-modal');
    _open = false;
    return;
  }
  Modals.unregister('terminal-modal');
  _forceClose();
}

function _forceClose() {
  _open = false;
  clearTimeout(_ptyReconnectTimer);

  if (_ptyWs) {
    // Close intentionally (code 1000) so reconnect logic skips
    try { _ptyWs.close(1000, 'terminal closed'); } catch (_) {}
    _ptyWs = null;
    window.__ptySocket = null;
  }

  if (_modal) _modal.classList.add('hidden');

  document.getElementById('tool-terminal-btn')?.classList.remove('active');
  document.getElementById('rail-terminal')?.classList.remove('active-section');

  if (_opencodeBtn) _opencodeBtn.removeEventListener('click', _handleOpenCode);
}

export function toggleTerminal() {
  const modal   = document.getElementById('terminal-modal');
  const isHidden = !modal || modal.classList.contains('hidden');
  const isMin    = Modals.isMinimized('terminal-modal');
  if (isHidden || isMin) { openTerminal(); } else { closeTerminal(false); }
}

export function sendToTerminal(filePath) {
  if (!filePath) {
    if (_ptyWs && _ptyWs.readyState === WebSocket.OPEN) {
      _sendTopty({ type: 'input', data: '\r' });
    }
    return;
  }
  const escaped = `"${filePath.replace(/"/g, '\\"')}"`;
  const isWin = navigator.platform.includes('Win');
  const cmd = isWin ? `type ${escaped}\r` : `cat ${escaped}\r`;
  if (_ptyWs && _ptyWs.readyState === WebSocket.OPEN) {
    _sendTopty({ type: 'input', data: cmd });
  }
}

const terminalModule = { openTerminal, closeTerminal, toggleTerminal, sendToTerminal };
window.terminalModule = terminalModule;
export default terminalModule;
