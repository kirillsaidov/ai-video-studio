import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio } from './helpers.mjs';
const s = await studio({ start: false });
after(() => s.close());
Object.assign(process.env, { DATA_DIR: s.dir + '/data', STUDIO_RUN: '' });
const Spend = await import('../engine/spend.mjs'),
  C = await import('../engine/config.mjs');
test('limits hold when many paid requests start at once', async () => {
  C.set('limits.amount', 1);
  let n = 0;
  const r = await Promise.allSettled(
    Array.from({ length: 30 }, () =>
      Spend.paid({ project: 'a', what: 'x', estimate: 0.1 }, async () => {
        n++;
        await new Promise(r => setTimeout(r, 20));
        return { cost: 0.1, value: 1 };
      }),
    ),
  );
  assert.equal(n, 10);
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 10);
  assert.ok(Math.abs(Spend.spentOn('a') - 1) < 1e-9);
  assert.equal(Spend.spentOn('b'), 0);
});
test('failed requests are free, unless they may have been charged', async () => {
  C.set('limits.amount', null);
  await assert.rejects(
    Spend.paid({ project: 'c', what: 'x', estimate: 0.5 }, async () => {
      throw Error('no');
    }),
  );
  assert.equal(Spend.spentOn('c'), 0);
  await assert.rejects(
    Spend.paid({ project: 'c', what: 'x', estimate: 0.5 }, async () => {
      throw Object.assign(Error('timeout'), { charged: true });
    }),
  );
  assert.equal(Spend.spentOn('c'), 0.5);
});
test('the limit counts all videos, for a day, a week or a month', () => {
  C.set('limits.amount', 1.6);
  for (const [p, t] of [
    ['month', /this month/],
    ['week', /this week/],
    ['day', /today/],
  ]) {
    C.set('limits.period', p);
    assert.equal(Spend.refusal('d', 0.05), '');
    assert.match(Spend.refusal('d', 0.2), t);
  }
  C.set('limits.amount', null);
  C.set('limits.period', 'month');
  const d = new Date(2026, 11, 30, 15),
    at = p => new Date(Spend.since(p, d));
  assert.deepEqual(
    [at('day').getDate(), at('week').getDay(), at('week').getDate(), at('month').getDate()],
    [30, 1, 28, 1],
  );
  assert.equal(new Date(Spend.since('week', new Date(2027, 0, 3, 9))).getDate(), 28);
});
test('users: shared keys count for the studio and the user, own keys only for the user', async () => {
  fs.writeFileSync(
    s.dir + '/data/users.json',
    JSON.stringify({ users: [{ id: 'anna', login: 'anna', role: 'user', limit: { amount: 0.3, period: 'day' } }] }),
  );
  C.set('limits.amount', null);
  const used = Spend.spentBy('', 'month');
  await C.asUser('anna', async () => {
    await Spend.paid({ project: 'a', what: 'x', estimate: 0.2 }, async () => ({ cost: 0.2 }));
    assert.equal(Spend.spentOn('a'), 0.2);
    assert.match(Spend.refusal('a', 0.2), /your limit, set by the admin/);
  });
  assert.equal(Spend.spentBy('', 'month'), used);
  C.set('limits.amount', used + 0.25);
  assert.match(Spend.refusal('a', 0.1), /limit/);
  await C.asUser('anna', async () => {
    C.setKey('openrouter', 'anna-own-key-12345');
    assert.equal(C.ownKey('openrouter'), true);
    await Spend.paid({ project: 'a', what: 'x', estimate: 0.05 }, async () => ({ cost: 0.05 }));
  });
  assert.equal(Spend.refusal('a', 0.04), '', 'paid with her own key');
  assert.equal(C.key('openrouter'), 'router-secret-5678');
  fs.rmSync(s.dir + '/data/users.json');
  C.set('limits.amount', null);
});
test('unattended: nothing without a limit, and nothing with an unknown price', () => {
  process.env.STUDIO_RUN = '1';
  assert.match(Spend.refusal('e', 0.01), /No spending limit/);
  C.set('limits.amount', 50);
  assert.equal(Spend.refusal('e', 2), '');
  assert.match(Spend.refusal('e', null), /a person/);
  process.env.STUDIO_RUN = '';
  C.set('limits.amount', null);
});
test('a command that costs money asks first', async () => {
  await s.cli(['new', 'v', '--voice', 'openrouter', '--voice.model', 'acme/say']);
  const a = await s.cli(['speak', 'v']);
  assert.equal(a.code, 2);
  assert.match(a.err, /costs about \$0\.\d\d.*--yes/);
  assert.equal(s.mock.log.filter(x => x.p === '/or/audio/speech').length, 0);
  const b = await s.cli(['speak', 'v', '--yes']);
  assert.equal(b.code, 0, b.err);
  assert.equal(Spend.spentOn('v').toFixed(3), '0.016');
});
test('a number that now belongs to another program is not taken for work of the studio', async () => {
  const { spawn } = await import('child_process'),
    c = spawn('sleep', ['20']);
  try {
    assert.equal(C.alive(process.pid), true);
    assert.equal(C.alive(c.pid), false);
  } finally {
    c.kill();
  }
});
