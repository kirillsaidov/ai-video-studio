// Moving videos to folders: the window with tiles, by mouse, keyboard and touch; the shelf while dragging; Undo.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { studio, browser, firefox, hasFirefox, sleep } from './helpers.mjs';
const s = await studio();
after(() => s.close());
const act = (a, x = {}) =>
    s.api('do/' + a, x).then(r => {
      if (r.error) throw Error(r.error);
      return r;
    }),
  state = () => act('projects.list', { state: 'all' }),
  where = async n => (await state()).projects.find(p => p.name === n).folder;
const until = async (f, what) => {
  for (let i = 0; i < 60; i++) {
    if (await f()) return;
    await sleep(100);
  }
  throw Error('Never: ' + what);
};
for (const [what, open, o] of [
  ['Chromium', browser, {}],
  ...(hasFirefox() ? [['Firefox', firefox, {}]] : []),
  ['a phone', browser, { touch: true }],
])
  test('folders in ' + what, async () => {
    const n = what.at(-1).toLowerCase(),
      [a, b, c] = ['a', 'b', 'c'].map(k => n + k),
      F = (await state()).folders;
    for (const f of F) await act('folders.remove', { folder: f });
    for (const x of [a, b, c]) await act('projects.create', { name: x });
    for (const f of ['Learn D', 'Trips']) await act('folders.create', { name: f });
    const { p, errors, close } = await open(s.url, o),
      card = x => `#cards li[data-name=${x}]`,
      tap = q => (o.touch ? p.tap(q) : p.click(q)),
      more = async (x, t) => {
        await tap(`${card(x)} > .iconbtn`);
        await tap(`.pop button:has-text("${t}")`);
      },
      tile = t => `.folderbox .foldertile:has(b:text-is("${t}"))`,
      shot = x => p.shot?.('folders-' + x + '-' + n);
    try {
      await p.waitForSelector(card(a));
      await more(a, 'Move to folder');
      await p.waitForSelector('.folderbox');
      assert.equal(await p.locator('.folderbox .foldertile').count(), 3, 'two folders and a new one');
      assert.ok(await p.isDisabled('.folderbox .primary'));
      await tap(tile('Trips'));
      assert.equal(await p.getAttribute(tile('Trips'), 'aria-selected'), 'true');
      await shot('window');
      const box = await p.locator('.folderbox').boundingBox(),
        size = await p.evaluate(() => [innerWidth, innerHeight]);
      assert.ok(box.x >= 0 && box.x + box.width <= size[0] && box.y >= 0 && box.y + box.height <= size[1]);
      await tap('.folderbox .primary');
      await until(async () => (await where(a)) === 'Trips', 'it is in Trips');
      await p.waitForSelector('#toast >> text=Undo');
      await tap('#toast >> text=Undo');
      await until(async () => (await where(a)) === '', 'it is back');
      await p.waitForSelector(card(a));
      // A new folder, named in its place; Undo takes it away too
      await more(b, 'Move to folder');
      await p.fill('.folderbox .fresh input', 'Brand new');
      assert.equal(await p.textContent('.folderbox .primary'), 'Create and move');
      await p.keyboard.press('Enter');
      await until(async () => (await where(b)) === 'Brand new', 'the new folder');
      await tap('#toast >> text=Undo');
      await until(async () => !(await state()).folders.includes('Brand new'), 'the folder is gone');
      if (o.touch) return;
      // Keyboard: the first is ready, arrows go on, Enter moves
      await p.waitForSelector(card(b));
      await more(b, 'Move to folder');
      await p.waitForFunction(() => document.activeElement.textContent.includes('Learn D'));
      await p.keyboard.press('ArrowRight');
      await p.keyboard.press('ArrowLeft');
      await p.keyboard.press('Enter');
      await until(async () => (await where(b)) === 'Learn D', 'by keyboard');
      await p.waitForSelector(card(b), { state: 'detached' });
      // Several at once, with a double-click
      for (const x of [a, c]) await p.click(`${card(x)} a`, { modifiers: ['Control'] });
      await p.click('#picked >> text=Move to folder');
      await p.dblclick(tile('Learn D'));
      await until(async () => (await where(a)) === 'Learn D' && (await where(c)) === 'Learn D', 'both');
      // Where it is already
      await p.click('#dirs li.folder:has-text("Learn D") a');
      await p.waitForSelector(card(a));
      await more(a, 'Move to folder');
      assert.match(await p.textContent(tile('Learn D')), /3 videos\. Here now/);
      await p.click(tile('Learn D'));
      assert.ok(await p.isDisabled('.folderbox .primary'));
      await p.click(tile('No folder'));
      await p.keyboard.press('Escape');
      assert.equal(await where(a), 'Learn D');
      // Dragging, inside a folder: the shelf has the other folders
      const from = await p.locator(card(a)).boundingBox();
      await p.mouse.move(from.x + 60, from.y + 60);
      await p.mouse.down();
      await p.mouse.move(from.x + 90, from.y + 90, { steps: 4 });
      await p.waitForSelector('.shelf');
      assert.deepEqual(await p.$$eval('.shelfitem', l => l.map(e => e.textContent)), [
        'No folder',
        'Trips',
        'New folder',
      ]);
      await sleep(250);
      const to = await p.locator('.shelfitem >> text=Trips').boundingBox();
      await p.mouse.move(to.x + 5, to.y + 5, { steps: 6 });
      await p.mouse.move(to.x + 7, to.y + 6);
      await p.waitForSelector('.shelfitem.over');
      await shot('shelf');
      await p.mouse.up();
      await until(async () => (await where(a)) === 'Trips', 'dropped');
      await p.waitForSelector('.shelf', { state: 'detached' });
      // A drag that ends nowhere leaves nothing behind
      const f2 = await p.locator(card(c)).boundingBox();
      await p.mouse.move(f2.x + 60, f2.y + 60);
      await p.mouse.down();
      await p.mouse.move(f2.x + 90, f2.y + 90, { steps: 4 });
      await p.waitForSelector('.shelf');
      await p.mouse.up();
      await p.waitForSelector('.shelf', { state: 'detached' });
      assert.equal(await where(c), 'Learn D');
      // Many folders: a search, and Enter takes the one that is found
      for (let i = 0; i < 14; i++) await act('folders.create', { name: `Folder ${i}` });
      await p.reload();
      await p.waitForSelector(card(c));
      await more(c, 'Move to folder');
      await p.waitForSelector('.folderbox .find');
      await shot('many');
      await p.fill('.folderbox .find', 'der 13');
      assert.equal(await p.locator('.folderbox button.foldertile:visible').count(), 1);
      await p.keyboard.press('Enter');
      await until(async () => (await where(c)) === 'Folder 13', 'found by search');
      // One that is not there is made with that name
      await p.waitForSelector(card(c), { state: 'detached' });
      await p.click(`${card(b)} a`, { modifiers: ['Control'] });
      await p.click('#picked >> text=Move to folder');
      await p.fill('.folderbox .find', 'Quite new');
      await p.keyboard.press('Enter');
      await until(async () => (await where(b)) === 'Quite new', 'made from the search');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });
