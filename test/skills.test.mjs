// The skills and CLAUDE.md name commands, actions, settings, styles and parts. Each of them has to exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { ROOT } from './helpers.mjs';
import { ACTIONS } from '../engine/actions.mjs';
import * as C from '../engine/config.mjs';
import * as Music from '../engine/tunes.mjs';
const D = ROOT + '/skills',
  docs = [
    ...fs.readdirSync(D).map(n => [n, fs.readFileSync(`${D}/${n}/SKILL.md`, 'utf8')]),
    ['CLAUDE.md', fs.readFileSync(ROOT + '/CLAUDE.md', 'utf8')],
  ],
  source = fs.readFileSync(ROOT + '/video.mjs', 'utf8'),
  help = source,
  // What stands between backticks
  code = t => [...t.matchAll(/`([^`]+)`/g)].map(m => m[1]),
  each = f => docs.flatMap(([n, t]) => f(t, n).map(x => `${n}: ${x}`));
const GROUPS = [...new Set(Object.keys(ACTIONS).map(a => a.split('.')[0]))],
  SETTINGS = new Set(C.SETTINGS.map(s => s.name));
test('every skill says what it is for', () => {
  assert.ok(docs.length > 8);
  for (const [n, t] of docs.filter(([n]) => n !== 'CLAUDE.md')) {
    assert.match(t, new RegExp(`^---\nname: ${n}\ndescription: .{40,}\n---\n`));
  }
  const names = docs.map(d => d[0]);
  assert.deepEqual(
    each(t =>
      [...t.matchAll(/\b([a-z]+(?:-[a-z]+)+) skill\b|\bsee ([a-z]+-[a-z]+(?:-[a-z]+)?)\b/g)]
        .map(m => m[1] || m[2])
        .filter(x => !names.includes(x)),
    ),
    [],
  );
});
// Read alone, a skill has to say where it stands, and what does harm when it is missed. The same rule stands in several, so it is looked for in each.
test('each skill makes sense by itself', () => {
  const RULES = {
      'asks before costs': [
        /(ask|price)[^]{0,80}(first|cost|price|agree)|name the price/i,
        [
          'build-scenes',
          'images-and-clips',
          'voice-and-music',
          'edit-footage',
          'publish-video',
          'video-styles',
          'write-skills',
        ],
      ],
      'recorded sentences stay': [
        /record/i,
        ['plan-video', 'build-scenes', 'review-video', 'make-video', 'voice-and-music'],
      ],
      'code and output are real': [
        /(real|not remember|never from memory)/i,
        ['build-scenes', 'plan-video', 'review-video', 'make-video'],
      ],
      'people are not invented': [
        /never (invent|change)[^.]*(people|person)|No real or recognizable people|not change how real people/i,
        ['build-scenes', 'images-and-clips', 'edit-footage', 'make-video', 'publish-video'],
      ],
      'nobody answers in a job': [
        /Nobody answers|nobody answers/,
        ['make-video', 'make-series', 'review-script', 'plan-video'],
      ],
    },
    of = n => docs.find(d => d[0] === n)[1];
  for (const [what, [re, l]] of Object.entries(RULES)) for (const n of l) assert.match(of(n), re, `${n}: ${what}`);
  for (const [n, t] of docs.filter(([n]) => n !== 'CLAUDE.md')) {
    assert.ok(t.split('\n').length <= 100, n + ' is too long');
    // Some sentences before the first list or command
    const start = t
      .split(/^# .*$/m)[1]
      .trim()
      .split(/\n(?=\n?(?:[-#]|\d\.))/)[0];
    assert.ok(start.length > 150, `${n} begins without context: ${start}`);
  }
});
// Made by the studio from what the user changed, so it differs on every computer
test('the generated copy of the skills is not in git', { skip: !fs.existsSync(ROOT + '/.git') }, () => {
  const l = execFileSync('git', ['ls-files', '.claude/skills', 'data', '__tmp_results_test'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(l, '');
});
test('ordering a job belongs to one skill', () => {
  const about = n => docs.find(d => d[0] === n)[1].match(/^description: (.*)$/m)[1];
  for (const n of ['make-video', 'make-series']) assert.match(about(n), /use order-jobs instead/);
});
test('commands exist', () => {
  assert.deepEqual(
    each(t =>
      [...t.matchAll(/node video\.mjs ([a-z]+)/g)]
        .map(m => m[1])
        .filter(c => !new RegExp(`node video\\.mjs ${c}\\b|\\b${c}\\(?.*=>|'${c}'`).test(help)),
    ),
    [],
  );
});
test('actions exist, with the values that are named', () => {
  const bad = each(t =>
    code(t).flatMap(c => {
      const out = [];
      for (const m of c.matchAll(/(?:\bdo |^)([a-z]+\.[a-z]+)\b(?: '(\{.*\})')?/g)) {
        const [, a, json] = m;
        if (
          !GROUPS.includes(a.split('.')[0]) ||
          [...SETTINGS].some(n => n.startsWith(a)) ||
          /\.(js|json|md|mjs|css|png|wav)$/.test(a)
        )
          continue;
        if (!ACTIONS[a]) out.push(a);
        else if (json)
          for (const k of Object.keys(JSON.parse(json.replace(/:\s*\{\.\.\.\}/g, ':{}'))))
            if (!(k in ACTIONS[a].in)) out.push(`${a} has no "${k}"`);
      }
      return out;
    }),
  );
  assert.deepEqual(bad, []);
  assert.ok(docs.some(([, t]) => /do [a-z]+\.[a-z]+ '\{/.test(t)));
});
test('settings exist', () => {
  assert.deepEqual(
    each(t =>
      code(t)
        .filter(c => /^(assistant|listen|images|video|limits|schedule|d|look|studio)\.[a-z.]+$/.test(c))
        .filter(c => !SETTINGS.has(c) && !ACTIONS[c]),
    ),
    [],
  );
});
test('styles, ready-made parts and kinds of music are complete', () => {
  const of = n => docs.find(d => d[0] === n)[1],
    styles = fs.readdirSync(ROOT + '/styles').filter(d => fs.existsSync(`${ROOT}/styles/${d}/style.json`));
  for (const d of styles) assert.match(of('video-styles'), new RegExp(`\\b${d}\\b`), d);
  const P = [...fs.readFileSync(ROOT + '/engine/parts.js', 'utf8').matchAll(/^ {4}([a-z]+)\(c, \{/gm)].map(m => m[1]),
    named = /`P\.([^`]+)`/.exec(of('build-scenes'))[1].split(', ');
  assert.ok(P.length > 8);
  assert.deepEqual(named.sort(), P.sort());
  for (const m of Object.keys(Music.STYLES)) assert.match(of('voice-and-music'), new RegExp(`\\b${m}\\b`), m);
});
