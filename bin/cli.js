#!/usr/bin/env node
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const LIB = path.join(__dirname, '..', 'lib');
const { render, findDesign, loadEngine } = require(path.join(LIB, 'statusline.js'));
const DESIGNS = require(path.join(LIB, 'designs.json'));
const CONFIG = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const HOME = path.join(CONFIG, 'lucian-statusline');
const SETTINGS = path.join(CONFIG, 'settings.json');
const PREVIOUS = path.join(HOME, 'previous.json');
const FILES = ['statusline.js', 'engine.js', 'engine.en.js', 'designs.json'];
const STATES = ['fresh', 'calm', 'tight', 'out'];

const args = process.argv.slice(2), opt = {};
for (const k of ['lang', 'state']) {
  const i = args.findIndex(a => a === `--${k}` || a.startsWith(`--${k}=`));
  if (i >= 0) { const [a] = args.splice(i, 1); opt[k] = a.includes('=') ? a.split('=')[1] : args.splice(i, 1)[0]; }
}
const locale = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale;
const lang = opt.lang || (/^ko/i.test(locale) ? 'ko' : 'en');
const t = (en, ko) => lang === 'ko' ? ko : en;
const fail = msg => { console.error(msg); process.exit(1); };
if (!['en', 'ko'].includes(lang)) fail('--lang must be en or ko');

const title = d => `${String(d.no).padStart(2, '0')}  ${d.name}${lang === 'ko' ? `  ${d.ko}` : ''}`;
function pickDesign(key) {
  const d = findDesign(key);
  if (!d) fail(t(`There is no design "${key}". Use a number from 1 to ${DESIGNS.length}.`, `"${key}" 디자인은 없습니다. 1~${DESIGNS.length} 번호를 쓰세요.`));
  return d;
}

function preview(key) {
  const state = opt.state || 'calm';
  if (!STATES.includes(state)) fail(`--state: ${STATES.join(', ')}`);
  const engine = loadEngine(lang), cols = Math.min(process.stdout.columns || 120, 140);
  for (const d of key === undefined ? DESIGNS : [pickDesign(key)]) {
    console.log(`\n${title(d)}\n${render(engine, d.id, engine.makeState(state), 0, Math.max(20, cols - 4))}`);
  }
  console.log();
}

function readSettings() {
  let text;
  try { text = fs.readFileSync(SETTINGS, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
  if (!text.trim()) return {};
  try {
    const v = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch { /* reported below */ }
  fail(t(`${SETTINGS} is not valid JSON. Nothing was changed.`, `${SETTINGS} 파일이 올바른 JSON이 아닙니다. 아무것도 바꾸지 않았습니다.`));
}
const writeSettings = v => fs.writeFileSync(SETTINGS, JSON.stringify(v, null, 2) + '\n');
const isOurs = s => !!(s && typeof s.command === 'string' && s.command.replace(/\\/g, '/').includes('/lucian-statusline/statusline.js'));

function install(key) {
  const d = pickDesign(key), settings = readSettings();
  fs.mkdirSync(HOME, { recursive: true });
  for (const f of FILES) fs.copyFileSync(path.join(LIB, f), path.join(HOME, f));
  fs.writeFileSync(path.join(HOME, 'package.json'), '{ "type": "commonjs" }\n');   // in case a parent folder says "module"
  if (!isOurs(settings.statusLine)) fs.writeFileSync(PREVIOUS, JSON.stringify(settings.statusLine ?? null, null, 2) + '\n');
  const script = path.join(HOME, 'statusline.js').replace(/\\/g, '/');
  settings.statusLine = { type: 'command', command: `node "${script}" ${d.id} ${lang}`, padding: 0, refreshInterval: 1 };
  writeSettings(settings);
  preview(d.no);
  console.log(t(`Installed #${d.no} ${d.name}. It shows up in Claude Code within a few seconds; if not, open a new session.`,
    `#${d.no} ${d.name}(${d.ko})을 설치했습니다. Claude Code에 몇 초 안에 나타납니다. 안 보이면 새 세션을 여세요.`));
  console.log(t('To undo: npx github:Seokwoooo/lucian-statusline uninstall', '되돌리기: npx github:Seokwoooo/lucian-statusline uninstall'));
}

function uninstall() {
  const settings = readSettings();
  if (isOurs(settings.statusLine)) {
    let previous = null;
    try { previous = JSON.parse(fs.readFileSync(PREVIOUS, 'utf8')); } catch { /* there was none */ }
    if (previous) settings.statusLine = previous; else delete settings.statusLine;
    writeSettings(settings);
    console.log(previous ? t('Your previous statusline is back.', '이전 statusline으로 되돌렸습니다.') : t('Removed the statusline.', 'statusline을 지웠습니다.'));
  } else console.log(t('Lucian Statusline is not the current statusline, so settings.json was left alone.', '지금 쓰는 statusline이 Lucian Statusline이 아니어서 settings.json은 그대로 두었습니다.'));
  if (fs.existsSync(path.join(HOME, 'statusline.js'))) fs.rmSync(HOME, { recursive: true });
}

function help() {
  console.log(`Lucian Statusline: ${t(`${DESIGNS.length} statuslines for Claude Code`, `Claude Code 상태 줄 ${DESIGNS.length}가지`)}
https://lucianlabs.dev${t('/en', '')}/statusline/

  npx github:Seokwoooo/lucian-statusline ${t('<number>         install a design', '<번호>           디자인 설치')}
  npx github:Seokwoooo/lucian-statusline preview ${t('[number]  draw it in this terminal', '[번호]    이 터미널에서 미리 보기')}
  npx github:Seokwoooo/lucian-statusline uninstall ${t('       go back to what you had', '       이전 상태로 되돌리기')}

  --lang en|ko                    ${t('language of the statusline', 'statusline 언어')}
  --state ${STATES.join('|')}    ${t('sample data for preview', '미리 보기에 쓸 상황')}
`);
  const w = Math.max(...DESIGNS.map(d => d.name.length)) + 6;
  for (let i = 0; i < 15; i++) console.log('  ' + [i, i + 15, i + 30].filter(k => DESIGNS[k]).map(k => `${String(DESIGNS[k].no).padStart(2, '0')}  ${DESIGNS[k].name}`.padEnd(w)).join('').trimEnd());
}

const [cmd, arg] = args;
if (cmd === undefined || cmd === 'help' || cmd === '--help' || cmd === '-h' || cmd === 'list') help();
else if (cmd === 'preview') preview(arg);
else if (cmd === 'uninstall') uninstall();
else install(cmd === 'install' ? arg : cmd);
