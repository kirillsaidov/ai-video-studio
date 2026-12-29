// Series on the Jobs page, by mouse and keyboard, in both browsers and on a phone. The assistant is a stand-in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { browser, sleep } from './helpers.mjs';
import { make } from './work.mjs';
const SCRIPT = '# X\n\n## 1. Start\n' + 'This calm sentence has enough words to take a few seconds. '.repeat(3) + '\n',
  videos = (...t) =>
    t.map(title => ({
      title,
      covers: `Everything about ${title}, with an example to try at home.`,
      needs: 'A kettle',
      leaves: '',
    })),
  ON = {
    'Plan of the series': {
      write: {
        'plan.json': {
          thread: 'From the first cup to a whole evening, one small step after another.',
          videos: videos('Water', 'Leaves', 'Cups'),
        },
      },
    },
    Plan: { write: { 'PLAN.md': '# Plan\n\n' + 'A fact that was checked in the source. '.repeat(15) } },
    Script: { wait: 2500, write: { 'SCRIPT.md': SCRIPT } },
    'Fits the series': {
      write: {
        'notes/series-check.json': {
          findings: [{ video: 1, problem: 'It calls the kettle a pot', change: 'Call it a kettle' }],
        },
      },
    },
    Pictures: { write: { 'scenes.js': "scene(c=>{P.title(c,{text:'Start'})});\n" } },
    'Title, text and thumbnail': { write: { 'publish.json': { title: 'Tea', description: 'A test.', tags: ['tea'] } } },
    'Notes for the series': {
      write: { 'notes/series.json': { covered: ['Water'], terms: [], examples: [], look: '', next: [] } },
    },
    'Final check': {
      write: {
        'notes/series-check.json': { findings: [] },
        'notes/report.md': 'The videos hold together. The second one is the weakest.',
      },
    },
  };
