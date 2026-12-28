// One recording: its sound goes to the studio about every second while the person speaks, so a closed page or a crash cannot lose it.
export function startTake({ project, about, t0, api, onfail }) {
  // t0 = the time of the audio clock where the kept sound begins
  let q = [],
    sent = 0,
    id = null,
    busy = Promise.resolve(),
    n = 0,
    failed = '',
    top = 0;
  const wave = []; // wave: 40 loudness values for every second
  const bytes = () => {
    const k = q.reduce((a, x) => a + x.length, 0),
      b = new Int16Array(k);
    let i = 0;
    for (const x of q) for (const v of x) b[i++] = Math.max(-1, Math.min(1, v)) * 32767;
    q = [];
    return b;
  };
  const post = (u, body, json) =>
    api(`projects/${encodeURIComponent(project)}/takes${u}`, {
      method: 'POST',
      ...(json ? { headers: { 'content-type': 'application/json' } } : {}),
      body,
    });
  const again = async f => {
    for (let k = 0; ; k++)
      try {
        return await f();
      } catch (e) {
        if (k >= 4) throw e;
        await new Promise(r => setTimeout(r, 300 * 2 ** k));
      }
  };
  let pending = null;
  const flush = () =>
    (busy = busy
      .then(async () => {
        if (!q.length && !pending) return;
        const b = pending || bytes();
        pending = b;
        id ??= (await again(() => post('', JSON.stringify(about), true))).id;
        await again(() => post(`/${id}?at=${sent}`, b));
        sent += b.byteLength;
        pending = null;
        failed = '';
      })
      .catch(e => {
        failed = e.message;
        onfail?.(e.message);
      }));
  const timer = setInterval(() => n > 48000 && flush(), 1000);
  let m = 0,
    c = 0;
  return {
    wave,
    get peak() {
      return top;
    },
    get seconds() {
      return n / 48000;
    },
    push(at, x) {
      if (at + x.length / 48000 <= t0) return;
      const skip = Math.max(0, Math.round((t0 - at) * 48000));
      if (skip) x = x.subarray(skip);
      q.push(x);
      n += x.length;
      for (const v of x) {
        const a = Math.abs(v);
        if (a > m) m = a;
        if (++c === 1200) {
          wave.push(Math.min(255, Math.round(Math.sqrt(m) * 255)));
          top = Math.max(top, m);
          m = c = 0;
        }
      }
    },
    async finish(stop) {
      clearInterval(timer);
      await flush();
      if (failed) await flush();
      if (failed)
        throw Error(`The recording could not be saved: ${failed} It is still in this page; press "Try again".`);
      if (!id) return { done: 0, empty: true };
      return again(() => post(`/${id}/finish`, JSON.stringify({ stop }), true));
    },
    cancel() {
      clearInterval(timer);
    },
  };
}
