/**
 * Workloom Studio — Zero-Dependency Embedded Web Terminal Bridge (RFC 6455 WebSocket + Python3 PTY).
 *
 * Works identically on:
 *  - Dedicated Linux VM (attaches straight into persisted `tmux` sessions like `wl-cxo` or `wrkl-chat`)
 *  - Local macOS / Linux laptops (`npx wrkl up` — attaches to local tmux if present, or spawns `$SHELL -l`)
 *
 * Architecture:
 *  - Pure Node.js RFC 6455 WebSocket framing (zero native C++ node-pty build dependencies)
 *  - Dedicated fd 3 control pipe for atomic TIOCSWINSZ terminal resizes (never collides with raw stdin bytes)
 *  - Strict session name allowlist (`/^[A-Za-z0-9._-]{1,48}$/`) — zero shell interpolation
 */
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const SESSION_RE = /^[A-Za-z0-9._-]{1,48}$/;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const PTY_PY = `
import os, sys, pty, select, fcntl, termios, struct, signal

cmd = sys.argv[1:]
cols = int(os.environ.get("WRKL_TERM_COLS", "120"))
rows = int(os.environ.get("WRKL_TERM_ROWS", "36"))

pid, master_fd = pty.fork()
if pid == 0:
    os.environ["TERM"] = "xterm-256color"
    os.environ["COLORTERM"] = "truecolor"
    try:
        os.execvp(cmd[0], cmd)
    except Exception as e:
        sys.stderr.write(f"Failed to launch {cmd}: {e}\\n")
        os._exit(127)

def set_size(r, c):
    try:
        fcntl.ioctl(master_fd, termios.TIOCSWINSZ, struct.pack("HHHH", max(4, r), max(10, c), 0, 0))
        try:
            os.kill(pid, signal.SIGWINCH)
        except Exception:
            pass
    except Exception:
        pass

set_size(rows, cols)

ctrl_fd = 3
has_ctrl = True
try:
    os.fstat(ctrl_fd)
except OSError:
    has_ctrl = False

ctrl_buf = b""
stdin_fd = sys.stdin.fileno()
stdout_fd = sys.stdout.fileno()

try:
    while True:
        rfds = [master_fd, stdin_fd]
        if has_ctrl:
            rfds.append(ctrl_fd)
        r, _, _ = select.select(rfds, [], [], 0.25)
        if master_fd in r:
            try:
                data = os.read(master_fd, 16384)
            except OSError:
                break
            if not data:
                break
            os.write(stdout_fd, data)
        if stdin_fd in r:
            try:
                data = os.read(stdin_fd, 8192)
            except OSError:
                break
            if not data:
                break
            os.write(master_fd, data)
        if has_ctrl and ctrl_fd in r:
            try:
                chunk = os.read(ctrl_fd, 256)
            except OSError:
                has_ctrl = False
                chunk = b""
            if not chunk:
                has_ctrl = False
            else:
                ctrl_buf += chunk
                while b"\\n" in ctrl_buf:
                    line, ctrl_buf = ctrl_buf.split(b"\\n", 1)
                    parts = line.decode("utf-8", "ignore").strip().split()
                    if len(parts) == 3 and parts[0] == "RESIZE":
                        try:
                            set_size(int(parts[2]), int(parts[1]))
                        except Exception:
                            pass
        wpid, _ = os.waitpid(pid, os.WNOHANG)
        if wpid == pid:
            break
finally:
    try:
        os.close(master_fd)
    except Exception:
        pass
`;

function findBin(name, extras = []) {
  const candidates = [...extras, `/usr/bin/${name}`, `/usr/local/bin/${name}`, `/opt/homebrew/bin/${name}`];
  for (const c of candidates) {
    if (c && existsSync(c)) return c;
  }
  try {
    return execFileSync('which', [name], { encoding: 'utf8', timeout: 1500 }).trim() || null;
  } catch {
    return null;
  }
}

