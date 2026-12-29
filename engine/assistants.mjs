// The AI assistants the studio can start: in the panel next to a video, or on their own for scheduled videos.
// To add another one (Codex is planned), add an entry with the same four functions.
import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';
import * as C from './config.mjs';
import * as K from './components.mjs';
import * as L from './lib.mjs';
import * as Styles from './styles.mjs';
const V = () => `node ${C.ROOT}/video.mjs`;
const readable = () => [L.reposDir(), L.footage()].filter(d => d && fs.existsSync(d)).map(d => path.resolve(d));
const rules = (n, repo, film, open) =>
  `${L.reposDir() && !film ? ` Look into ${repo ? `the repository "${repo}", which the video is about,` : "the user's repositories"} with "${V()} repo ${n} files|search|read|copy"; there is no other access.` : ''} The studio's commands work in your shell. Give each one alone, exactly like this: ${V()} ${film ? 'edit' : 'review'} ${n}. Nothing may stand before or after it: no cd, no && ; or |, no head, no > or 2>&1, or the whole line is refused. ${open ? 'Other programs do not work; for looking at files use your tools for reading and searching instead of ls, cat or grep.' : 'Simple reading commands such as ls, cat and grep work too, also one at a time.'} A refusal is about how that one line was written and does not mean that you have no shell: write the command alone and run it again. Do not ask for more rights, and do not give work back or call it unchecked because of a refusal. Files of the studio that the skills name, for example examples/videos/parts/scenes.js, are in ${C.ROOT}. "check" compiles and runs D code.`;
// The rules of the chosen video style travel with every task. Its example is read with a command, because your own styles are in the private data folder.
const styleOf = n => {
  const s = Styles.load(L.settings(n).style || 'studio'),
    r = Styles.rules(s.name).trim();
  return ` The user chose the video style "${s.label}" for this project; follow its rules, they come before the general advice in the skills.${fs.existsSync(s.dir + '/example') ? ` See a finished example with: ${V()} do styles.read '{"style":"${s.name}"}'.` : ''}${r ? `\n<style-rules>\n${r}\n</style-rules>\n` : ''}`;
};
export function context(n, alone, tool) {
  const repo = L.settings(n).repo,
    film = L.kind(n) === 'footage';
  return `You are running inside the video studio, a local web app, with the video project "${n}" open. Its folder is the current directory. ${film ? 'It is a video made from footage: its timeline is edit.json. Change it only with "' + V() + ' edit", so the user can undo your changes.' : 'The studio shows SCRIPT.md and scenes.js live and reloads them when they change. Over the scenes lie the tracks, the timeline of the video: titles, texts, shapes, pictures, sounds, music and captions, which need no narration. When the user speaks of the tracks or the timeline, change them with "' + V() + ' edit ' + n + '", and leave the script and the scenes as they are.'} Everything the user can do in the studio you can do with "${V()} <command>"; run it without a command to see them all. Commands that cost money tell you the price first: ask the user, then add --yes. Skills are in ${C.ROOT}/.claude/skills, rules in ${C.ROOT}/CLAUDE.md.${styleOf(n)}${alone ? rules(n, repo, film, tool === 'opencode') + (alone === 'chat' ? " The user reads your answers in a chat and cannot see your work, so say in a few plain sentences what you did and what they can look at. If you need a decision, or a command names a price, end your answer with one question; the user's next message answers it." : '') : `${repo && L.reposDir() ? ` The video is about the repository at ${L.reposDir()}/${repo}. Read it, but do not change it unless asked.` : ''}${L.reposDir() && !repo && !film ? ` The user's repositories are in ${L.reposDir()}.` : ''}${L.footage() && film ? ` The user's footage is in ${L.footage()}. Never change it.` : ''}`}`;
}
const clean = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([k]) => k === 'CLAUDE_CONFIG_DIR' || !/^(CLAUDE|OPENCODE|STUDIO$)/.test(k)),
  );
