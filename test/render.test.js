'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { render, findDesign, loadEngine } = require('../lib/statusline.js');
const DESIGNS = require('../lib/designs.json');

const STATES = ['fresh', 'calm', 'tight', 'out', 'after'], WIDTHS = [136, 116, 96, 76, 56];
const strip = s => s.replace(/\x1b\[[\d;]*m/g, '');

function parse(engine, line, cols) {   // terminal line -> cells
  const g = new engine.Grid(cols, 1);
  let x = 0, fg = -1, bg = -1, b = 0;
  for (const t of line.match(/\x1b\[[\d;]*m|[\s\S]/gu) || []) {
    if (t.length > 2 && t[0] === '\x1b') {
      assert.match(t, /^\x1b\[(?:\d{1,3})(?:;2;\d{1,3};\d{1,3};\d{1,3})?m$/, 'Claude Code passes only single SGR codes');
      const n = t.slice(2, -1).split(';').map(Number);
      if (n[0] === 0) { fg = bg = -1; b = 0; } else if (n[0] === 1) b = 1;
      else if (n[0] === 38) fg = n[2] << 16 | n[3] << 8 | n[4]; else if (n[0] === 48) bg = n[2] << 16 | n[3] << 8 | n[4];
    } else x = g.put(x, 0, t, fg, bg, b);
  }
  return g;
}

test('the list has 44 designs and every one exists in both engines', () => {
  assert.equal(DESIGNS.length, 44);
  assert.deepEqual(DESIGNS.map(d => d.no), Array.from({ length: 44 }, (_, i) => i + 1));
  for (const lang of ['en', 'ko']) for (const d of DESIGNS) assert.ok(loadEngine(lang).DESIGNS.some(x => x.id === d.id), d.id);
  assert.equal(findDesign('2').id, 'ref-frames');
  assert.equal(findDesign('#02').id, 'ref-frames');
  assert.equal(findDesign('frames').id, 'ref-frames');
  assert.equal(findDesign('45'), undefined);
});

for (const lang of ['en', 'ko']) test(`terminal output matches the design cell by cell (${lang})`, () => {
  const engine = loadEngine(lang), P = engine.vp('dark');
  for (const d of DESIGNS) for (const st of STATES) for (const avail of WIDTHS) for (const run of [0, 1]) {
    const at = `#${d.no} ${st} ${avail}`, got = render(engine, d.id, engine.makeState(st), run, avail).split('\n');
    const want = engine.DESIGNS.find(x => x.id === d.id).build(engine.makeState(st), P, run, avail);
    assert.equal(got.length, want.length, at);
    want.forEach((segs, y) => {
      const a = new engine.Grid(avail, 1), c = parse(engine, got[y], avail);
      engine.layLine(a, 0, 0, avail, segs, engine.THEMES.dark);
      for (let i = 0; i < avail; i++) {
        assert.equal(c.ch[i], a.ch[i], `${at} line ${y} cell ${i}`);
        assert.equal(c.bg[i], a.bg[i], `${at} line ${y} background ${i}`);
        if (a.ch[i] === ' ' || a.w[i] === 2) continue;   // colour and weight do not show on a blank cell
        assert.equal(c.fg[i], a.fg[i] === P.label ? -1 : a.fg[i], `${at} line ${y} colour ${i}`);
        assert.equal(c.b[i], a.b[i], `${at} line ${y} weight ${i}`);
      }
    });
  }
});

test('English output has no Korean in it', () => {
  const engine = loadEngine('en');
  for (const d of DESIGNS) for (const st of STATES) for (const avail of WIDTHS) assert.doesNotMatch(strip(render(engine, d.id, engine.makeState(st), 0, avail)), /[가-힣]/, `#${d.no} ${st} ${avail}`);
});

test('a limit that was not reported is never drawn as a number', () => {
  for (const lang of ['en', 'ko']) for (const d of DESIGNS) for (const avail of WIDTHS) {
    const engine = loadEngine(lang), base = { ...engine.makeState('calm'), measureLeft: 600 };
    const none = { h5: 0, h5Reset: 60, h5Rate: null, d7: 0, d7Reset: 60, d7Rate: null };
    const text = strip(render(engine, d.id, { ...base, ...none }, 0, avail, { h5: false, d7: false }));
    assert.doesNotMatch(text, /(^|\D)(0|100)%|(^|[^\dh])1m(?!\w)|(^|\D)1분(?! )/m, `${lang} #${d.no} ${avail}\n${text}`);
    assert.match(text, /16%|84%/, `${lang} #${d.no} ${avail}\n${text}`);   // the context is known and stays (used or left)
  }
});
