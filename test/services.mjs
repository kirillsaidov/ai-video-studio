// Stand-ins for ElevenLabs, OpenRouter and the Vosk download page. Nothing in the tests reaches a real service or needs a key.
import http from 'http';
import { execFileSync } from 'child_process';
const tone = (hz, sec, codec, extra = '') =>
  execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      `sine=${hz}:d=${sec}`,
      '-af',
      `volume=0.5${extra}`,
      '-ar',
      '44100',
      '-f',
      codec,
      '-',
    ],
    { maxBuffer: 1e8 },
  );
export async function services() {
  const log = [],
    files = {};
  let fail429 = 1,
    video = 0;
  const on = {}; // on.xyz changes the behaviour inside a test
  const sound = {
    say: tone(440, 1.6, 'mp3', ',adelay=400,apad=pad_dur=0.6'),
    wav: tone(700, 1.2, 'wav'),
    music: tone(300, 12, 'mp3'),
  };
  const png = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=640x360:d=1',
      '-frames:v',
      '1',
      '-f',
      'image2pipe',
      '-c:v',
      'png',
      '-',
    ],
    { maxBuffer: 1e8 },
  );
  const mp4 = execFileSync(
    'bash',
    [
      '-c',
      'f=$(mktemp --suffix .mp4); ffmpeg -y -loglevel error -f lavfi -i testsrc2=size=1280x720:rate=24:d=4 -c:v libx264 -preset ultrafast -pix_fmt yuv420p $f && cat $f; rm $f',
    ],
    { maxBuffer: 1e8 },
  );
  const speech = (id, name, voices) => ({
    id,
    name,
    output_modalities: [],
    endpoints: [
      { output_modalities: [{ type: 'speech', supported_parameters: { voice: { type: 'enum', values: voices } } }] },
    ],
  });
  const server = http.createServer((q, r) => {
    const b = [];
    q.on('data', d => b.push(d));
    q.on('end', async () => {
      const raw = Buffer.concat(b),
        u = new URL(q.url, 'http://x'),
        p = u.pathname,
        key = q.headers['xi-api-key'] || q.headers.authorization || '';
      let x = {};
      try {
        x = JSON.parse(raw);
      } catch {
        x = { raw: raw.toString('latin1').slice(0, 3000) };
      }
      log.push({ p, key, x, at: Date.now() });
      const j = (c, o, h) => {
          r.writeHead(c, { 'content-type': 'application/json', ...h });
          r.end(JSON.stringify(o));
        },
        f = (d, h) => {
          r.writeHead(200, h);
          r.end(d);
        };
      if (on[p]) {
        const a = on[p](x, u);
        if (a) {
          if (a.wait) await new Promise(r => setTimeout(r, a.wait));
          if (a.code) return j(a.code, a.body || {});
        }
      }
      if (/bad-key/.test(key)) return j(401, { error: { message: 'Invalid key' }, detail: { message: 'Invalid key' } });
      if (p === '/v2/voices')
        return u.searchParams.get('next_page_token')
          ? j(200, { voices: [{ voice_id: 'mine1', name: 'My voice', category: 'cloned' }], has_more: false })
          : j(200, {
              voices: [{ voice_id: 'std', name: 'Rachel', category: 'premade' }],
              has_more: true,
              next_page_token: 'p2',
            });
      if (p.startsWith('/v1/text-to-speech/')) {
        if (fail429-- > 0) return j(429, { detail: { message: 'slow down' } });
        if (x.model_id === 'eleven_flash_v2_5') return j(400, { detail: { message: 'Quota exceeded' } });
        if (x.previous_text) return j(400, { detail: { message: 'previous_text not supported' } });
        return f(sound.say);
      }
      if (p === '/v1/music') return f(sound.music);
      if (p === '/or/key') return j(200, { data: { label: 'test', limit: 10, limit_remaining: 7.5, usage: 2.5 } });
      if (p === '/or/models') {
        const m = u.searchParams.get('output_modalities');
        return j(200, {
          data:
            m === 'speech'
              ? [{ id: 'acme/say', pricing: { prompt: '0.0001', completion: '0' } }]
              : m === 'transcription'
                ? [{ id: 'acme/hear', pricing: { prompt: '0.0001' } }]
                : m === 'image'
                  ? [{ id: 'acme/draw', pricing: { image_output: '0.00001' } }]
                  : [
                      {
                        id: 'acme/think',
                        name: 'Acme Think',
                        architecture: { input_modalities: ['text', 'image'] },
                        pricing: { prompt: '0.000001', completion: '0.000002' },
                      },
                      {
                        id: 'acme/blind',
                        name: 'Acme Blind',
                        architecture: { input_modalities: ['text'] },
                        pricing: { prompt: '0.000001', completion: '0.000002' },
                      },
                    ],
        });
      }
      if (p === '/or/chat/completions') {
        // plays the steps in on.steps: {tool, args} or {text}
        const step = x.tools?.length ? (on.steps || []).shift() || { text: 'Done.' } : { text: 'title' };
        if (step.wait) await new Promise(r => setTimeout(r, step.wait));
        if (typeof step.run === 'function') step.run();
        r.writeHead(200, { 'content-type': 'text/event-stream' });
        const s = o =>
          r.write(
            'data: ' +
              JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', created: 1, model: x.model, ...o }) +
              '\n\n',
          );
        s({
          choices: [
            {
              index: 0,
              delta: step.tool
                ? {
                    role: 'assistant',
                    tool_calls: [
                      {
                        index: 0,
                        id: 't' + log.length,
                        type: 'function',
                        function: { name: step.tool, arguments: JSON.stringify(step.args) },
                      },
                    ],
                  }
                : { role: 'assistant', content: step.text },
            },
          ],
        });
        s({
          choices: [{ index: 0, delta: {}, finish_reason: step.tool ? 'tool_calls' : 'stop' }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: x.tools?.length ? 0.01 : 0 },
        });
        return r.end('data: [DONE]\n\n');
      }
      if (p === '/anthropic/v1/messages') {
        const step = x.tools?.length ? (on.claude || []).shift() || { text: 'Done.' } : { text: 'title' },
          m = {
            id: 'm' + log.length,
            type: 'message',
            role: 'assistant',
            model: x.model,
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: 10, output_tokens: 5 },
          },
          use = !!step.tool,
          block = use
            ? { type: 'tool_use', id: 'toolu_' + log.length, name: step.tool, input: step.args }
            : { type: 'text', text: step.text };
        if (!x.stream) return j(200, { ...m, content: [block], stop_reason: use ? 'tool_use' : 'end_turn' });
        r.writeHead(200, { 'content-type': 'text/event-stream' });
        const e = o => r.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
        e({ type: 'message_start', message: m });
        e({
          type: 'content_block_start',
          index: 0,
          content_block: use ? { ...block, input: {} } : { type: 'text', text: '' },
        });
        e({
          type: 'content_block_delta',
          index: 0,
          delta: use
            ? { type: 'input_json_delta', partial_json: JSON.stringify(step.args) }
            : { type: 'text_delta', text: step.text },
        });
        e({ type: 'content_block_stop', index: 0 });
        e({
          type: 'message_delta',
          delta: { stop_reason: use ? 'tool_use' : 'end_turn', stop_sequence: null },
          usage: { output_tokens: 5 },
        });
        e({ type: 'message_stop' });
        return r.end();
      }
      if (p.startsWith('/anthropic')) return j(200, {});
      if (p === '/or/audio/speech/models') return j(200, { data: [speech('acme/say', 'Acme Say', ['anna', 'bob'])] });
      if (p === '/or/audio/speech')
        return x.response_format === 'mp3'
          ? j(400, { error: { message: 'mp3 unsupported' } })
          : f(sound.wav, { 'x-generation-id': 'gen-1' });
      if (p === '/or/generation') return j(200, { data: { total_cost: 0.004 } });
      const stt = (id, g) => ({
        id,
        name: id,
        output_modalities: [
          {
            type: 'transcription',
            supported_parameters: {
              response_format: { type: 'enum', values: g ? ['json', 'verbose_json'] : ['json'] },
              ...(g ? { timestamp_granularities: { type: 'array', items: { type: 'enum', values: g } } } : {}),
            },
          },
        ],
      });
      if (p === '/or/audio/transcriptions/models')
        return j(200, { data: [stt('acme/hear', ['word', 'segment']), stt('acme/textonly', null)] });
      if (/^\/or\/models\/.+\/endpoints$/.test(p))
        return /^\/or\/models\/acme\/(quiet|hidden)\//.test(p)
          ? j(200, {
              data: { id: p.slice(11, -10), name: 'Acme, not listed', endpoints: [{ pricing: { prompt: '0.0002' } }] },
            })
          : j(404, { error: { message: 'Not Found', code: 404 } });
      if (
        p === '/or/audio/transcriptions' &&
        /acme\/quiet/.test(raw.toString('latin1')) &&
        /verbose_json/.test(raw.toString('latin1'))
      )
        return j(400, { error: { message: 'response_format is not supported' } });
      if (p === '/or/audio/transcriptions' && !/verbose_json/.test(raw.toString('latin1')))
        return j(200, { text: 'hello there friends', usage: { seconds: 3, cost: 0.001 } });
      if (p === '/or/audio/transcriptions')
        return j(200, {
          text: 'hello there friends',
          language: 'en',
          duration: 3,
          words: [
            { word: 'hello', start: 0.5, end: 0.9 },
            { word: 'there', start: 1, end: 1.3 },
            { word: 'friends', start: 1.4, end: 2 },
          ],
          usage: { seconds: 3, cost: 0.001 },
        });
      if (p === '/or/images/models')
        return j(200, {
          data: [
            {
              id: 'acme/draw',
              name: 'Acme Draw',
              supported_parameters: { aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'] } },
            },
          ],
        });
      if (p === '/or/images')
        return j(200, { data: [{ b64_json: png.toString('base64'), media_type: 'image/png' }], usage: { cost: 0.03 } });
      if (p === '/or/videos/models')
        return j(200, {
          data: [
            {
              id: 'acme/film',
              name: 'Acme Film',
              supported_durations: [4, 8],
              supported_resolutions: ['720p', '1080p'],
              supported_aspect_ratios: ['16:9', '9:16'],
              generate_audio: true,
              pricing_skus: { duration_seconds_720p: '0.10', duration_seconds_1080p: '0.20' },
            },
          ],
        });
      const base = `http://${q.headers.host}/or`;
      if (p === '/or/videos') {
        video = 0;
        return j(202, { id: 'job1', status: 'pending', polling_url: base + '/videos/job1' });
      }
      if (p === '/or/videos/job1')
        return ++video < 2
          ? j(200, { id: 'job1', status: 'in_progress' })
          : j(200, {
              id: 'job1',
              status: 'completed',
              unsigned_urls: [base + '/videos/job1/content?index=0'],
              usage: { cost: 0.4 },
            });
      if (p === '/or/videos/job1/content') return f(mp4);
      if (files[p]) return f(files[p]);
      j(404, { error: { message: 'not found ' + p } });
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port;
  return {
    url,
    log,
    on,
    files,
    env: { ELEVENLABS_URL: url, OPENROUTER_URL: url + '/or', VOSK_URL: url + '/vosk' },
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
