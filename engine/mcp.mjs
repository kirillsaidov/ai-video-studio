// The studio for other AIs, over the Model Context Protocol at /mcp. The tools are the actions of actions.mjs under short names;
// run_action reaches every remaining one, so nothing is missing. The request comes with a personal token, checked by the server.
import fs from 'fs';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { z } from 'zod';
import * as A from './actions.mjs';
import * as L from './lib.mjs';
import * as C from './config.mjs';
import * as Files from './files.mjs';
import * as U from './users.mjs';
import { run } from './media.mjs';
const ABOUT = `This is a video studio. It makes narrated videos with drawn scenes, videos from footage, and videos from generated pictures.
The usual way: create_project (choose the style, size and so on), add material with upload_file if there is any, then give the work to the studio's own assistant with ask_assistant and follow it with task_status. It writes the script, builds the scenes and checks them. When its state is "asked", show its question to the user and send the answer with ask_assistant. Several tasks can be given one after another: ask_assistant with "queue": true.
For a series, copy_file takes pictures, clips and music from another project.
The user normally records the narration themselves in the studio's page. Generate a voice only when they want that.
Before large changes, keep the project with save_version; restore_version brings it back.
To plan videos, turn the user's words into a rule, show what preview_schedule answers, then use schedule_video.
For several videos that build on each other use create_series. The AI plans them first: show the plan from list_series to the user, change it with change_series_plan if they want, and begin with start_series.
3D videos (style 3d) need Blender, which a person sets up on the page MCP > Blender; blender.status says whether it is ready.
You can also work directly: edit_timeline (tracks, titles, texts, shapes, pictures, sounds and more), read_text, write_text, timeline_pictures, make_video, and run_action for everything else.
When a tool answers with confirm: true, it would cost money or delete something. Ask the user, then call it again with "confirm": true.
Long work is queued and returns a job; wait for it with jobs.`;
const TOOLS = {
  list_projects: 'projects.list',
  create_project: 'projects.create',
  get_project: 'projects.get',
  project_options: 'options.list',
  set_project_options: 'project.set',
  move_project: 'projects.move',
  ask_assistant: 'assistant.ask',
  task_status: 'assistant.status',
  stop_assistant: 'assistant.stop',
  continue_assistant: 'assistant.continue',
  list_work: 'work.list',
  list_files: 'files.list',
  copy_file: 'files.copy',
  hear_message: 'assistant.hear',
  message_queue: 'queue.list',
  read_text: 'text.read',
  write_text: 'text.write',
  edit_timeline: 'timeline.edit',
  read_timeline: 'timeline.get',
  timeline_pictures: 'timeline.pictures',
  generate_image: 'image.generate',
  generate_clip: 'clip.generate',
  make_video: 'video.make',
  save_version: 'versions.save',
  list_versions: 'versions.list',
  restore_version: 'versions.restore',
  edit_voice: 'voice.edit',
  review_video: 'video.review',
  publish_text: 'publish.set',
  list_skills: 'skills.list',
  read_skill: 'skills.read',
  add_skill: 'skills.add',
  change_skill: 'skills.write',
  restore_skill: 'skills.restore',
  schedule_video: 'schedule.add',
  preview_schedule: 'schedule.preview',
  change_scheduled_video: 'schedule.edit',
  list_schedule: 'schedule.list',
  answer_scheduled_video: 'schedule.answer',
  choose_job_assistant: 'schedule.choose',
  create_series: 'series.add',
  list_series: 'series.list',
  change_series_plan: 'series.plan',
  start_series: 'series.start',
  stop_series: 'series.stop',
  continue_series: 'series.continue',
  extend_series: 'series.extend',
  get_settings: 'settings.get',
  change_setting: 'settings.set',
  spending: 'spending.status',
};
const type = f => {
  let t =
    f.type === 'number'
      ? z.number()
      : f.type === 'yes'
        ? z.boolean()
        : f.type === 'list'
          ? z.array(z.any())
          : f.type === 'object'
            ? z.record(z.string(), z.any())
            : f.type === 'any'
              ? z.any()
              : f.type === 'choice'
                ? z.enum(f.options)
                : z.string();
  if (f.about) t = t.describe(named(f.about).slice(0, 9000));
  return f.required ? t : t.optional();
};
const shape = a => ({
  ...Object.fromEntries(A.fields(a).map(f => [f.name, type(f)])),
  ...(a.danger || a.price
    ? { confirm: z.boolean().optional().describe('true after the user agreed to the price or the loss') }
    : {}),
});
// Our actions name each other; another AI knows them as tools
const NAMES = Object.fromEntries(Object.entries(TOOLS).map(([t, a]) => [a, t])),
  named = s => s.replace(/\b[a-z]+\.[a-z]+\b/g, a => NAMES[a] || (A.ACTIONS[a] ? `run_action "${a}"` : a));