export function listTerminalSessions() {
  const tmux = findBin('tmux');
  const sessions = [];
  if (tmux) {
    try {
      const raw = execFileSync(tmux, ['list-sessions', '-F', '#{session_name}\t#{session_windows}\t#{session_attached}\t#{session_created}'], {
        encoding: 'utf8',
        timeout: 2000,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (raw) {
        for (const line of raw.split(/\r?\n/)) {
          const [name, windows, attached, created] = line.split('\t');
          if (!name || !SESSION_RE.test(name)) continue;
          sessions.push({
            id: name,
            kind: 'tmux',
            label: name === 'wl-cxo' ? 'wl-cxo · CXO / CTO Terminal' : name,
            windows: Number(windows || 1),
            attached: Number(attached || 0) > 0,
            createdAt: created ? new Date(Number(created) * 1000).toISOString() : null,
          });
        }
      }
    } catch { /* no active tmux server */ }
  }
  // Prioritize wl-cxo first
  sessions.sort((a, b) => (a.id === 'wl-cxo' ? -1 : b.id === 'wl-cxo' ? 1 : a.id.localeCompare(b.id)));
  sessions.push({
    id: '__shell__',
    kind: 'shell',
    label: 'Local Interactive Shell',
    windows: 1,
    attached: false,
    createdAt: null,
  });
  return {
    ok: true,
    tmuxAvailable: Boolean(tmux),
    pythonAvailable: Boolean(findBin('python3')),
    defaultSession: sessions.find((s) => s.id === 'wl-cxo')?.id || sessions[0]?.id || '__shell__',
    sessions,
  };
}

export function sendKeysToTmux({ session = 'wl-cxo', text = '', enter = true, key = null } = {}) {
  const tmux = findBin('tmux');
  if (!tmux) return { ok: false, error: 'tmux is not installed on this host' };
  const cleanSession = String(session || '').trim();
  if (!SESSION_RE.test(cleanSession)) return { ok: false, error: 'Invalid tmux session name' };
  try {
    if (key) {
      const allowedKeys = new Set(['Escape', 'Tab', 'Enter', 'C-c', 'C-l', 'C-d', 'Up', 'Down', 'Left', 'Right', 'BSpace']);
      if (!allowedKeys.has(key)) return { ok: false, error: `Unsupported key: ${key}` };
      execFileSync(tmux, ['send-keys', '-t', `${cleanSession}:0.0`, key], { timeout: 2500 });
      return { ok: true, session: cleanSession, key };
    }
    const cleanText = String(text || '');
    if (cleanText) {
      execFileSync(tmux, ['send-keys', '-t', `${cleanSession}:0.0`, '-l', cleanText], { timeout: 2500 });
    }
    if (enter) {
      execFileSync(tmux, ['send-keys', '-t', `${cleanSession}:0.0`, 'Enter'], { timeout: 2500 });
    }
    return { ok: true, session: cleanSession, sentBytes: cleanText.length };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to send keys to tmux session' };
  }
}

function encodeWsFrame(payloadBuf, opcode = 0x1) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function decodeWsFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = Boolean(b1 & 0x80);
    let payloadLen = b1 & 0x7f;
    let headerLen = 2;
    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(offset + 2));
      headerLen = 10;
    }
    const maskLen = masked ? 4 : 0;
    const totalLen = headerLen + maskLen + payloadLen;
    if (offset + totalLen > buffer.length) break;
    const payload = Buffer.alloc(payloadLen);
    const dataStart = offset + headerLen + maskLen;
    if (masked) {
      const mask = buffer.subarray(offset + headerLen, dataStart);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = buffer[dataStart + i] ^ mask[i & 3];
      }
    } else {
      buffer.copy(payload, 0, dataStart, dataStart + payloadLen);
    }
    frames.push({ opcode, payload });
    offset += totalLen;
  }
  return { frames, remaining: buffer.subarray(offset) };
}