for (const [name, opt] of [
  ['chromium', {}],
  ['firefox', { name: 'firefox' }],
  ['phone', { width: 390, height: 800, touch: true }],
])
  test('a series on the page: ' + name, async () => {
    const s = await make({ 'schedule.on': true });
    s.does('any', { on: ON });
    await s.act('projects.create', {
      name: 'Old tea',
      options: { size: 720, voice: 'openrouter', 'voice.model': 'acme/say' },
    });
    await s.act('projects.move', { project: 'old-tea', folder: 'Tea' });
    fs.writeFileSync(s.video('old-tea') + '/SCRIPT.md', SCRIPT);
    const { p, errors, close } = await browser(s.url + '/#jobs', opt),
      titles = () => p.$$eval('.plan .title', l => l.map(x => x.value)),
      shot = n => p.shot?.(`series-${n}-${name}`);
    try {
      await p.click('text="New job"');
      await shot('kinds');
      await p.click('[data-kind=series]');
      await p.fill('.order input', 'Tea for everyone');
      await p.fill('.order textarea', 'For people who never made tea. Three minutes each.');
      assert.ok(await p.isVisible('text=Name of the new folder'));
      await p.selectOption('#sfolder', '=Tea', { force: true });
      await p.waitForSelector('text=those of "Old tea"');
      assert.equal(await p.isVisible('text=Name of the new folder'), false);
      assert.equal(await p.inputValue('#ssize'), '720', 'as in the last video');
      await p.fill('.order input[type=number] >> nth=0', '3');
      await p.selectOption('#pace', 'rule', { force: true });
      await p.waitForSelector('.order .says >> text=Every day');
      assert.equal(await p.isVisible('.order [aria-label=Ends]'), false, 'the number of videos is the end');
      await p.selectOption('#pace', '', { force: true });
      // Another voice: the old model does not come along
      await p.selectOption('#svoice', 'own', { force: true });
      await shot('form');
      await p.click('.order >> text="Plan the series"');
      await p.waitForSelector('.series >> text=The plan waits for you', { timeout: 20000 });
      assert.deepEqual(await titles(), ['Water', 'Leaves', 'Cups']);
      assert.equal(await p.textContent('.plan .n'), '2', 'the old video is number 1');
      await shot('plan');
      // Order, words, one less; what is typed is not taken away meanwhile
      await p.click('.plan li:nth-child(2) [aria-label=Earlier]');
      assert.deepEqual(await titles(), ['Leaves', 'Water', 'Cups']);
      assert.equal(
        await p.evaluate(() => document.activeElement.getAttribute('aria-label')),
        'Later',
        'the focus stays at the video',
      );
      await p.click('.plan li:nth-child(3) [aria-label="Take out of the plan"]');
      await p.fill('.plan li:nth-child(1) .title', 'Green leaves');
      await sleep(2600);
      assert.deepEqual(await titles(), ['Green leaves', 'Water']);
      // Another page and back
      await p.click('#nav [data-page=settings]');
      await p.click('#nav [data-page=jobs]');
      await sleep(400);
      assert.deepEqual(await titles(), ['Green leaves', 'Water']);
      await p.click('.plan >> text="Start making the videos"');
      await p.waitForSelector('.plan', { state: 'detached' });
      await p.click('.series .arrow');
      await p.waitForSelector('.series .videos >> text=Green leaves');
      assert.deepEqual(
        (await s.act('series.list')).series.map(x => [x.voice, x.options['voice.model']]),
        [['own', undefined]],
      );
      await p.waitForSelector('.series .is-working .state', { timeout: 9000 });
      // While the plan is being changed, the rest still shows what happens
      await p.click('.series >> text="Change plan"');
      await p.fill('.plan .title', 'Clear water');
      await p.click('.series >> text="Stop"');
      await p.waitForSelector('.series .status >> text=Stopped', { timeout: 4000 });
      assert.deepEqual(await titles(), ['Clear water'], 'and what was typed is there');
      await p.click('.plan >> text="Save plan"');
      await p.waitForSelector('.plan', { state: 'detached', timeout: 1500 });
      await p.waitForSelector('.series .videos >> text=Clear water');
      await p.click('.series >> text="Continue"');
      await shot('work');
      await p.waitForSelector('.series.phase-done', { timeout: 60000 });
      assert.match(await p.textContent('.series .status'), /has finished\. 2 to record/);
      assert.match(await p.textContent('.series .facts'), /0 of 2 ready/);
      assert.ok(await p.isVisible('text=The second one is the weakest'));
      await shot('done');
      // A suggestion goes into the chat of that video, and is not sent
      await p.click('.notes >> text="Correct with AI"');
      await p.waitForFunction(() => /kettle a pot/.test(document.querySelector('#chat textarea')?.value));
      assert.equal(new URL(p.url()).hash.split('/')[1], 'old-tea');
      assert.equal(s.asked('old-tea').length, 0);
      await shot('correct');
      await p.goto(s.url + '/#jobs');
      await p.waitForSelector('.notes');
      // Closed, a row still says what waits
      await p.click('.series .arrow');
      assert.equal(await p.locator('.notes').count(), 0);
      assert.equal(await p.locator('.series .torecord >> text=It is recorded').count(), 2);
      await p.reload();
      await p.waitForSelector('.series');
      assert.equal(await p.locator('.notes').count(), 0, 'as it was left');
      await p.click('.series .arrow');
      while (await p.locator('.notes >> text="Done"').count()) {
        const n = await p.locator('.notes li').count();
        await p.locator('.notes >> text="Done"').first().click();
        await p.waitForFunction(n => document.querySelectorAll('.notes li').length < n, n);
      }
      // More videos, then off the page: the videos stay
      await p.click('.series >> text="Add videos"');
      await p.fill('dialog[open] input', '3');
      await p.click('dialog[open] >> text="Plan them"');
      // Three more, and that plan waits as well, after the videos that are there
      await p.waitForSelector('.series.phase-review .plan li:nth-child(3)', { timeout: 20000 });
      assert.equal(await p.textContent('.plan .n'), '4');
      await shot('more');
      assert.deepEqual(errors, []);
    } catch (e) {
      e.stack +=
        '\n' +
        (await p.textContent('#jobs').catch(() => '')).slice(0, 900) +
        JSON.stringify((await s.act('series.list')).series.map(x => [x.phase, x.status, x.videos.map(v => v.state)]));
      throw e;
    } finally {
      await close();
    }
  });
