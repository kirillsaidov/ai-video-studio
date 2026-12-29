// Long work of the studio: video.mjs commands, each in a process of its own. Work on one project never overlaps; heavy work waits in line, and users take turns.
import { spawn } from 'child_process';
import crypto from 'crypto';
import * as C from '../engine/config.mjs';
import * as L from '../engine/lib.mjs';
const jobs = [],
  HEAVY = /^(final|guide|clean|media|transcribe|thumbnail)$/,
  live = j => j.state === 'running' || j.state === 'waiting',
  FILE = C.DATA + '/jobs.json';
// Kept in a file, so that work goes on after the studio or the computer was restarted
const save = () => {
  const ended = jobs.filter(j => !live(j)).slice(-40);
  C.saveJson(
    FILE,
    jobs.filter(j => live(j) || ended.includes(j)).map(({ child, log, out, ...j }) => ({ ...j, out: out.slice(-300) })),
    0o600,
  );
};
// What only calculates can be done again. Everything else may have been paid for already.
const FREE = j =>
  /^(final|guide|clean|media|thumbnail|music)$/.test(j.cmd) || (j.cmd === 'clip' && j.args[0] === 'resume');
export function restore(allowed = u => !u) {
  for (const j of C.readJson(FILE, [])) {
    if (jobs.some(o => o.id === j.id)) continue;
    Object.assign(j, { log: '', out: j.out || '', old: true });
    if (live(j)) {
      const ran = j.state === 'running',
        fail = error => Object.assign(j, { state: 'failed', error, ended: Date.now() });
      // Left behind when only the studio itself was ended
      if (ran && j.pid && C.alive(j.pid, j.born))
        try {
          process.kill(-j.pid, 'SIGKILL');
        } catch {}
      if (ran) j.cut = (j.cut || 0) + 1;
      if (!allowed(j.user) || (j.project && !C.asUser(j.user, () => L.exists(j.project))))
        fail('The project is no longer there.');
      else if (ran && !FREE(j))
        fail(
          'The studio stopped while this was made. It may have cost money already, so it is not repeated by itself.',
        );
      else if (j.cut >= 3) fail('It was cut off three times, so it does not start again by itself.');
      else {
        Object.assign(j, { state: 'waiting', p: 0, text: 'Starting' });
        delete j.old;
      }
      delete j.pid;
      delete j.born;
    }
    jobs.push(j);
  }
  if (jobs.length) next();
}
let served = [];
export const view = j =>
  j && {
    id: j.id,
    project: j.project,
    ...(j.project ? { name: C.asUser(j.user, () => (L.exists(j.project) ? L.title(j.project) : j.project)) } : {}),
    cmd: j.cmd,
    state: j.state,
    p: j.p,
    text: j.state === 'waiting' ? `Waiting for ${ahead(j)} other ${ahead(j) === 1 ? 'task' : 'tasks'}` : j.text,
    error: j.error,
    ...(j.state === 'done' && j.out.trim() ? { result: j.out.trim() } : {}),
    at: j.at,
    ...(j.began ? { began: j.began } : {}),
    ...(j.ended ? { ended: j.ended } : {}),
  };
