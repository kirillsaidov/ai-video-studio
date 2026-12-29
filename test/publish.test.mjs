import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { studio, browser, ready, unzip, ff } from './helpers.mjs';
const s = await studio();
after(() => s.close());
await s.cli(['new', 'tiny']);
const proj = () => s.api('projects/tiny');
test('generated voice, music, thumbnail, final video and downloads', async () => {
  const { p, errors, close } = await browser(s.url + '/#/tiny');
  try {
    await ready(p);
    const launch = async sel => {
        const w = p.waitForResponse(
          r => /\/(render|do\/music\.make)$/.test(r.url()) && r.request().method() === 'POST',
        );
        await p.click(sel);
        const r = await w;
        assert.ok(r.ok(), await r.text());
        const j = await s.done();
        await p.waitForTimeout(1200);
        return j;
      },
      open = async () => {
        await p.click('#speak');
        await p.waitForFunction(() => !document.querySelector('#ggo').disabled);
      };
    await open();
    assert.match(await p.$eval('#gvoice option', o => o.textContent), /My voice \(yours\)/);
    await p.waitForFunction(() => /not known/.test(document.querySelector('#gcost').textContent));
    await p.selectOption('#gscope', 'missing');
    let j = await launch('#ggo');
    assert.equal(j.state, 'done', j.error);
    const x = await proj();
    assert.ok(x.scenes.every(s => s.recorded.every(k => k === 'voice')));
    const l = x.scenes[0].lines[0];
    assert.ok(l.end - l.start > 1.4 && l.end - l.start < 2, 'silence is trimmed');
    await open();
    await p.selectOption('#gmodel', 'eleven_flash_v2_5');
    await p.selectOption('#gscope', 'line');
    j = await launch('#ggo');
    assert.match(j.error, /Quota exceeded/);
    await open();
    await p.selectOption('#gprov', 'openrouter');
    await p.waitForFunction(
      () => document.querySelector('#gmodel').value === 'acme/say' && !document.querySelector('#ggo').disabled,
    );
    await p.selectOption('#gscope', 'line');
    await p.waitForFunction(() => /About|less/.test(document.querySelector('#gcost').textContent));
    await p.shot('speak');
    j = await launch('#ggo');
    assert.equal(j.state, 'done', j.error);
    await p.click('[data-view=music]');
    await p.selectOption('#music select >> nth=0', 'calm');
    j = await launch('text="Make music"');
    assert.match((await proj()).music.file, /^audio\/music-calm-\d+\.wav$/);
    ff('-f', 'lavfi', '-i', 'sine=300:d=12', s.dir + '/m.mp3');
    await p.setInputFiles('#music input[type=file]', s.dir + '/m.mp3');
    await p.click('#music >> text="Upload"');
    await p.waitForTimeout(1200);
    const pieces = async () => (await s.api('do/music.list', { project: (await proj()).name })).pieces.map(x => x.file);
    assert.match((await proj()).music.file, /music-calm/, 'an upload replaces nothing by itself');
    assert.ok((await pieces()).includes('audio/music-uploaded.mp3'));
    await p.fill('#music textarea', 'soft piano and light drums');
    j = await launch('text="Compose"');
    assert.ok((await pieces()).includes('audio/music-composed.mp3'), j.error);
    await p.locator('.tunes li', { hasText: 'soft piano' }).getByText('Use for the whole video').click();
    await p.waitForFunction(() =>
      document.querySelector('.tunes .badge')?.closest('li').textContent.includes('soft piano'),
    );
    assert.equal((await proj()).music.file, 'audio/music-composed.mp3');
    await p.click('[data-view=publish]');
    await p.fill('#publish input >> nth=0', 'My title');
    await p.fill('#publish textarea', 'About this');
    await p.fill('#publish input >> nth=1', 'dlang, pandas');
    await p.waitForTimeout(1500);
    j = await launch('text=Make thumbnail');
    assert.equal(j.state, 'done', j.error);
    await p.click('#make');
    await p.waitForSelector('#xform select');
    await p.click('#xgo');
    j = await s.done();
    await p.waitForTimeout(1200);
    assert.equal(j.state, 'done', j.error);
    await p.waitForSelector('#player[open]');
    await p.click('#closeplayer');
    await p.waitForTimeout(400);
    await p.shot('publish');
    const get = async t => {
      const [d] = await Promise.all([p.waitForEvent('download'), p.click('text=' + t)]);
      await d.saveAs(s.dir + '/x.zip');
      return unzip(s.dir + '/x.zip');
    };
    const yt = await get('Download for YouTube');
    assert.deepEqual(Object.keys(yt), [
      'tiny.mp4',
      'captions.srt',
      'chapters.txt',
      'thumbnail.png',
      'youtube.txt',
      'script.md',
    ]);
    assert.match(yt['youtube.txt'].toString(), /My title[\s\S]*0:00 Opening[\s\S]*dlang, pandas/);
    const all = await get('Download whole project');
    assert.ok(all['tiny/SCRIPT.md']);
    for (const v of [...Object.values(yt), ...Object.values(all)])
      assert.ok(!v.includes('secret-'), 'no keys in downloads');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