const env = (n, more) => ({ ...clean(), PATH: K.PATH(), PWD: L.dir(n), STUDIO_USER: C.user(), ...more }); // opencode takes PWD for its working folder
const claudeEnv = n => env(n, C.key('anthropic') ? { ANTHROPIC_API_KEY: C.key('anthropic') } : {});
// ---- opencode is configured with one environment value, so nothing is written into the video's folder
// It also trusts the folder of every file named here, so the rules are copied into a folder of their own.
const HOLD = () => `${C.home()}/assistant`;
function openConfig(n, permissions, alone) {
  fs.mkdirSync(HOLD(), { recursive: true });
  const f = `${HOLD()}/${n}.md`;
  fs.writeFileSync(f, context(n, alone, 'opencode') + '\n\n' + fs.readFileSync(C.ROOT + '/CLAUDE.md', 'utf8'));
  const url = process.env.OPENROUTER_URL;
  return {
    OPENCODE_DISABLE_AUTOUPDATE: '1',
    OPENROUTER_API_KEY: C.key('openrouter', 'assistant'),
    OPENCODE_CONFIG_CONTENT: JSON.stringify({
      $schema: 'https://opencode.ai/config.json',
      model: model(),
      providers: {
        openrouter: {
          settings: { apiKey: '{env:OPENROUTER_API_KEY}', ...(url ? { baseURL: url } : {}) },
          models: { [C.get('assistant.model')]: {} },
        },
      },
      skills: [C.ROOT + '/.claude/skills'],
      instructions: [f],
      permissions,
    }),
  };
}
const model = () => {
  const m = C.get('assistant.model');
  if (!m) throw Error('Choose a model for OpenCode in Settings.');
  if (!C.key('openrouter', 'assistant')) throw Error('Add your OpenRouter key in Settings first.');
  return 'openrouter/' + m;
};
// The skills as a folder of their own, so that an assistant on its own does not need the studio's folder, where .env and the keys can be
function skillsFor(n) {
  const d = L.dir(n) + '/build/assistant';
  fs.rmSync(d, { recursive: true, force: true });
  fs.cpSync(C.ROOT + '/.claude/skills', d + '/.claude/skills', { recursive: true });
  return d;
}
const SECRETS = ['**/.env', '**/.env.*', '**/*keys.json', '**/*.pem', '**/.ssh/**', '**/.git/config'];
const rule = (action, resource, effect) => ({ action, resource, effect });
// What an assistant may do when nobody is watching: read, write inside its video, run the studio's commands
// Parts of the studio an assistant may look at. The folder with keys is not among them, nor is the studio folder as a whole.
const studioParts = () => [
  ...['.claude', 'docs', 'engine', 'examples', 'styles', 'template', 'toolchain']
    .map(d => `${C.ROOT}/${d}`)
    .filter(d => fs.existsSync(d)),
  L.videos(),
];
const outside = (n, effect) => [
  rule('external_directory', '*', effect),
  ...[L.dir(n), ...studioParts(), ...(effect === 'deny' ? [] : readable())].flatMap(d => [
    rule('external_directory', d, 'allow'),
    rule('external_directory', d + '/*', 'allow'),
  ]),
  ...[C.DATA, C.DATA + '/*', ...(C.user() ? [] : [L.VIDEOS + '/@*'])].map(d => rule('external_directory', d, effect)),
];
const openRules = (n, web) => [
  rule('*', '*', 'deny'),
  ...['read', 'glob', 'grep', 'skill'].map(a => rule(a, '*', 'allow')),
  ...outside(n, 'deny'),
  rule('edit', '*', 'allow'),
  rule('edit', '/*', 'deny'),
  rule('edit', '../*', 'deny'),
  rule('edit', L.dir(n) + '/*', 'allow'),
  ...['*.env', '*.env.*', '*keys.json*'].map(p => rule('read', p, 'deny')),
  rule('shell', V() + ' *', 'allow'),
  rule('shell', '*>*', 'deny'),
  rule('shell', '*settings key*', 'deny'),
  ...(web ? [rule('webfetch', 'https://*', 'allow'), rule('websearch', '*', 'allow')] : []),
];

