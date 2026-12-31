// Talks to the native helper (helper.ps1 / helper.cs) over stdin/stdout lines.
const { spawn } = require('child_process');
const EventEmitter = require('events');

class HelperClient extends EventEmitter {
  constructor(opts) { super(); this.opts = opts || {}; this.child = null; this.buf = ''; this.ready = false; this.stopped = false; this.restarts = 0; this.mode = this.opts.exe ? 'exe' : 'script'; this.everReady = false; this.startedAt = 0; }
  start() {
    if (this.child) return;
    const sp = this.opts.spawn || spawn; let child;
    try {
      // Preferred: the helper compiled once to its own .exe (fast, nothing for PowerShell to compile on every start). Fallback: PowerShell compiles it.
      this.startedAt = Date.now();
      if (this.mode === 'exe' && this.opts.exe) child = sp(this.opts.exe, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      else child = sp('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', this.opts.script], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) { this.emit('error-line', 'spawn failed: ' + e.message); this._fallback(); return; }
    this.child = child;
    child.stdout.on('data', d => { if (this.child === child) this._data(d); });
    child.stderr && child.stderr.on('data', d => this.emit('error-line', String(d).slice(0, 400)));
    let gone = false;
    const over = why => {   // 'exit' and 'error' can both fire for one process: handle it once
      if (gone) return; gone = true; if (this.child === child) { this.child = null; this.ready = false; }
      if (this.stopped) return;
      if (this.mode === 'exe' && !this.everReady && this.opts.script) { this.mode = 'script'; this.emit('error-line', 'The helper program would not start' + (why ? ' (' + why + ')' : '') + ', trying the PowerShell way.'); this.restarts = 0; setTimeout(() => this.start(), 300); return; }
      this.total = (this.total || 0) + 1; if (this.restarts < 3 && this.total <= 6) { this.restarts++; setTimeout(() => this.start(), 1500); }
    };
    child.on('exit', () => over(''));
    child.on('error', e => { this.emit('error-line', e.message); over(e.code || e.message); });
  }
  _fallback() { if (this.mode === 'exe' && this.opts.script) { this.mode = 'script'; setTimeout(() => this.start(), 300); } }
  _data(chunk) {
    this.buf += chunk.toString('utf8'); let i;
    while ((i = this.buf.indexOf('\n')) >= 0) { const line = this.buf.slice(0, i).replace(/\r$/, ''); this.buf = this.buf.slice(i + 1); if (line) this._line(line); }
  }
  _line(l) {
    const parts = l.split(' '), cmd = parts[0], r = parts.slice(1);
    switch (cmd) {
      case 'READY': this.ready = true; this.everReady = true; this.restarts = 0; this.emit('ready'); break;
      case 'GUIDE': this.emit('guide', r[0] || '', r[1] || '0', parseInt(r[2], 10) || 0, r[3] === '1'); break;
      case 'PADS': this.emit('pads', parseInt(r[0], 10) || 0); break;
      case 'WIN': this.emit('win', { hwnd: r[0], pid: parseInt(r[1], 10) || 0, w: parseInt(r[2], 10) || 0, h: parseInt(r[3], 10) || 0 }); break;
      case 'WINS': try { this.emit('wins', JSON.parse(r.join(' '))); } catch (_) { this.emit('wins', []); } break;
      case 'FS': this.emit('fs', r.join(' ')); break;
      case 'GONE': this.emit('gone'); break;
      case 'NOWIN': this.emit('nowin'); break;
      case 'ERR': this.emit('error-line', r.join(' ')); break;
      case 'DIAG': this.emit('diag', r.join(' ')); break;
      case 'PONG': this.emit('pong'); break;
      case 'DESK': this.emit('desk', r[0] || '', r.slice(1)); break;
      case 'MONS': try { this.emit('mons', JSON.parse(r.join(' '))); } catch (_) { this.emit('mons', []); } break;
      case 'MONRES': this.emit('monres', r.join(' ')); break;
      case 'SCREEN': this.emit('screen', r[0] || ''); break;
      case 'PAD': this.emit('padin', parseInt(r[0], 10) || 0, r[1] || ''); break;
      case 'BAT': this.emit('battery', parseInt(r[0], 10) || 0, parseInt(r[1], 10) || 0, parseInt(r[2], 10) || 0); break;
    }
  }
  send(line) { try { if (this.child && this.child.stdin && this.child.stdin.writable) this.child.stdin.write(line + '\n'); } catch {} }
  watch(pid, mode, skPid) { this.send('WATCH ' + (pid | 0) + ' ' + (/^(auto|stretch|aspect|altenter|f11|off)$/.test(mode) ? mode : 'auto') + ' ' + (skPid | 0)); }
  winFit(hwnd) { this.send('WINFIT ' + (/^-?\d+$/.test(String(hwnd || 0)) ? (hwnd || 0) : 0)); }
  remote(on, fit, taskbar) { this.send('REMOTE ' + (on ? 1 : 0) + ' ' + (/^(auto|stretch|aspect)$/.test(fit) ? fit : 'auto') + ' ' + (taskbar === false ? 0 : 1)); }
  listWins() { this.send('LISTWINS'); }
  taskbar(on) { this.send('TASKBAR ' + (on ? 1 : 0)); }
  restoreWin() { this.send('RESTOREWIN'); }
  unwatch() { this.send('UNWATCH'); }
  minimize(hwnd) { if (/^-?\d+$/.test(String(hwnd))) this.send('MIN ' + hwnd); }
  restore(hwnd) { if (/^-?\d+$/.test(String(hwnd))) this.send('RESTORE ' + hwnd); }
  fixFullscreen(hwnd) { if (/^-?\d+$/.test(String(hwnd))) this.send('FIXFS ' + hwnd); }
  desk(on, speed, chord) { this.send('DESK ' + (on ? 1 : 0) + ' ' + Math.max(1, Math.min(10, speed | 0 || 5)) + ' ' + (chord === false ? 0 : 1)); }
  screen(on) { this.send('SCREEN ' + (on ? 1 : 0)); }
  // Project mode: list the plugged-in screens, and turn exactly one of them on or off
  monitors(ms) { return new Promise(res => { if (!this.ready) return res(null); let done = false; const t = setTimeout(() => { if (!done) { done = true; this.removeListener('mons', f); res(null); } }, ms || 8000); const f = l => { if (done) return; done = true; clearTimeout(t); res(l); }; this.once('mons', f); this.send('MON'); }); }
  monitorSet(on, id, ms) { return new Promise(res => { if (!this.ready) return res({ ok: false, error: 'The controller helper is not running.' }); let done = false; const t = setTimeout(() => { if (!done) { done = true; this.removeListener('monres', f); res({ ok: false, error: 'Windows took too long to answer.' }); } }, ms || 15000); const f = m => { if (done) return; done = true; clearTimeout(t); res(/^ok/.test(m) ? { ok: true, how: String(m).replace(/^ok\s*/, '') } : { ok: false, error: String(m).replace(/^err\s*/, '') }); }; this.once('monres', f); this.send('MONSET ' + (on ? 1 : 0) + ' ' + id); }); }
  projGuard(id) { this.send('PROJGUARD ' + (id || '-')); }
  batteryNow() { this.send('BATQ'); }
  typeText(text) { const u = []; for (let i = 0; i < String(text || '').length && u.length < 400; i++) u.push(String(text).charCodeAt(i)); if (u.length) this.send('IT ' + u.join(',')); }
  padIn(on) { this.send('PADIN ' + (on ? 1 : 0)); }
  closeWindow(hwnd) { if (/^-?\d+$/.test(String(hwnd))) this.send('CLOSE ' + hwnd); }
  focus(hwnd) { if (/^-?\d+$/.test(String(hwnd))) this.send('FOCUS ' + hwnd); }
  stop() { this.stopped = true; this.send('QUIT'); try { this.child && this.child.kill(); } catch {} }
}
module.exports = { HelperClient };
