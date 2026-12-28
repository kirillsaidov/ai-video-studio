class Tap extends AudioWorkletProcessor {
  process(i) {
    const c = i[0];
    if (c && c[0]) {
      const x = new Float32Array(c[0].length);
      for (const ch of c) for (let k = 0; k < x.length; k++) x[k] += ch[k] / c.length;
      this.port.postMessage([currentTime, x], [x.buffer]);
    }
    return true;
  }
}
registerProcessor('tap', Tap);
