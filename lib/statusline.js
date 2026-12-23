#!/usr/bin/env node
// Claude Code runs this once a second and pipes the session's JSON to stdin. It prints one design.
//   node statusline.js <design number or id> [en|ko]
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const STATE = process.env.LUCIAN_STATUSLINE_STATE || path.join(__dirname, 'state');
const WINDOW = 1800;       // the forecast looks at the last 30 minutes of usage
const MEASURE = 600;       // and needs at least 10 minutes of it
const SAMPLE_EVERY = 15;   // seconds between stored samples while usage does not move
const GIT_EVERY = 5;       // seconds a git result is reused

const num = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) ?? fallback; } catch { return fallback; } };
function writeJson(file, value) {
  try {
    fs.mkdirSync(STATE, { recursive: true });
    const tmp = `${file}.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(value));
    fs.renameSync(tmp, file);
  } catch { /* history is optional */ }
}

function loadEngine(lang) { return require(lang === 'ko' ? './engine.js' : './engine.en.js'); }
function findDesign(key) {
  const list = require('./designs.json'), k = String(key ?? '').toLowerCase();
  return list.find(d => String(d.no) === k.replace(/^#?0*/, '') || d.id === k || d.name.toLowerCase() === k);
}

/* ---------- session data ---------- */
function gitInfo(dir, now) {
  const file = path.join(STATE, 'git.json'), all = readJson(file, {}), hit = all[dir];
  if (hit && now - hit.t >= 0 && now - hit.t < GIT_EVERY) return hit;
  const git = args => execFileSync('git', ['--no-optional-locks', '-C', dir, ...args],
    { encoding: 'utf8', timeout: 600, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  let info;
  try {
    const lines = git(['status', '--porcelain', '--branch']).split('\n').filter(Boolean);
    let branch = lines[0].replace(/^## /, '').replace(/^(No commits yet on|Initial commit on) /, '').split('...')[0];
    if (branch.startsWith('HEAD (')) branch = git(['rev-parse', '--short', 'HEAD']).trim();
    info = { branch, dirty: lines.length > 1 };
  } catch (e) {
    // a slow repository keeps its last known state instead of turning into "no git"
    info = e.code === 'ETIMEDOUT' && hit ? { branch: hit.branch, dirty: hit.dirty } : { branch: 'no git', dirty: false };
  }
  const next = Object.fromEntries(Object.entries(all).filter(([, v]) => now - v.t < 86400));
  next[dir] = { t: now, ...info };
  writeJson(file, next);
  return info;
}

// Compact records from the transcript. Only the part added since the last run is read, so long sessions stay cheap.
function readCompacts(file, session, now) {
  if (!file) return [];
  const cacheFile = path.join(STATE, `compact-${String(session || 'x').replace(/[^\w-]/g, '')}.json`);
  let c = readJson(cacheFile, null), fd;
  try {
    const size = fs.statSync(file).size;
    const fresh = !c || c.file !== file || c.offset > size;
    if (fresh) { c = { file, offset: 0, list: [] }; dropOldCaches(now); }
    if (size > c.offset) {
      fd = fs.openSync(file, 'r');
      const chunk = Buffer.alloc(4 * 1024 * 1024);
      let pos = c.offset, rest = Buffer.alloc(0);
      while (pos < size) {
        const n = fs.readSync(fd, chunk, 0, Math.min(chunk.length, size - pos), pos);
        if (!n) break;
        pos += n;
        const data = Buffer.concat([rest, chunk.subarray(0, n)]), end = data.lastIndexOf(10) + 1;
        rest = Buffer.from(data.subarray(end));
        const text = data.toString('utf8', 0, end);
        if (!text.includes('compact_boundary')) continue;
        for (const line of text.split('\n')) {
          if (!line.includes('compact_boundary')) continue;
          try {
            const r = JSON.parse(line), m = r.compactMetadata || {};
            if (r.type !== 'system' || r.subtype !== 'compact_boundary' || r.isSidechain) continue;
            c.list.push({ trigger: m.trigger === 'manual' ? 'manual' : 'auto', at: Date.parse(r.timestamp) / 1000 || 0, pre: m.preTokens || 0, post: m.postTokens || 0 });
          } catch { /* skip a broken line */ }
        }
      }
      c.offset = pos - rest.length;
      writeJson(cacheFile, c);
    }
  } catch { /* keep what we have */ } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* closed */ } }
  return c ? c.list : [];
}
function dropOldCaches(now) {
  try {
    for (const f of fs.readdirSync(STATE)) {
      const p = path.join(STATE, f);
      if (/^compact-[\w-]+\.json$/.test(f) && now - fs.statSync(p).mtimeMs / 1000 > 30 * 86400) fs.unlinkSync(p);
    }
  } catch { /* nothing to clean */ }
}

// The 5-hour and weekly limits, and how fast each one is moving (% per hour). Every session shares the same samples.
function limits(input, now) {
  const file = path.join(STATE, 'samples.json'), saved = readJson(file, {});
  let changed = false;
  const one = key => {
    const rl = input.rate_limits && input.rate_limits[key];
    let used = num(rl && rl.used_percentage), reset = num(rl && rl.resets_at);
    let list = Array.isArray(saved[key]) ? saved[key].filter(p => p.t <= now && now - p.t <= WINDOW) : [];
    if (used == null || reset == null || reset <= now) {
      // Claude Code sends limits only after the first reply. Until then use the last sample, if its window is still open.
      const last = list[list.length - 1];
      if (!last || !(last.reset > now)) return { known: false, used: 0, reset: 60, rate: null, wait: MEASURE };
      ({ used, reset } = last);
    }
    list = list.filter(p => Math.abs(p.reset - reset) < 120);
    const last = list[list.length - 1];
    if (last && last.used > used) used = last.used;   // usage only goes up inside a window: an idle session reports an older number
    if (!last || now - last.t >= SAMPLE_EVERY || last.used !== used) { list.push({ t: now, used, reset }); changed = true; }
    saved[key] = list;
    const span = now - list[0].t;
    return { known: true, used, reset: reset - now, rate: span >= MEASURE ? (used - list[0].used) / span * 3600 : null, wait: Math.max(0, MEASURE - span) };
  };
  const out = { h5: one('five_hour'), d7: one('seven_day') };
  if (changed) writeJson(file, saved);
  return out;
}

function liveState(input, now) {
  const ws = input.workspace || {}, cw = input.context_window || {}, model = input.model || {}, u = cw.current_usage;
  const dir = ws.current_dir || input.cwd || process.cwd();
  const compacts = readCompacts(input.transcript_path, input.session_id, now)
    .map(c => ({ trigger: c.trigger, ago: Math.max(0, now - c.at), pre: c.pre, post: c.post }));
  const win = num(cw.context_window_size) || 200000;
  let ctxTok = u ? (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) : null;
  if (ctxTok == null && num(cw.used_percentage) != null) ctxTok = cw.used_percentage / 100 * win;
  if (ctxTok == null) ctxTok = compacts.length ? compacts[compacts.length - 1].post : 0;
  const L = limits(input, now), git = gitInfo(dir, now);
  return {
    known: { h5: L.h5.known, d7: L.d7.known },
    s: {
      model: String(model.display_name || model.id || 'Claude').replace(/\s*\([^)]*context\)/i, ''),
      effort: (input.effort && input.effort.level) || '-',
      folder: path.basename(dir) || dir, branch: git.branch, dirty: git.dirty,
      win, ctxTok, compacts,
      h5: L.h5.used, h5Reset: L.h5.reset, h5Rate: L.h5.rate,
      d7: L.d7.used, d7Reset: L.d7.reset, d7Rate: L.d7.rate,
      measureLeft: L.h5.rate == null ? L.h5.wait : L.d7.wait,
      elapsed: ((input.cost && input.cost.total_duration_ms) || 0) / 1000
    }
  };
}

/* ---------- drawing ---------- */
// A limit Claude Code has not reported must not read as "0%". Draw the design again with other numbers in its place:
// whatever changes came from that limit, and becomes "--".
const NUMBER = /\d+/g;
function hideUnknown(lines, build, s, known) {
  const probe = { ...s };
  if (!known.h5) Object.assign(probe, { h5: 7, h5Reset: 120 });
  if (!known.d7) Object.assign(probe, { d7: 7, d7Reset: 120 });
  const other = build(probe), numbers = line => line.flatMap(g => g.gauge ? [] : g[0].match(NUMBER) || []);
  return lines.map((line, y) => {
    const a = numbers(line), b = other[y] ? numbers(other[y]) : [];
    if (a.length !== b.length) return line;
    let i = 0;
    return line.map(g => {
      if (g.gauge) return g;
      let text = g[0].replace(/\d+(?:%|[a-z](?![a-z]))?/g, m => { const n = m.match(NUMBER)[0], hit = a[i] !== b[i]; i++; return hit ? '--'.padStart(m.length).slice(-Math.max(m.length, 1)) : m; });
      text = text.replace(/\d\d:--:\d\d/g, '--:--:--');
      return text === g[0] ? g : [text, ...g.slice(1)];
    });
  });
}

const rgb = c => `${c >> 16 & 255};${c >> 8 & 255};${c & 255}`;
function render(engine, id, s, run, avail, known = { h5: true, d7: true }) {
  const P = engine.vp('dark'), design = engine.DESIGNS.find(d => d.id === id), build = st => design.build(st, P, run, avail);
  let lines = build(s);
  if (!known.h5 || !known.d7) lines = hideUnknown(lines, build, s, known);
  return lines.map(segs => {
    const g = new engine.Grid(avail, 1);
    engine.layLine(g, 0, 0, avail, segs, engine.THEMES.dark);
    let end = avail;
    while (end > 0 && g.w[end - 1] !== 2 && g.ch[end - 1] === ' ' && g.bg[end - 1] === -1) end--;
    // Claude Code keeps only single SGR codes, and trims plain spaces at both ends of a line: start with a code.
    let out = '\x1b[0m', cur = '';
    for (let i = 0; i < end; i++) {
      if (g.w[i] === 2) continue;   // right half of a wide character
      const fg = g.fg[i], bg = g.bg[i];
      // P.label means "no colour": Claude Code draws such text in its own grey
      const style = (g.b[i] ? '\x1b[1m' : '') + (fg >= 0 && fg !== P.label ? `\x1b[38;2;${rgb(fg)}m` : '') + (bg >= 0 ? `\x1b[48;2;${rgb(bg)}m` : '');
      if (style !== cur) { out += (cur ? '\x1b[0m' : '') + style; cur = style; }
      out += g.ch[i];
    }
    return out + '\x1b[0m';
  }).join('\n');
}

function readStdin() {
  return new Promise(resolve => {
    if (process.stdin.isTTY) return resolve('');
    let buf = '';
    const done = () => { clearTimeout(timer); process.stdin.destroy(); resolve(buf); };
    const timer = setTimeout(done, 700);
    process.stdin.setEncoding('utf8').on('data', d => { buf += d; }).on('end', done).on('error', done);
  });
}

async function main() {
  const design = findDesign(process.argv[2]) || findDesign(1), engine = loadEngine(process.argv[3]);
  const avail = Math.max(20, (parseInt(process.env.COLUMNS, 10) || 120) - 4);
  let input = {};
  try { input = JSON.parse(await readStdin()) || {}; } catch { /* draw with defaults */ }
  const now = Math.floor(Date.now() / 1000), { s, known } = liveState(input, now);
  return render(engine, design.id, s, now, avail, known);
}

module.exports = { render, liveState, findDesign, loadEngine };
if (require.main === module) {
  main().then(out => process.stdout.write(out + '\n'))
    .catch(e => process.stdout.write(`statusline error: ${String(e && e.message || e).split('\n')[0].slice(0, 80)}\n`));
}
