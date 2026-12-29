// The microphone of the browser: for recording on the Record page and for speaking in the chat.
import { toast } from '/studio/ui.js';
// id = the one the user chose, '' = the default one; heard(time, samples) gets everything at 48 kHz
export async function listenTo(id, heard, again = 'press Record again') {
  if (!navigator.mediaDevices)
    throw Error('The microphone needs the address http://localhost, or HTTPS on another device.');
  const want = id,
    ask = id =>
      navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: id ? { exact: id } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
  let stream;
  try {
    stream = await ask(id).catch(e => {
      if (!id || e.name === 'NotAllowedError') throw e;
      id = '';
      toast('The microphone you chose is not connected. The default one is used.');
      return ask('');
    });
  } catch (e) {
    throw Error(
      e.name === 'NotAllowedError'
        ? `The browser blocked the microphone. Allow it in the address bar, then ${again}.`
        : `No microphone was found. Connect one, then ${again}.`,
    );
  }
  let ctx;
  const close = () => {
    stream.getTracks().forEach(t => t.stop());
    ctx?.close();
  };
  try {
    ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule('/studio/recorder.js');
    await ctx.resume();
    const node = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 0 }),
      source = ctx.createMediaStreamSource(stream);
    source.connect(node);
    node.port.onmessage = ({ data: [at, x] }) => heard(at, x);
    return { id, want, stream, ctx, node, source, take: null, close }; // the source must stay referenced, or Firefox stops it after a while
  } catch (e) {
    close();
    throw e;
  }
}
// 48 kHz samples as a WAV file with 16 kHz, which is enough for speech
export function speechFile(parts) {
  const all = parts.reduce((a, x) => a + x.length, 0),
    n = Math.floor(all / 3),
    b = new DataView(new ArrayBuffer(44 + n * 2)),
    word = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF');
  b.setUint32(4, 36 + n * 2, true);
  word(8, 'WAVEfmt ');
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, 16000, true);
  b.setUint32(28, 32000, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  word(36, 'data');
  b.setUint32(40, n * 2, true);
  let i = 0,
    s = 0;
  for (const x of parts)
    for (const v of x) {
      s += v;
      if (++i % 3 === 0) {
        b.setInt16(44 + (i / 3 - 1) * 2, Math.max(-1, Math.min(1, s / 3)) * 32767, true);
        s = 0;
      }
    }
  return new Blob([b.buffer], { type: 'audio/wav' });
}
// Seconds in the chat; then it ends by itself
export const LONGEST = 300;