// Claude tells its cost at the end. For work that is stopped before, this is a guess on the high side, in dollars for a million tokens in and out.
const guess = ({ model = '', usage: u }) => {
  const [a, b] = /haiku/.test(model)
    ? [1, 5]
    : /sonnet/.test(model)
      ? [3, 15]
      : /opus/.test(model)
        ? [15, 75]
        : [10, 50];
  return (
    ((u.input_tokens || 0) * a +
      (u.cache_creation_input_tokens || 0) * a * 2 +
      (u.cache_read_input_tokens || 0) * a * 0.1 +
      (u.output_tokens || 0) * b) /
    1e6
  );
};
export const ASSISTANTS = {
  claude: {
    label: 'Claude Code',
    bin: 'claude',
    ready: () =>
      K.installed('claude') ? '' : 'Claude Code is not installed yet. Add it in Settings, under AI assistant.',
    panel: n => ({
      args: [
        '--add-dir',
        C.ROOT,
        ...(readable().length ? ['--allowedTools', ...readable().map(d => `Read(/${d}/**)`)] : []),
        '--append-system-prompt',
        context(n),
      ],
      env: claudeEnv(n),
    }), // reading only: Read(//absolute/path/**)
    // No direct access to repositories and footage: commands such as grep -r would also read files with secrets. `repo` and `media` show the rest.
    run: (n, { prompt, session, usd, web, mode }) => ({
      args: [
        '-p',
        prompt,
        '--output-format',
        'stream-json',
        '--verbose',
        '--permission-mode',
        'dontAsk',
        '--setting-sources',
        'project',
        '--strict-mcp-config',
        ...[skillsFor(n), ...studioParts().filter(d => !d.endsWith('/.claude'))].flatMap(d => ['--add-dir', d]),
        ...(session ? ['--resume', session] : []),
        ...(usd !== null ? ['--max-budget-usd', String(Math.max(0.01, usd))] : []),
        '--append-system-prompt',
        context(n, mode) + '\n\n' + fs.readFileSync(C.ROOT + '/CLAUDE.md', 'utf8'),
        '--allowedTools',
        `Bash(${V()} *)`,
        `Edit(/${L.dir(n)}/**)`,
        `Write(/${L.dir(n)}/**)`,
        ...[L.dir(n), ...studioParts()].map(d => `Read(/${d}/**)`),
        'Skill',
        ...(web ? ['WebFetch', 'WebSearch'] : []),
        '--disallowedTools',
        `Read(/${C.DATA}/**)`,
        ...(C.user() ? [] : [`Read(/${L.VIDEOS}/@*/**)`]),
        ...SECRETS.map(p => `Read(//${p})`),
        `Bash(${V()} settings key *)`,
        ...(web ? [] : ['WebFetch', 'WebSearch']),
      ],
      env: claudeEnv(n),
    }),
    read(x, r) {
      if (x.type === 'system' && x.subtype === 'init') {
        r.session = x.session_id;
        r.billed = !!x.apiKeySource && x.apiKeySource !== 'none';
      }
      if (x.type === 'assistant' && r.billed && x.message?.usage) {
        (r.use ??= {})[x.message.id] = guess(x.message);
        r.cost = Object.values(r.use).reduce((a, b) => a + b, 0);
        r.guess = true;
      }
      if (x.type === 'assistant')
        for (const c of x.message?.content || []) {
          if (c.type === 'text') r.say(c.text);
          if (c.type === 'tool_use') r.say(null, c.name, c.input);
        }
      if (x.type === 'user')
        for (const c of Array.isArray(x.message?.content) ? x.message.content : [])
          if (
            c.type === 'tool_result' &&
            c.is_error &&
            /denied|not allowed|permission/i.test(JSON.stringify(c.content).slice(0, 400))
          )
            r.say(null, 'refused', undefined, String(c.content?.[0]?.text || c.content).slice(0, 160));
      if (x.type === 'result') {
        r.session = x.session_id || r.session;
        if (!r.billed) r.cost = 0;
        else if (x.total_cost_usd !== undefined) {
          r.cost = x.total_cost_usd;
          r.guess = false;
        }
        r.text = x.result || r.text;
        if (x.is_error || (x.subtype && x.subtype !== 'success')) r.error = x.result || x.subtype.replaceAll('_', ' ');
      }
    },
  },
  opencode: {
    label: 'OpenCode',
    bin: 'opencode',
    ready() {
      if (!K.installed('opencode')) return 'OpenCode is not installed yet. Add it in Settings, under AI assistant.';
      try {
        model();
        return '';
      } catch (e) {
        return e.message;
      }
    },
    panel: n => ({
      args: ['--standalone'],
      env: env(
        n,
        openConfig(n, [
          rule('*', '*', 'allow'),
          ...outside(n, 'ask'),
          rule('edit', '*', 'ask'),
          rule('edit', L.dir(n) + '/*', 'allow'),
          rule('shell', '*', 'ask'),
          rule('shell', V() + ' *', 'allow'),
          rule('shell', '*>*', 'ask'),
          ...['*.env', '*keys.json*'].map(p => rule('read', p, 'ask')),
        ]),
      ),
    }),
    run: (n, { prompt, session, web, mode }) => ({
      args: [
        'run',
        '--standalone',
        '--format',
        'json',
        '--model',
        model(),
        ...(session ? ['--session', session] : []),
        prompt,
      ],
      env: env(n, openConfig(n, openRules(n, web), mode)),
    }),
    read(x, r) {
      r.session = x.sessionID || r.session;
      r.billed = true;
      if (x.type === 'text') r.say((r.text = x.part.text));
      if (x.type === 'tool_use') r.say(null, x.part.tool, x.part.state?.input, x.part.state?.error);
      if (x.type === 'step_finish') {
        r.cost = (r.cost || 0) + (x.part.cost || 0);
        r.over?.();
      }
      if (x.type === 'error')
        r.error = x.error?.data?.message || x.error?.message || 'The model stopped with an error.';
    },
  },
};
// What a step was about, in a few words: the command, file, search or page
export function stepAbout(tool, input = {}, fault) {
  if (tool === 'refused')
    return String(fault || '')
      .split(/(?<=\.)\s|\n/)[0]
      .slice(0, 160);
  const x = input || {},
    s =
      x.command ||
      x.file_path ||
      x.filePath ||
      x.path ||
      x.query ||
      x.pattern ||
      x.url ||
      x.skill ||
      x.name ||
      x.description ||
      '';
  return C.hide(String(s))
    .replaceAll(C.ROOT + '/', '')
    .slice(0, 200);
}
// All of them: which are set up, and which is chosen in Settings
export const all = () =>
  Object.entries(ASSISTANTS).map(([id, a]) => {
    const why = blocked(id);
    return { id, label: a.label, ready: !why, ...(why ? { why } : {}), current: id === C.get('assistant.tool') };
  });