const text = x => ({ content: [{ type: 'text', text: typeof x === 'string' ? x : JSON.stringify(x, null, 1) }] });
const small = async f =>
  (
    await run(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-i',
        f,
        '-vf',
        "scale='min(1280,iw)':-2",
        '-frames:v',
        '1',
        '-q:v',
        '4',
        '-f',
        'image2pipe',
        '-c:v',
        'mjpeg',
        '-',
      ],
      { out: true },
    )
  ).toString('base64');
// Pictures are sent as pictures, everything else as text without what does not help an AI
async function answer(r) {
  if (Array.isArray(r?.pictures)) {
    const l = r.pictures.slice(0, 8);
    return {
      content: [
        ...(await Promise.all(l.map(async f => ({ type: 'image', mimeType: 'image/jpeg', data: await small(f) })))),
        { type: 'text', text: l.map(f => f.split('/').pop()).join(', ') },
      ],
    };
  }
  if (r?.confirm === true) return text({ confirm: true, ask_the_user: `${r.danger || r.text} Do you want this?` });
  if (typeof r?.next === 'string') r = { ...r, next: named(r.next) };
  return text(typeof r?.text === 'string' && Object.keys(r).length === 1 ? r.text : r);
}
const guard =
  f =>
  async (...a) => {
    try {
      return await f(...a);
    } catch (e) {
      return { isError: true, ...text(named(C.hide(e.message))) };
    }
  };
