"""PTY WebSocket bridge — full pseudo-terminal over WebSocket.

Spawns a requested command inside a real PTY and tunnels stdin/stdout/
resize over a single WebSocket connection so xterm.js in the browser gets
a genuine TTY experience (colour, cursor positioning, interactive TUIs, etc.)

Backend selection:
  - Windows  → pywinpty  (ConPTY; conda/jupyter proven)
  - POSIX    → built-in pty + os.fork (unchanged from original behaviour)

Protocol (client → server, JSON text frames):
  { "type": "input",  "data": "<string>" }   stdin text
  { "type": "resize", "cols": N, "rows": N }  terminal resize

Server → client: raw UTF-8 text (PTY stdout/stderr combined).
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import shutil
import sys
import threading
from typing import Optional

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

logger = logging.getLogger(__name__)

IS_WINDOWS = sys.platform == "win32"

# ── PTY backend detection ─────────────────────────────────────────────────
if IS_WINDOWS:
    try:
        import winpty as _winpty          # pywinpty ≥ 2.0
        _WINPTY_OK = True
    except ImportError:
        _winpty = None                    # type: ignore[assignment]
        _WINPTY_OK = False
        logger.warning(
            "pywinpty not installed — PTY terminal disabled on Windows. "
            "Run: pip install pywinpty"
        )
else:
    _WINPTY_OK = True   # POSIX uses the stdlib pty module; no extra dep needed

# Default safe-list of commands that can be launched without further auth.
_ALLOWED_COMMANDS = {
    "opencode", "bash", "sh", "zsh", "fish", "pwsh", "powershell", "cmd",
    "python", "python3", "node", "npm", "npx", "bun",
}


def _is_allowed(command: str) -> bool:
    """Return True if the first token of ``command`` is in the safe-list."""
    try:
        binary_name = os.path.basename(command.split()[0]).lower()
        # Strip .exe suffix on Windows
        if IS_WINDOWS:
            binary_name = binary_name.removesuffix(".exe")
        return binary_name in _ALLOWED_COMMANDS
    except (IndexError, AttributeError):
        return False


def setup_pty_routes() -> APIRouter:
    router = APIRouter(tags=["pty"])

    # ── WebSocket PTY endpoint ────────────────────────────────────────────
    @router.websocket("/ws/pty")
    async def pty_websocket(
        ws: WebSocket,
        command: str = "powershell",
        cols: int = 120,
        rows: int = 30,
    ):
        """Full PTY bridge over WebSocket.

        Query params:
          command  — shell command to run (default: powershell on Windows, bash on POSIX)
          cols     — initial terminal width  (default: 120)
          rows     — initial terminal height (default: 30)
        """
        await ws.accept()

        # Pick a sensible default shell per platform
        if not command or command.strip() in ("", "opencode"):
            command = "powershell -NoLogo" if IS_WINDOWS else "bash"

        cmd = command.strip()

        # Security: only allow safe-listed commands
        if not _is_allowed(cmd):
            await ws.send_text(
                f"\r\n\x1b[31m[PTY] Command not allowed: "
                f"{cmd.split()[0]!r}\x1b[0m\r\n"
            )
            await ws.close(1008, "command not allowed")
            return

        # Verify the binary exists on PATH
        binary = shutil.which(cmd.split()[0])
        if not binary:
            # Try with .exe suffix on Windows
            if IS_WINDOWS:
                binary = shutil.which(cmd.split()[0] + ".exe")
            if not binary:
                await ws.send_text(
                    f"\r\n\x1b[31m[PTY] Not found on PATH: "
                    f"{cmd.split()[0]!r}\x1b[0m\r\n"
                )
                await ws.close(1008, "binary not found")
                return

        try:
            if IS_WINDOWS:
                if not _WINPTY_OK:
                    await ws.send_text(
                        "\r\n\x1b[31m[PTY] pywinpty is not installed.\x1b[0m\r\n"
                        "\r\n\x1b[33mRun:  pip install pywinpty\x1b[0m\r\n"
                    )
                    await ws.close(1011, "pywinpty missing")
                    return
                await _run_winpty(ws, cmd, cols, rows)
            else:
                await _run_posix_pty(ws, cmd, cols, rows)

        except WebSocketDisconnect:
            logger.debug("PTY WebSocket disconnected: %s", cmd)
        except Exception as exc:
            logger.exception("PTY error for %r: %s", cmd, exc)
            try:
                await ws.send_text(f"\r\n\x1b[31m[PTY] Error: {exc}\x1b[0m\r\n")
                await ws.close(1011)
            except Exception:
                pass

    # ── Windows backend (pywinpty / ConPTY) ──────────────────────────────
    async def _run_winpty(ws: WebSocket, cmd: str, cols: int, rows: int):
        loop = asyncio.get_event_loop()

        # pywinpty PtyProcess.spawn — pass as list so arguments are handled correctly
        cmd_parts = cmd.split()
        proc: "winpty.PtyProcess" = _winpty.PtyProcess.spawn(  # type: ignore[attr-defined]
            cmd_parts, dimensions=(rows, cols)
        )

        # Queue for data coming from PTY → WebSocket direction
        # Using a queue + dedicated thread avoids blocking the event loop
        data_queue: asyncio.Queue = asyncio.Queue()
        stop_event = threading.Event()

        def _blocking_reader():
            """Blocking thread: reads PTY output and puts it into the asyncio queue."""
            while not stop_event.is_set():
                try:
                    chunk = proc.read(4096)
                    if chunk:
                        # Thread-safe put into asyncio queue
                        loop.call_soon_threadsafe(data_queue.put_nowait, chunk)
                    elif not proc.isalive():
                        break
                except EOFError:
                    break
                except Exception as exc:
                    if not proc.isalive():
                        break
                    logger.debug("PTY read error: %s", exc)
            # Signal end of stream
            loop.call_soon_threadsafe(data_queue.put_nowait, None)

        # Start the blocking reader in a daemon thread
        reader_thread = threading.Thread(target=_blocking_reader, daemon=True)
        reader_thread.start()

        async def _sender():
            """Coroutine: pulls data from queue and sends to WebSocket."""
            while True:
                try:
                    chunk = await asyncio.wait_for(data_queue.get(), timeout=0.5)
                    if chunk is None:
                        # Process ended
                        try:
                            await ws.send_text("\r\n\x1b[2m[process exited]\x1b[0m\r\n")
                        except Exception:
                            pass
                        break
                    if isinstance(chunk, bytes):
                        chunk = chunk.decode("utf-8", errors="replace")
                    await ws.send_text(chunk)
                except asyncio.TimeoutError:
                    # No data yet, check if process still alive
                    if not proc.isalive():
                        try:
                            await ws.send_text("\r\n\x1b[2m[process exited]\x1b[0m\r\n")
                        except Exception:
                            pass
                        break
                    continue
                except Exception as exc:
                    logger.debug("PTY sender error: %s", exc)
                    break

        sender_task = asyncio.ensure_future(_sender())
        try:
            while True:
                frame = await ws.receive()

                # WebSocket disconnect sentinel
                if frame.get("type") == "websocket.disconnect":
                    break

                raw_bytes: Optional[bytes] = frame.get("bytes")
                raw_text: Optional[str] = frame.get("text")

                if raw_bytes is not None:
                    try:
                        proc.write(raw_bytes.decode("utf-8", errors="replace"))
                    except Exception as exc:
                        logger.debug("PTY write error (bytes): %s", exc)
                elif raw_text is not None:
                    try:
                        msg = json.loads(raw_text)
                        mtype = msg.get("type", "")
                        if mtype == "input":
                            proc.write(str(msg.get("data", "")))
                        elif mtype == "run":
                            run_cmd = str(msg.get("data", {}).get("command", ""))
                            if run_cmd:
                                proc.write(f"{run_cmd}\r")
                        elif mtype == "resize":
                            c = int(msg.get("cols", cols))
                            r = int(msg.get("rows", rows))
                            try:
                                proc.setwinsize(r, c)
                            except Exception:
                                pass
                    except (json.JSONDecodeError, KeyError, ValueError):
                        # Plain text fallback — send raw
                        try:
                            proc.write(raw_text)
                        except Exception:
                            pass
        except WebSocketDisconnect:
            pass
        finally:
            stop_event.set()
            sender_task.cancel()
            try:
                proc.terminate()
            except Exception:
                pass
            try:
                proc.close()
            except Exception:
                pass

    # ── POSIX backend (stdlib pty + os.fork) ─────────────────────────────
    async def _run_posix_pty(ws: WebSocket, cmd: str, cols: int, rows: int):
        import pty as _pty
        import fcntl
        import termios
        import struct
        import signal

        master_fd, slave_fd = _pty.openpty()

        # Set initial window size on the slave
        _set_winsize(slave_fd, rows, cols, termios, struct)

        parts = cmd.split()
        pid = os.fork()
        if pid == 0:
            # ── Child process ──────────────────────────────────────────
            try:
                os.setsid()
                # Make slave the controlling terminal
                fcntl.ioctl(slave_fd, termios.TIOCSCTTY, 0)
                os.dup2(slave_fd, 0)
                os.dup2(slave_fd, 1)
                os.dup2(slave_fd, 2)
                # Close all fds except 0/1/2
                try:
                    max_fd = os.sysconf("SC_OPEN_MAX")
                except (AttributeError, ValueError):
                    max_fd = 1024
                for fd in range(3, max_fd):
                    try:
                        os.close(fd)
                    except OSError:
                        pass
                os.execvp(parts[0], parts)
            except Exception:
                pass
            os._exit(1)

        # ── Parent process ─────────────────────────────────────────────
        os.close(slave_fd)
        loop = asyncio.get_event_loop()

        async def _reader():
            while True:
                try:
                    data = await loop.run_in_executor(None, _safe_read, master_fd)
                    if data:
                        await ws.send_text(data.decode("utf-8", errors="replace"))
                    else:
                        # EOF
                        break
                except OSError:
                    break
            try:
                await ws.send_text("\r\n\x1b[2m[process exited]\x1b[0m\r\n")
            except Exception:
                pass

        reader_task = asyncio.ensure_future(_reader())
        try:
            while True:
                frame = await ws.receive()

                if frame.get("type") == "websocket.disconnect":
                    break

                raw_bytes: Optional[bytes] = frame.get("bytes")
                raw_text: Optional[str] = frame.get("text")

                if raw_bytes is not None:
                    os.write(master_fd, raw_bytes)
                elif raw_text is not None:
                    try:
                        msg = json.loads(raw_text)
                        mtype = msg.get("type", "")
                        if mtype == "input":
                            os.write(master_fd, str(msg.get("data", "")).encode())
                        elif mtype == "run":
                            run_cmd = str(msg.get("data", {}).get("command", ""))
                            if run_cmd:
                                os.write(master_fd, f"{run_cmd}\n".encode())
                        elif mtype == "resize":
                            c = int(msg.get("cols", cols))
                            r = int(msg.get("rows", rows))
                            _set_winsize(master_fd, r, c, termios, struct)
                    except (json.JSONDecodeError, KeyError, ValueError):
                        os.write(master_fd, raw_text.encode())
        except WebSocketDisconnect:
            pass
        finally:
            reader_task.cancel()
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass
            try:
                os.close(master_fd)
            except OSError:
                pass
            # Reap zombie
            try:
                os.waitpid(pid, os.WNOHANG)
            except ChildProcessError:
                pass

    return router


# ── Helpers ───────────────────────────────────────────────────────────────

def _set_winsize(fd: int, rows: int, cols: int, termios, struct) -> None:
    try:
        win = struct.pack("HHHH", rows, cols, 0, 0)
        import fcntl
        fcntl.ioctl(fd, termios.TIOCSWINSZ, win)
    except Exception:
        pass


def _safe_read(fd: int, size: int = 4096) -> bytes:
    """Blocking read; returns b'' on EOF/error."""
    try:
        data = os.read(fd, size)
        return data if data else b""
    except OSError:
        return b""
