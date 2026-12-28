import fs from 'fs';
import os from 'os';
import { execFileSync } from 'child_process';
// Pages here run code of a project, sometimes written by an AI alone or by another user: they may load the given folders and nothing else on this computer.
// Without internet they reach nothing at all, not even through new windows or sockets.
export async function confine(p, folders, offline) {
  const own = folders.map(d => fs.realpathSync(d) + '/'),
    c = p.context();
  c.on('page', q => {
    if (q !== p) q.close().catch(() => {});
  });
  if (offline) await c.routeWebSocket(/.*/, w => w.close());
  await c.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.protocol === 'file:') {
      let f = '';
      try {
        f = fs.realpathSync(decodeURIComponent(u.pathname));
      } catch {}
      return own.some(d => f.startsWith(d)) ? r.continue() : r.abort();
    }
    return ['data:', 'blob:'].includes(u.protocol) || !offline ? r.continue() : r.abort();
  });
}
const OFFLINE = [
  '--proxy-server=127.0.0.1:9',
  '--proxy-bypass-list=<-loopback>',
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
];
export async function browser({ offline = false } = {}) {
  const { chromium } = await import('playwright-core'),
    base = process.env.PLAYWRIGHT_BROWSERS_PATH || os.homedir() + '/.cache/ms-playwright';
  const dirs = (fs.existsSync(base) ? fs.readdirSync(base) : [])
    .filter(d => d.startsWith('chromium_headless_shell-'))
    .sort((a, b) => b.split('-')[1] - a.split('-')[1]);
  for (const d of dirs) {
    const exe = execFileSync('find', [`${base}/${d}`, '-type', 'f', '-executable', '-name', '*headless*shell'])
      .toString()
      .trim()
      .split('\n')[0];
    if (exe) return chromium.launch({ executablePath: exe, args: offline ? OFFLINE : [] });
  }
  throw Error('No headless Chromium found. Install one with: npx playwright-core install chromium-headless-shell');
}