function build(ctx) {
  const s = new McpServer({ name: 'video-studio', version: '2.0.0' }, { instructions: ABOUT }),
    tool = (name, about, input, f, hints = {}, open) =>
      s.registerTool(
        name,
        { description: about, inputSchema: open ? z.looseObject(input) : z.strictObject(input), annotations: hints },
        guard(f),
      );
  for (const [name, action] of Object.entries(TOOLS)) {
    const a = A.ACTIONS[action];
    tool(
      name,
      named(a.about).slice(0, 9000),
      shape(a),
      async x => answer(await A.run(action, x, ctx)),
      { readOnlyHint: !!a.read, destructiveHint: !!a.danger },
      true,
    );
  } // the action itself says which value it does not know, and which there are
  tool(
    'jobs',
    'Long work: what waits, runs or is finished. With id, waits up to 50 seconds for that job. "result" is what a finished one reported, such as the file it made.',
    {
      id: z.string().optional().describe('Only this job'),
      stop: z.boolean().optional().describe('Cancel the job with this id; id "all" cancels everything'),
    },
    async x => {
      if (x.stop) {
        if (!x.id) throw Error('Say which job to cancel: its "id", or "all".');
        ctx.stopJob(x.id);
        return text({ jobs: ctx.jobs().slice(0, 20) });
      }
      for (const end = Date.now() + 50000; x.id;) {
        const j = ctx.jobs().find(j => j.id === x.id);
        if (!j) throw Error('There is no such job.');
        if (!['running', 'waiting'].includes(j.state) || Date.now() > end) return text(j);
        await new Promise(r => setTimeout(r, 500));
      }
      return text({ jobs: ctx.jobs().slice(0, 20) });
    },
    { readOnlyHint: false },
  );
  tool(
    'upload_file',
    'Add a file to a project: a video, photo, sound, 3D model or document. Small text can be given directly; for everything else you get a link that takes the file once, within an hour. Without a project the file is for a planned video: sending it returns a name for "footage" in the order.',
    {
      project: z.string().optional().describe('Id or name of the project the file goes to'),
      name: z.string().describe('File name with ending, for example beach.mp4'),
      text: z.string().optional().describe('Content of a small text file'),
    },
    async x => {
      if (!x.project) {
        U.need('schedule');
        if (x.text !== undefined) throw Error('Text goes into the brief of the order.');
        const u = ctx.link({ kind: 'order', name: x.name });
        return text({
          link: u,
          how: `Send the file with: curl -T '<path of the file>' '${u}'`,
          then: 'Put the "file" from the answer into "footage" of the order, with "kind":"footage".',
        });
      }
      const n = L.find(x.project);
      if (!n) throw Error(`There is no project called "${x.project}".`);
      if (x.text !== undefined) {
        const { file, kind } = Files.place(n, x.name);
        if (kind !== 'document') throw Error('Only documents can be given as text. Leave text out to get a link.');
        fs.writeFileSync(`${L.dir(n)}/${file}`, x.text);
        return text({ file });
      }
      const u = ctx.link({ kind: 'upload', project: n, name: x.name });
      return text({
        link: u,
        how: `Send the file with: curl -T '<path of the file>' '${u}'`,
        then: 'See it with list_files. Videos, photos and sounds are prepared for the timeline.',
      });
    },
  );
  tool(
    'download_file',
    'A link to download a file of a project, for example output/final.mp4, or the whole project as one zip. It works for an hour.',
    {
      project: z.string().describe('Id or name of the project'),
      file: z.string().optional().describe('Left out: the whole project'),
    },
    async x => {
      const n = L.find(x.project);
      if (!n) throw Error(`There is no project called "${x.project}".`);
      if (x.file) Files.where(n, x.file);
      const u = ctx.link({
        kind: 'download',
        project: n,
        ...(x.file ? { file: x.file } : { zip: true, name: L.fileName(n) + '-project.zip' }),
      });
      return text({ link: u, how: `curl -o '<where to save it>' '${u}'` });
    },
    { readOnlyHint: true },
  );
  tool(
    'import_project',
    'Bring in a project that was exported from a studio.',
    { name: z.string().optional().describe('A new name for it') },
    async x => {
      const u = ctx.link({ kind: 'import', name: x.name });
      return text({ link: u, how: `Send the zip with: curl -T '<path of the zip>' '${u}'` });
    },
  );
  tool(
    'list_actions',
    'Every action of the studio with its values: organizing projects, folders, trash, media, voice, music, styles, publishing, downloads, users and more. Use them with run_action.',
    { search: z.string().optional().describe('Words from the name or description') },
    async x => {
      const q = (x.search || '').toLowerCase();
      return text(
        A.list()
          .filter(a => !q || `${a.name} ${a.about}`.toLowerCase().includes(q))
          .map(
            a =>
              `${a.name} {${a.in.map(f => `${f.name}${f.required ? '' : '?'}: ${f.options ? f.options.join('|') : f.type}`).join(', ')}}\n  ${a.about.split('\n')[0].slice(0, 300)}${a.paid ? ' Costs money.' : ''}${a.danger ? ' Deletes something.' : ''}${a.admin ? ' Admins only.' : ''}${a.in
                .filter(f => f.about)
                .map(f => `\n    ${f.name}: ${f.about.split('\n')[0].slice(0, 300)}`)
                .join('')}`,
          )
          .join('\n'),
      );
    },
    { readOnlyHint: true },
  );
  tool(
    'run_action',
    'Run any action from list_actions.',
    {
      action: z.string().describe('A name from list_actions'),
      input: z.record(z.string(), z.any()).optional().describe('Its values'),
      confirm: z.boolean().optional().describe('true after the user agreed to the price or the loss'),
    },
    async x => answer(await A.run(x.action, { ...x.input, ...(x.confirm ? { confirm: true } : {}) }, ctx)),
  );
  return s;
}
export const names = () => [
  ...Object.keys(TOOLS),
  'jobs',
  'upload_file',
  'download_file',
  'import_project',
  'list_actions',
  'run_action',
];
export const handle = (req, res, ctx) => toNodeHandler(createMcpHandler(() => build(ctx)))(req, res);