export function attachTerminalWebSocket(httpServer, { defaultCwd = process.cwd() } = {}) {
  if (!httpServer || httpServer.__wrklTerminalAttached) return;
  httpServer.__wrklTerminalAttached = true;

  httpServer.on('upgrade', (req, socket) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      if (url.pathname !== '/ws/terminal') return;

      const wsKey = req.headers['sec-websocket-key'];
      if (!wsKey) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      const accept = createHash('sha1').update(wsKey + WS_GUID).digest('base64');
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n'
        + 'Upgrade: websocket\r\n'
        + 'Connection: Upgrade\r\n'
        + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
      );

      const pythonBin = findBin('python3');
      if (!pythonBin) {
        socket.write(encodeWsFrame(Buffer.from('\r\n[wrkl] python3 is required for the embedded PTY bridge.\r\n')));
        socket.end();
        return;
      }

      const reqSession = url.searchParams.get('session') || '';
      const cols = Math.min(300, Math.max(20, Number(url.searchParams.get('cols') || 120)));
      const rows = Math.min(120, Math.max(8, Number(url.searchParams.get('rows') || 36)));
      const tmux = findBin('tmux');
      const shell = process.env.SHELL || '/bin/bash';

      let cmdArgs;
      if (reqSession && reqSession !== '__shell__' && SESSION_RE.test(reqSession) && tmux) {
        cmdArgs = [tmux, 'attach-session', '-t', reqSession];
      } else {
        cmdArgs = [shell, '-l'];
      }

      const child = spawn(pythonBin, ['-u', '-c', PTY_PY, ...cmdArgs], {
        cwd: existsSync(defaultCwd) ? defaultCwd : (process.env.HOME || '/tmp'),
        stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          TERM: 'xterm-256color',
          COLORTERM: 'truecolor',
          WRKL_TERM_COLS: String(cols),
          WRKL_TERM_ROWS: String(rows),
        },
      });

      const safeWriteWs = (buf, opcode = 0x1) => {
        if (!socket.destroyed && socket.writable) {
          try { socket.write(encodeWsFrame(buf, opcode)); } catch {}
        }
      };

      const sendResize = (c, r) => {
        try {
          if (child.stdio[3] && !child.stdio[3].destroyed) {
            child.stdio[3].write(`RESIZE ${Math.min(300, Math.max(20, Number(c) || 120))} ${Math.min(120, Math.max(8, Number(r) || 36))}\n`);
          }
        } catch {}
      };

      child.stdout.on('data', (chunk) => safeWriteWs(chunk, 0x1));
      child.stderr.on('data', (chunk) => safeWriteWs(chunk, 0x1));
      child.on('exit', (code) => {
        safeWriteWs(Buffer.from(`\r\n\x1b[90m[Session exited (code ${code ?? 0}) — click Reconnect to attach again]\x1b[0m\r\n`), 0x1);
        try { safeWriteWs(Buffer.alloc(0), 0x8); } catch {}
        try { socket.end(); } catch {}
      });

      let rxBuf = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        rxBuf = Buffer.concat([rxBuf, chunk]);
        const { frames, remaining } = decodeWsFrames(rxBuf);
        rxBuf = remaining;
        for (const f of frames) {
          if (f.opcode === 0x8) {
            try { child.kill('SIGHUP'); } catch {}
            socket.end();
            return;
          }
          if (f.opcode === 0x9) {
            safeWriteWs(f.payload, 0xA);
            continue;
          }
          if (f.opcode === 0x1 || f.opcode === 0x2) {
            const str = f.payload.toString('utf8');
            if (str.startsWith('{"__wrkl_term":')) {
              try {
                const msg = JSON.parse(str);
                if (msg.type === 'resize') sendResize(msg.cols, msg.rows);
                continue;
              } catch {}
            }
            try {
              if (child.stdin && !child.stdin.destroyed) child.stdin.write(f.payload);
            } catch {}
          }
        }
      });

      const cleanup = () => {
        try { child.kill('SIGHUP'); } catch {}
        setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 1200).unref?.();
      };
      socket.on('close', cleanup);
      socket.on('error', cleanup);
    } catch {
      try { socket.destroy(); } catch {}
    }
  });
}