const ahead = j => Math.max(1, jobs.filter(o => o !== j && live(o) && (o.state === 'running' || o.at < j.at)).length);
const mine = u => jobs.filter(j => j.user === u);
export const list = u => mine(u).map(view).reverse();
// What the page shows: work that is running, then waiting, then the last one
export const current = (u, project) => {
  const l = mine(u).filter(j => !j.old);
  return (
    view(
      l.find(j => j.state === 'running' && j.project === project) ||
        l.find(j => j.state === 'waiting' && j.project === project) ||
        l.find(j => j.state === 'running') ||
        l.find(j => j.state === 'waiting') ||
        l.at(-1),
    ) || null
  );
};
export const busy = (u, project) => mine(u).some(j => live(j) && (project === undefined || j.project === project));
export const any = () => jobs.some(live);
export const all = () => jobs.map(j => ({ ...view(j), user: j.user }));
export function start(user, project, cmd, args = []) {
  if (mine(user).filter(live).length >= 20) throw Error('Too much work is waiting already.');
  const same = mine(user).find(
    j => live(j) && j.project === project && j.cmd === cmd && JSON.stringify(j.args) === JSON.stringify(args),
  );
  if (same) return view(same);
  const j = {
    id: crypto.randomUUID(),
    user,
    project,
    cmd,
    args,
    state: 'waiting',
    p: 0,
    text: 'Starting',
    log: '',
    out: '', // what the command says at the end, for an AI that started it
    at: Date.now(),
  };
  jobs.push(j);
  save();
  while (jobs.length > 200 && !live(jobs[0])) jobs.shift();
  next();
  return view(j);
}
function next() {
  const max = C.get('studio.jobs'),
    on = jobs.filter(j => j.state === 'running');
  let heavy = on.filter(j => HEAVY.test(j.cmd)).length,
    light = on.length - heavy;
  const turn = j => on.filter(o => o.user === j.user).length * 1e6 + served.lastIndexOf(j.user);
  for (const j of jobs.filter(j => j.state === 'waiting').sort((a, b) => turn(a) - turn(b) || a.at - b.at)) {
    if (jobs.some(o => o.state === 'running' && o.user === j.user && o.project === j.project)) continue;
    const h = HEAVY.test(j.cmd);
    if (h ? heavy >= max : light >= 4) continue;
    h ? heavy++ : light++;
    run(j);
  }
  save();
}
function run(j) {
  j.state = 'running';
  j.began = Date.now();
  served = [...served.filter(u => u !== j.user), j.user];
  const c = (j.child = spawn(
    process.execPath,
    [C.ROOT + '/video.mjs', j.cmd, ...(j.project ? [j.project] : []), ...j.args],
    { cwd: C.ROOT, env: { ...process.env, STUDIO: '1', STUDIO_USER: j.user }, detached: true },
  ));
  Object.assign(j, { pid: c.pid, born: C.born(c.pid) });
  let buf = '';
  c.stdout.on('data', d => {
    buf += d;
    const x = buf.split('\n');
    buf = x.pop();
    for (const l of x) {
      const m = /^@([\d.]+) (.*)/.exec(l);
      if (m) {
        j.p = +m[1];
        j.text = m[2];
      } else j.out = (j.out + l + '\n').slice(-4000);
    }
  });
  c.stderr.on('data', d => (j.log = (j.log + d).slice(-4000)));
  c.on('error', e => {
    if (j.state === 'running') Object.assign(j, { state: 'failed', error: e.message, ended: Date.now() });
    setTimeout(next);
  });
  c.on('close', k => {
    if (leaving) return;
    if (!/^@/.test(buf)) j.out += buf;
    if (j.state === 'running') {
      j.state = k ? 'failed' : 'done';
      j.ended = Date.now();
      if (!k) {
        j.p = 1;
        j.text = 'Done';
      }
      if (k) j.error = j.log.trim().split('\n').slice(-3).join('\n') || 'It stopped unexpectedly.';
    }
    for (const k of ['child', 'pid', 'born']) delete j[k];
    setTimeout(next);
  });
}
const kill = j => {
  if (!live(j)) return;
  j.state = 'stopped';
  j.ended = Date.now();
  if (j.child)
    try {
      process.kill(-j.child.pid);
    } catch {}
};
export function stop(user, id) {
  for (const j of id ? mine(user).filter(j => j.id === id) : mine(user)) kill(j);
  next();
}
// The studio is closed: the programs end, and what they did is noted as not finished
let leaving = false;
export function leave() {
  leaving = true;
  // Closing the studio is not the fault of the work
  for (const j of jobs) if (j.state === 'running') j.cut = (j.cut || 0) - 1;
  save();
  for (const j of jobs)
    if (j.child)
      try {
        process.kill(-j.child.pid);
      } catch {}
}
