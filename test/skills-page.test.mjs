// The Skills page: cards, reading, writing, comparing, the way back to the original
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { ROOT, browser, firefox, hasFirefox } from './helpers.mjs';
import { make } from './work.mjs';
const COUNT = fs.readdirSync(ROOT + '/skills').length;
for (const [name, start, on, how] of [
  ['chromium', browser, true, {}],
  ['firefox', firefox, hasFirefox(), {}],
  ['phone', browser, true, { width: 390, height: 800, touch: true }],
])
  test('the Skills page: ' + name, { skip: !on && 'Firefox is not installed' }, async () => {
    const s = await make(),
      { p, errors, close } = await start(s.url + '/#jobs', how),
      see = (q, state = 'visible') => p.waitForSelector(q, { state }),
      sure = t => p.click(`dialog.question >> text="${t}"`),
      cards = () => p.locator('.skillcards li').count();
    try {
      await p.click('#nav >> text="Skills"');
      await see('.skillcards');
      assert.equal(await cards(), COUNT);
      assert.equal(await p.getAttribute('#nav [data-page=skills]', 'aria-current'), 'page');
      const order = await p.$$eval('#nav [data-page]', l => l.map(a => a.dataset.page));
      assert.deepEqual(order.slice(2, 5), ['jobs', 'skills', 'settings']);
      await p.shot?.('skills-' + name);
      await p.fill('#skills input[type=search]', 'thumbnail');
      assert.ok((await cards()) < COUNT);
      await p.fill('#skills input[type=search]', '');
      // Read and change a built-in one
      await p.click('[data-skill=plan-video] a');
      await see('.skilltext >> text="The script"');
      await p.click('text="Edit"');
      const text = '#skills textarea.code',
        was = await p.inputValue(text);
      await p.fill(text, was.replace('Written for speaking', 'Written to be spoken') + '\n\n- Mine.');
      await p.click('#skills .chips >> text="Preview"');
      await see('.skillform .skilltext >> text="Mine."');
      // Nothing is lost by a click beside it
      await p.click('#nav >> text="Jobs"');
      await sure('Stay');
      assert.match(p.url(), /#skills\/plan-video\/edit$/);
      p.on('dialog', d => d.accept().catch(() => {}));
      await p.reload();
      await see(text);
      assert.match(await p.inputValue(text), /- Mine\.$/, 'also after a reload');
      await p.click('#skills >> text="Save"');
      await see('.skillhead .tag >> text="Changed"');
      await p.click('text="Compare with original"');
      assert.match(await p.textContent('.difflines del'), /Written for speaking/);
      assert.match(
        (await p.$$eval('.difflines ins', l => l.map(e => e.textContent))).join('|'),
        /Written to be spoken.*Mine/,
      );
      await p.shot?.('skills-compare-' + name);
      // And back
      await p.click('.backto');
      await p.click('.chips [data-kind=changed]');
      assert.equal(await cards(), 1);
      await p.click('.skillcards >> text="Restore original"');
      await sure('Restore original');
      await see('.chips [data-kind=changed]', 'detached');
      assert.equal(await cards(), COUNT);
      assert.equal((await s.act('skills.read', { skill: 'plan-video' })).text, was);
      // Changed by an AI, then all at once
      for (const skill of ['plan-video', 'make-video'])
        await s.act('skills.write', { skill, text: 'Something quite different, and long enough.' });
      await p.goto(s.url + '/#skills/make-video');
      await see('.skillside >> text="In jobs"');
      await p.goto(s.url + '/#skills');
      await p.click('.chips [data-kind=changed]');
      await p.click('text="Restore all originals"');
      await sure('Restore all');
      await see('.chips [data-kind=changed]', 'detached');
      // Removed, and restored
      await p.click('[data-skill=make-video] a');
      await p.click('#skills [aria-label^="More for"]');
      await p.click('[role=menu] >> text="Remove"');
      await see('dialog >> text=/Jobs use this skill/');
      await sure('Remove');
      await see('.goneskills [data-skill=make-video]');
      assert.equal(await cards(), COUNT - 1);
      await p.click('.goneskills >> text="Restore"');
      await see('.skillcards [data-skill=make-video]');
      // One of their own
      await p.click('text="New skill"');
      await p.fill('.skillform input', 'My openings');
      await p.fill('.skillform textarea >> nth=0', 'How my videos open. Use when a script begins.');
      await p.fill(text, 'Start with a question.\n\n<img src=x onerror=alert(1)>');
      await p.click('#skills >> text="Add skill"');
      await see('.skillhead h1 >> text="My openings"');
      assert.equal(await p.locator('.skilltext img').count(), 0);
      await p.click('text="Edit"');
      await p.fill(text, 'Start with a small story, always.');
      await p.keyboard.press('Control+s');
      await see('.oldskills');
      await p.click('.oldskills >> text="Compare"');
      assert.match(await p.textContent('.difflines del'), /question/);
      await p.click('.oldskills >> text="Use again"');
      await see('.skilltext >> text=Start with a question.');
      await p.shot?.('skills-own-' + name);
      await p.click('.backto');
      await see('#skills h2 >> text="Yours"');
      await p.click('[data-skill=my-openings] a');
      await p.click('#skills [aria-label^="More for"]');
      await p.click('[role=menu] >> text="Remove"');
      await see('dialog >> text=/deleted for good/');
      await sure('Remove');
      await see('.skillcards');
      await see('[data-skill=my-openings]', 'detached');
      // Changed by an AI while it is open here
      await p.goto(s.url + '/#skills/review-video/edit');
      const typed = 'What I typed myself, long enough.',
        theirs = t => s.act('skills.write', { skill: 'review-video', text: t });
      await p.fill(text, typed);
      await theirs('Written by the other one meanwhile.');
      await p.click('#skills >> text="Save"');
      await see('dialog.question >> text="There is a newer version"');
      await p.shot?.('skills-newer-' + name);
      await sure('Stay');
      assert.equal(await p.inputValue(text), typed);
      await p.click('#skills >> text="Save"');
      await sure('Open the other');
      await see('.skilltext >> text="Written by the other one meanwhile."');
      await p.click('text="Edit"');
      await p.fill(text, typed);
      await theirs('Written once more by the other one.');
      await p.click('#skills >> text="Save"');
      await sure('Replace it with mine');
      await see(`.skilltext >> text="${typed}"`);
      // Empty while the preview is shown: the field that is missing appears
      await p.click('text="Edit"');
      await p.fill(text, '');
      await p.click('#skills .chips >> text="Preview"');
      await p.click('#skills >> text="Save"');
      await see(text);
      await p.click('#skills >> text="Cancel"');
      await sure('Leave without saving');
      await see('.skilltext');
      await p.goto(s.url + '/#skills');
      await see('.skillcards');
      // A copy as the start; leaving it untouched asks nothing
      await p.click('[data-skill=plan-video] a');
      await p.click('#skills [aria-label^="More for"]');
      await p.click('[role=menu] >> text="Copy as new"');
      assert.equal(await p.inputValue('.skillform input'), 'My plan a video');
      await p.click('#nav >> text="Jobs"');
      await see('#jobs h1');
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 0, 'nothing is wider than the page');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
