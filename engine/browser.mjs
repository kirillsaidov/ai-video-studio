import fs from 'fs';import os from 'os';import {execFileSync} from 'child_process';
export async function browser(){const {chromium}=await import('playwright-core'),base=process.env.PLAYWRIGHT_BROWSERS_PATH||os.homedir()+'/.cache/ms-playwright';
  const dirs=(fs.existsSync(base)?fs.readdirSync(base):[]).filter(d=>d.startsWith('chromium_headless_shell-')).sort((a,b)=>b.split('-')[1]-a.split('-')[1]);
  for(const d of dirs){const exe=execFileSync('find',[`${base}/${d}`,'-type','f','-executable','-name','*headless*shell']).toString().trim().split('\n')[0];if(exe)return chromium.launch({executablePath:exe})}
  throw Error('No headless Chromium found. Install one with: npx playwright-core install chromium-headless-shell')}