export const current = () => {
  const id = C.get('assistant.tool');
  return { id, label: ASSISTANTS[id].label };
};
// Why this user cannot work with an assistant, or ''
export const blocked = id =>
  C.user() && id === 'claude' && !C.key('anthropic')
    ? 'Choose OpenCode in Settings, or add an Anthropic key: the Claude plan of this computer belongs to its owner.'
    : ASSISTANTS[id].ready();
// Give an assistant one task without a person. Returns {session, text, cost, error}. cost 0 = covered by a plan.
export function work(
  n,
  tool,
  {
    prompt,
    session,
    usd = null,
    web = false,
    chat = false,
    env: more = {},
    onEvent = () => {},
    onCost = () => false,
    signal,
    minutes = 60,
  },
) {
  const a = ASSISTANTS[tool],
    no = blocked(tool);
  if (no) return Promise.resolve({ error: no, cost: 0, login: true });
  prompt = prompt.replace(/^-/, ' -');
  const { args, env: e } = a.run(n, { prompt, session, usd, web, mode: chat ? 'chat' : true });
  return new Promise(done => {
    const r = {
      session,
      text: '',
      cost: null,
      error: '',
      say: (text, name, input, fault) => onEvent({ text, tool: name, input, fault }),
    };
    let buf = '',
      err = '',
      over = '';
    const c = spawn(K.findBin(a.bin), args, {
        cwd: L.dir(n),
        env: { ...e, ...more },
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: true,
      }),
      stop = why => {
        over ||= why;
        try {
          process.kill(-c.pid);
        } catch {}
      };
    r.over = () => {
      if (onCost(r.cost) || (usd !== null && r.cost > usd)) stop('The spending limit was reached.');
    };
    const timer = setTimeout(() => stop('This took too long.'), minutes * 6e4),
      halt = () => stop('Stopped.');
    signal?.addEventListener('abort', halt);
    if (signal?.aborted) halt();
    c.stdout.on('data', d => {
      buf += d;
      const x = buf.split('\n');
      buf = x.pop();
      for (const l of x)
        try {
          a.read(JSON.parse(l), r);
        } catch {}
    });
    c.stderr.on('data', d => (err = (err + d).slice(-3000)));
    c.on('error', x => (r.error = x.message));
    c.on('close', k => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', halt);
      if (buf)
        try {
          a.read(JSON.parse(buf), r);
        } catch {}
      if (over) r.error = over;
      else if (k && !r.error)
        r.error = err.trim().split('\n').slice(-3).join('\n') || `${a.label} stopped unexpectedly.`;
      done({
        session: r.session,
        text: r.text,
        cost: r.cost ?? 0,
        billed: r.billed,
        ...(r.guess ? { guess: true } : {}),
        error: C.hide(r.error),
        limit: /spending limit|budget/i.test(over || r.error),
      });
    });
  });
}
