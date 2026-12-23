'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lucian-statusline-'));
const strip = s => s.replace(/\x1b\[[\d;]*m/g, '');
const now = () => Math.floor(Date.now() / 1000);
const run = (state, input, args = ['1', 'en']) => strip(execFileSync(process.execPath, [path.join(ROOT, 'lib/statusline.js'), ...args],
  { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env: { ...process.env, COLUMNS: '120', LUCIAN_STATUSLINE_STATE: state } }));
const session = (dir, used, extra = {}) => ({
  session_id: 'a', model: { display_name: 'Opus 5.6 (1M context)' }, effort: { level: 'high' }, workspace: { current_dir: dir }, cost: { total_duration_ms: 527000 },
  context_window: { context_window_size: 1000000, current_usage: { input_tokens: 10000, cache_creation_input_tokens: 20000, cache_read_input_tokens: 130000 } },
  rate_limits: { five_hour: { used_percentage: used, resets_at: now() + 7230 }, seven_day: { used_percentage: 18, resets_at: now() + 200000 } }, ...extra
});

test('draws the session Claude Code sends', () => {
  const dir = tmp(), out = run(path.join(dir, 'state'), session(dir, 32));
  assert.match(out, /✦ Opus 5\.6 +high/);
  assert.match(out, new RegExp(path.basename(dir)));
  assert.match(out, /no git/);
  assert.match(out, /5h +32%.*2h00m/);
  assert.match(out, /week +18%/);
  assert.match(out, /context +16%/);
  assert.match(out, /8m47s/);
});

test('reads the git branch and whether it has changes', () => {
  const dir = tmp(), git = (...a) => execFileSync('git', ['-C', dir, ...a], { stdio: 'ignore' });
  git('init', '-b', 'feature/x');
  assert.match(run(path.join(tmp(), 's'), session(dir, 1)), /feature\/x ✓/);
  fs.writeFileSync(path.join(dir, 'new.txt'), 'x');
  assert.match(run(path.join(tmp(), 's'), session(dir, 1)), /feature\/x \*/);
});

test('forecasts from saved samples, and an idle session does not pull the number back', () => {
  const dir = tmp(), state = path.join(dir, 'state'), t = now(), input = session(dir, 40);
  fs.mkdirSync(state);
  const reset = input.rate_limits.five_hour.resets_at, week = input.rate_limits.seven_day.resets_at;
  fs.writeFileSync(path.join(state, 'samples.json'), JSON.stringify({ five_hour: [{ t: t - 1200, used: 30, reset }], seven_day: [{ t: t - 1200, used: 18, reset: week }] }));
  assert.match(run(state, input), /5h +40%.*at reset 100%|5h +40%.*empty/);
  assert.match(run(state, session(dir, 35)), /5h +40%/);
});

test('shows -- before the first reply, then the last known numbers in a new session', () => {
  const dir = tmp(), state = path.join(dir, 'state'), fresh = { ...session(dir, 0), rate_limits: undefined };
  assert.match(run(state, fresh), /5h +--/);
  run(state, session(dir, 32));
  assert.match(run(state, fresh), /5h +32%/);
});

test('counts compacts from the transcript, also when it grows', () => {
  const dir = tmp(), state = path.join(dir, 'state'), file = path.join(dir, 't.jsonl');
  const compact = trigger => JSON.stringify({ type: 'system', subtype: 'compact_boundary', timestamp: new Date(Date.now() - 300000).toISOString(), compactMetadata: { trigger, preTokens: 500000, postTokens: 20000 } }) + '\n';
  const input = session(dir, 32, { transcript_path: file });
  fs.writeFileSync(file, '{"type":"user"}\n' + compact('auto'));
  assert.match(run(state, input), /1 compact|compact(s|ed)? 1|1×|1x/i);
  fs.appendFileSync(file, compact('manual'));
  assert.match(run(state, input), /2 compact|compact(s|ed)? 2|2×|2x/i);
});

test('always prints something', () => {
  for (const input of ['', 'not json', '{}', '[]', 'null', '{"rate_limits":{"five_hour":null}}']) for (const d of ['1', '24', '44', 'nope']) {
    const r = run(path.join(tmp(), 's'), input, [d, 'ko']);
    assert.ok(r.trim().length > 20 && !r.includes('statusline error'), `${JSON.stringify(input)} ${d}: ${r}`);
  }
});

const cli = (config, ...args) => spawnSync(process.execPath, [path.join(ROOT, 'bin/cli.js'), ...args], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: config, LANG: 'en_US.UTF-8', LC_ALL: '' } });
const settings = config => JSON.parse(fs.readFileSync(path.join(config, 'settings.json'), 'utf8'));

test('install keeps other settings, and uninstall brings the old statusline back', () => {
  const config = path.join(tmp(), 'with space'), before = { model: 'opus', statusLine: { type: 'command', command: 'bash ~/mine.sh' }, hooks: { a: [] } };
  fs.mkdirSync(config);
  fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify(before));
  assert.equal(cli(config, '2').status, 0);
  const s = settings(config);
  assert.equal(s.model, 'opus');
  assert.deepEqual(s.hooks, { a: [] });
  assert.equal(s.statusLine.refreshInterval, 1);
  const out = execFileSync('sh', ['-c', s.statusLine.command], { input: JSON.stringify(session(config, 32)), encoding: 'utf8', env: { ...process.env, COLUMNS: '120' } });
  assert.match(strip(out), /╭─ 5h/);
  assert.equal(cli(config, '23', '--lang', 'ko').status, 0);   // switching designs must not forget the original
  assert.match(settings(config).statusLine.command, / b2 ko$/);
  assert.equal(cli(config, 'uninstall').status, 0);
  assert.deepEqual(settings(config), before);
  assert.ok(!fs.existsSync(path.join(config, 'lucian-statusline')));
});

test('works with no settings file, and leaves a broken one alone', () => {
  const config = path.join(tmp(), 'new');
  assert.equal(cli(config, '1').status, 0);
  assert.equal(cli(config, 'uninstall').status, 0);
  assert.deepEqual(settings(config), {});
  fs.writeFileSync(path.join(config, 'settings.json'), '{ broken');
  assert.equal(cli(config, '1').status, 1);
  assert.equal(fs.readFileSync(path.join(config, 'settings.json'), 'utf8'), '{ broken');
  assert.ok(!fs.existsSync(path.join(config, 'lucian-statusline')));
  assert.equal(cli(config, '99').status, 1);
});
