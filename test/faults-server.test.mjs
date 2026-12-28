// Faults that a review found in the schedule, the assistants, spending, MCP and users.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { studio, sleep, ff, ROOT } from './helpers.mjs';
const V = `node ${ROOT}/video.mjs`,
  P = 'correct horse battery',
  open = [];
after(async () => {
  for (const s of open) await s.close();
});
// Imitation of both assistants: writes down how it was started and runs the commands it is given
const FAKE = `#!/usr/bin/env node
const fs=require('fs'),cp=require('child_process'),a=process.argv.slice(2),F=process.env.FAKE,mode=process.env.STUDIO_CHAT?'chat':'run',o=x=>console.log(JSON.stringify(x)),nap=ms=>new Promise(r=>setTimeout(r,ms));
fs.appendFileSync(F+'/calls.jsonl',JSON.stringify({mode,user:process.env.STUDIO_USER,cwd:process.cwd(),a:a.map(x=>x.slice(0,300)),pid:process.pid})+'\\n');let s={};try{s=JSON.parse(fs.readFileSync(F+'/steps.json'))[mode]||{}}catch{}
(async()=>{if(process.argv[1].endsWith('opencode')){for(const c of s.costs||[.01]){o({type:'step_finish',sessionID:'o1',part:{cost:c}});await nap(300)}o({type:'text',sessionID:'o1',part:{text:'ok'}});return}
o({type:'system',subtype:'init',session_id:'s1',apiKeySource:process.env.ANTHROPIC_API_KEY?'ANTHROPIC_API_KEY':'none'});o({type:'assistant',message:{id:'m1',model:'claude-sonnet',usage:{input_tokens:1000,output_tokens:10000},content:[{type:'text',text:'Working.'}]}});
for(const c of s.sh||[]){const r=cp.spawnSync('bash',['-c',c],{encoding:'utf8'});fs.appendFileSync(F+'/sh.log','$ '+c+'\\n'+r.status+' '+(r.stdout+r.stderr).slice(0,600)+'\\n')}if(s.wait)await nap(s.wait);o({type:'result',subtype:'success',session_id:'s1',result:'Finished.',total_cost_usd:.5})})();`;
async function make(set = {}, env = {}) {
  const s = await studio({ start: false, env: { STUDIO_TICK: '200', STUDIO_POLL: '300', ...env } });
  open.push(s);
  fs.mkdirSync(s.dir + '/bin');
  for (const n of ['claude', 'opencode']) fs.writeFileSync(`${s.dir}/bin/${n}`, FAKE, { mode: 0o755 });
  s.env.FAKE = s.dir;
  s.env.PATH = s.dir + '/bin:' + s.env.PATH;
  s.env.HOME = s.dir;
  delete s.env.CLAUDE_CONFIG_DIR;
  s.set = x => fs.writeFileSync(s.dir + '/data/settings.json', JSON.stringify(x));
  s.set(set);
  s.steps = x => fs.writeFileSync(s.dir + '/steps.json', JSON.stringify(x));
  const read = (f, d) => {
    try {
      return fs.readFileSync(`${s.dir}/${f}`, 'utf8');
    } catch {
      return d;
    }
  };
  s.calls = () =>
    read('calls.jsonl', '')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(x => JSON.parse(x));
  s.sh = () => read('sh.log', '');
  s.do = (a, x = {}) => s.api('do/' + a, x);
  s.until = async (f, ms = 20000) => {
    for (let i = 0; i < ms / 200; i++) {
      const x = await f();
      if (x) return x;
      await sleep(200);
    }
    return null;
  };
  s.runs = async () => (await s.api('schedule')).runs;
  s.wait = (id, ...st) =>
    s.until(async () => {
      const r = (await s.runs()).find(r => r.item === id);
      return r && st.includes(r.state) && r;
    });
  s.add = o => s.do('schedule.add', { order: { brief: 'x', assistant: 'claude', ...o } });
  s.mcp = token => {
    let id = 0;
    return async (name, a = {}) => {
      const r = await fetch(s.url + '/mcp', {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + token,
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: a } }),
        }),
        x = await r.text(),
        d = x
          .split('\n')
          .filter(l => l.startsWith('data:'))
          .at(-1),
        j = JSON.parse(d ? d.slice(5) : x);
      return {
        bad: !!j.error || !!j.result?.isError,
        text: j.result ? j.result.content.map(c => c.text).join('\n') : JSON.stringify(j.error),
      };
    };
  };
  await s.launch();
  return s;
}
const alive = p => {
  try {
    process.kill(p, 0);
    return !/^State:\s+Z/m.test(fs.readFileSync(`/proc/${p}/status`, 'utf8'));
  } catch {
    return false;
  }
};
const s = await make({ 'schedule.on': true });
test('a scheduled video can use "do" for its own project, and nothing else', async () => {
  s.steps({
    run: {
      sh: [
        V + ` do styles.read '{"style":"studio"}'`,
        V + ` do project.set '{"project":"esc","options":{"fps":25}}'`,
        V + ` do settings.set '{"name":"schedule.web","value":true}'`,
        V + ` do projects.get '{"project":"other"}'`,
        V + ` do assistant.ask '{"project":"esc","text":"go"}' --yes`,
        V + ' settings set limits.amount 999',
        'echo all-done',
      ],
      wait: 300,
    },
  });
  await s.api('projects', { name: 'other' });
  const i = await s.add({ title: 'esc' });
  await s.until(() => /all-done\n0/.test(s.sh()));
  const code = s
    .sh()
    .split('$ ')
    .slice(1)
    .map(x => +x.split('\n')[1].split(' ')[0]);
  assert.deepEqual(code.slice(0, 2), [0, 0], s.sh());
  assert.ok(
    code.slice(2, 6).every(c => c !== 0),
    s.sh(),
  );
  assert.ok(!s.calls().some(c => c.mode === 'chat'));
  assert.equal(JSON.parse(fs.readFileSync(s.dir + '/data/settings.json'))['limits.amount'], undefined);
  await s.do('schedule.stop', { id: (await s.wait(i.id, 'waiting', 'running', 'failed')).id });
});
test('a finished order is only made again when asked, and times that passed are refused', async () => {
  s.steps({ run: {} });
  const i = await s.add({ title: 'once more' });
  await s.wait(i.id, 'waiting');
  const e = await s.do('schedule.edit', { id: i.id, order: { title: 'renamed' } });
  assert.ok(e.error);
  await sleep(700);
  assert.equal((await s.runs()).filter(r => r.item === i.id).length, 1);
  assert.match((await s.add({ title: 'past', when: { type: 'once', at: '2020-01-05T09:00' } })).error, /passed/);
});
test('Stop also ends a video that was started before the studio crashed', async () => {
  s.steps({ run: { wait: 25000 } });
  const i = await s.add({ title: 'orphan' });
  await s.until(() => s.calls().at(-1)?.cwd.endsWith('orphan'));
  const q = s.calls().at(-1).pid,
    port = new URL(s.url).port,
    pid = fs.readdirSync('/proc').find(
      p =>
        /^\d+$/.test(p) &&
        (() => {
          try {
            return (
              /studio\/server\.mjs/.test(fs.readFileSync(`/proc/${p}/cmdline`, 'utf8')) &&
              fs.readFileSync(`/proc/${p}/environ`, 'utf8').includes('PORT=' + port + '\0')
            );
          } catch {}
        })(),
    );
  process.kill(+pid, 'SIGKILL');
  await sleep(500);
  await s.launch();
  assert.ok(alive(q));
  const r = (await s.runs()).find(r => r.item === i.id);
  await s.do('schedule.stop', { id: r.id });
  assert.ok(await s.until(() => !alive(q), 8000), 'the assistant ended');
});
test('a run whose project is gone says so, and Continue starts it again', async () => {
  s.steps({ run: {} });
  const i = await s.add({ title: 'trashed' });
  let r = await s.wait(i.id, 'waiting');
  await s.do('projects.trash', { project: r.project });
  await s.do('schedule.answer', { id: r.id, text: 'go on' });
  r = await s.wait(i.id, 'failed');
  assert.match(r?.error || '', /no longer there/);
  await s.do('schedule.continue', { id: r.id });
  r = await s.wait(i.id, 'waiting');
  assert.ok(fs.existsSync(s.video(r.project)));
  await s.do('schedule.stop', { id: r.id });
});
test('two uploads with the same name are both used, and finished orders leave nothing behind', async () => {
  const up = async c => {
    const f = `${s.dir}/${c}.mp4`;
    ff('-f', 'lavfi', '-i', `color=${c}:s=320x180:r=24:d=1`, f);
    return (
      await (
        await fetch(s.url + '/api/schedule/files?name=clip.mp4', {
          method: 'POST',
          headers: { origin: s.url },
          body: fs.readFileSync(f),
        })
      ).json()
    ).file;
  };
  const i = await s.add({
      title: 'two clips',
      kind: 'footage',
      footage: [await up('red'), await up('blue')],
      voice: 'none',
    }),
    r = await s.wait(i.id, 'waiting', 'failed');
  assert.equal(fs.readdirSync(s.video(r.project) + '/footage').length, 2);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(s.video(r.project) + '/media.json'))).length, 2);
  await s.do('schedule.stop', { id: r.id });
  await s.add({ title: 'later', when: { type: 'daily', time: '03:00' } });
  const l = JSON.parse(fs.readFileSync(s.dir + '/data/schedule.json'));
  assert.deepEqual(
    l.map(x => x.title),
    ['later'],
  );
});
test('MCP: a value that does not exist is an error, links end with their connection, export gives a link', async () => {
  const { token } = await s.do('connections.create', { name: 't' }),
    m = s.mcp(token);
  let r = await m('create_project', { name: 'b1', style: 'stickman' });
  assert.ok(r.bad);
  assert.match(r.text, /style/);
  assert.ok(!fs.existsSync(s.video('b1')));
  r = await m('list_projects', { nonsense: 1 });
  assert.ok(r.bad);
  assert.ok(!(await m('create_project', { name: 'b1', options: { style: 'stickman' } })).bad);
  const zip = JSON.parse((await m('run_action', { action: 'projects.export', input: { project: 'b1' } })).text).link,
    q = await fetch(zip);
  assert.equal(q.status, 200);
  assert.equal(
    Buffer.from(await q.arrayBuffer())
      .subarray(0, 2)
      .toString(),
    'PK',
  );
  const { link } = JSON.parse((await m('download_file', { project: 'b1', file: 'SCRIPT.md' })).text);
  await s.do('connections.remove', { id: (await s.do('connections.list')).connections[0].id });
  assert.equal((await fetch(link)).status, 404);
});
test('canceling names its work; settings and prices are checked before', async () => {
  assert.ok((await s.do('jobs.stop', { id: 'nope' })).error);
  assert.ok((await s.do('jobs.stop')).error);
  assert.ok(!(await s.do('jobs.stop', { id: 'all' })).error);
  assert.match((await s.do('settings.set', { name: 'd.active', value: 'ldc@9.9.9' })).error || '', /not installed/);
  assert.match(
    (await s.add({ title: 'el', voice: 'elevenlabs', when: { type: 'daily', time: '03:00' } })).error || '',
    /limits\.elevenlabs/,
  );
});
test('a message that starts with a dash reaches the assistant', async () => {
  s.steps({});
  await s.do('assistant.ask', { project: 'other', text: '- make the title shorter', with: 'claude' });
  const c = await s.until(() => s.calls().find(c => c.mode === 'chat'));
  assert.ok(!c.a[1].startsWith('-'));
  assert.match(c.a[1], /make the title shorter/);
});
test('spending: a used-up share, a busy chat and stopped work', async () => {
  const m = await make({
    'schedule.on': true,
    'limits.amount': 1,
    'assistant.model': 'acme/think',
    'assistant.tool': 'opencode',
  });
  m.steps({ chat: { costs: Array(20).fill(0.001) }, run: {} });
  await m.api('projects', { name: 'c' });
  await m.do('assistant.ask', { project: 'c', text: 'hi' });
  await sleep(600);
  const i = await m.do('schedule.add', { order: { title: 'busy', brief: 'x' } });
  await sleep(1500);
  let r = (await m.runs()).find(r => r.item === i.id);
  assert.notEqual(r?.question?.need, 'limit');
  r = await m.wait(i.id, 'waiting', 'failed');
  assert.notEqual(r?.question?.need, 'limit', JSON.stringify(r?.question));
  await m.do('schedule.stop', { id: r.id });
  await m.do('assistant.stop', { project: 'c' });
  await sleep(300);
  m.set({ 'limits.amount': 100, 'assistant.model': 'acme/think', 'assistant.tool': 'opencode' });
  m.steps({ chat: { costs: [30, 10, 1, 1] } });
  await m.do('assistant.ask', { project: 'c', text: 'hi' });
  let x = await m.until(async () => {
    const x = await m.do('assistant.status', { project: 'c' });
    return x.finished && x;
  });
  assert.doesNotMatch(x.error || '', /limit was reached/);
  assert.match(x.error || '', /share/);
  await m.do('keys.set', { name: 'anthropic', key: 'sk-ant-test-0000' });
  m.steps({ chat: { wait: 20000 } });
  const month = async () => (await m.do('spending.status')).month,
    before = await month();
  await m.do('assistant.ask', { project: 'c', text: 'hi', with: 'claude' });
  await m.until(() => m.calls().at(-1).a[0] === '-p');
  await sleep(500);
  await m.do('assistant.stop', { project: 'c' });
  await sleep(500);
  assert.ok((await month()) - before > 0.05, 'stopped work has cost something');
});
test('users: whose plan is used, limits and passwords', async () => {
  const m = await make({}, { ADMIN_PANEL: 'on' }),
    call = async (u, cookie, body) => {
      const r = await fetch(m.url + u, {
          method: body ? 'POST' : 'GET',
          headers: { origin: m.url, 'content-type': 'application/json', cookie: cookie || '' },
          body: body && JSON.stringify(body),
        }),
        t = await r.text();
      let x = {};
      try {
        x = JSON.parse(t);
      } catch {}
      return { status: r.status, x, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
    },
    act = async (c, a, x = {}) => (await call('/api/do/' + a, c, x)).x;
  const code = /The code is: (\S+)/.exec(m.log())[1],
    admin = (await call('/api/setup', '', { code, login: 'boss', password: P })).cookie;
  await act(admin, 'users.create', {
    login: 'eve',
    password: P,
    rights: { schedule: true },
    limit: { amount: 3, period: 'month' },
  });
  const eve = (await call('/api/signin', '', { login: 'eve', password: P })).cookie;
  await act(eve, 'settings.set', { name: 'schedule.on', value: true });
  assert.match(
    (await act(eve, 'schedule.add', { order: { title: 'mine', brief: 'x' } })).error || '',
    /plan of this computer/,
  );
  await sleep(500);
  assert.equal(m.calls().length, 0);
  await act(admin, 'users.change', { id: 'eve', limit: null });
  const u = (await act(admin, 'users.list')).users.find(u => u.login === 'eve');
  assert.ok(!u.limit?.amount && u.limit?.amount !== 0, JSON.stringify(u.limit));
  const am = m.mcp((await act(admin, 'connections.create', { name: 't' })).token);
  assert.ok(
    (
      await am('run_action', {
        action: 'users.change',
        input: { id: '', password: 'another long password', confirm: true },
      })
    ).bad,
  );
  assert.equal((await call('/api/signin', '', { login: 'boss', password: P })).status, 200);
});
