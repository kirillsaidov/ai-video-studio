// Zip files, written as a stream without compression (video and audio do not shrink) and read with yauzl. Large files use the Zip64 format.
import fs from 'fs';
import zlib from 'zlib';
import yauzl from 'yauzl';
function crcOf(f) {
  let c = 0;
  const h = fs.openSync(f),
    b = Buffer.alloc(1 << 20);
  let k;
  while ((k = fs.readSync(h, b, 0, b.length, null))) c = zlib.crc32(b.subarray(0, k), c);
  fs.closeSync(h);
  return c;
}
const BIG = 0xffffffff;
// files: [{name, file | data}]; out: any stream
export async function write(out, files) {
  const now = new Date(),
    time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1),
    date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let at = 0,
    failed;
  out.on('error', e => (failed = e));
  const put = b => {
    if (failed) throw failed;
    at += b.length;
    return (
      out.write(b) ||
      new Promise((ok, no) => {
        const done = () => {
            out.off('close', gone);
            out.off('drain', done);
            ok();
          },
          gone = () => {
            out.off('drain', done);
            no(Error('Canceled.'));
          };
        out.once('close', gone);
        out.once('drain', done);
      })
    );
  };
  const head = (x, central) => {
    const big = x.size >= BIG || (central && x.at >= BIG),
      extra = big ? Buffer.alloc(central ? 28 : 20) : Buffer.alloc(0);
    if (big) {
      extra.writeUInt16LE(1, 0);
      extra.writeUInt16LE(extra.length - 4, 2);
      extra.writeBigUInt64LE(BigInt(x.size), 4);
      extra.writeBigUInt64LE(BigInt(x.size), 12);
      if (central) extra.writeBigUInt64LE(BigInt(x.at), 20);
    }
    const b = Buffer.alloc(central ? 46 : 30);
    let o = 0;
    b.writeUInt32LE(central ? 0x02014b50 : 0x04034b50, o);
    o += 4;
    if (central) {
      b.writeUInt16LE(45, o);
      o += 2;
    }
    for (const v of [big ? 45 : 20, 0x800, 0, time, date]) {
      b.writeUInt16LE(v, o);
      o += 2;
    }
    for (const v of [x.crc, big ? BIG : x.size, big ? BIG : x.size]) {
      b.writeUInt32LE(v, o);
      o += 4;
    }
    b.writeUInt16LE(x.n.length, o);
    b.writeUInt16LE(extra.length, o + 2);
    if (central) b.writeUInt32LE(big ? BIG : x.at, 42);
    return Buffer.concat([b, x.n, extra]);
  };
  const all = [];
  for (const f of files) {
    const x = {
      n: Buffer.from(f.name),
      size: f.data ? f.data.length : fs.statSync(f.file).size,
      crc: f.data ? zlib.crc32(f.data) : crcOf(f.file),
      at,
    };
    all.push(x);
    await put(head(x));
    if (f.data) await put(f.data);
    else if (x.size) for await (const c of fs.createReadStream(f.file, { end: x.size - 1 })) await put(c);
  }
  const dir = at;
  for (const x of all) await put(head(x, true));
  const size = at - dir,
    e = Buffer.alloc(22),
    big = dir >= BIG || all.length >= 0xffff;
  if (big) {
    const z = Buffer.alloc(76),
      end = at;
    z.writeUInt32LE(0x06064b50, 0);
    z.writeBigUInt64LE(44n, 4);
    z.writeUInt16LE(45, 12);
    z.writeUInt16LE(45, 14);
    z.writeBigUInt64LE(BigInt(all.length), 24);
    z.writeBigUInt64LE(BigInt(all.length), 32);
    z.writeBigUInt64LE(BigInt(size), 40);
    z.writeBigUInt64LE(BigInt(dir), 48);
    z.writeUInt32LE(0x07064b50, 56);
    z.writeBigUInt64LE(BigInt(end), 64);
    z.writeUInt32LE(1, 72);
    await put(z);
  }
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(big ? 0xffff : all.length, 8);
  e.writeUInt16LE(big ? 0xffff : all.length, 10);
  e.writeUInt32LE(Math.min(size, BIG), 12);
  e.writeUInt32LE(big ? BIG : dir, 16);
  out.end(e);
}
const open = f =>
  new Promise((ok, no) =>
    yauzl.open(f, { lazyEntries: true, autoClose: false }, (e, z) =>
      e ? no(Error('This file is not a zip file, or it is damaged.')) : ok(z),
    ),
  );
// Every entry, checked by yauzl for unsafe paths. Links and other special files are refused.
export async function read(f, { max = 20000, bytes = 2e11 } = {}) {
  const z = await open(f),
    list = [];
  let sum = 0;
  try {
    await new Promise((ok, no) => {
      z.on('error', () => no(Error('This file contains unsafe paths, or it is damaged.')));
      z.on('end', ok);
      z.on('entry', e => {
        const type = (e.externalFileAttributes >>> 16) & 0xf000;
        if (type && type !== 0x8000 && type !== 0x4000) return no(Error(`"${e.fileName}" is not a normal file.`));
        if (e.isEncrypted?.() || e.generalPurposeBitFlag & 1) return no(Error('This file is protected by a password.'));
        sum += e.uncompressedSize;
        if (list.length >= max || sum > bytes) return no(Error('This file is too large to import.'));
        if (!e.fileName.endsWith('/')) list.push(e);
        z.readEntry();
      });
      z.readEntry();
    });
  } catch (e) {
    z.close();
    throw e;
  }
  return {
    list,
    bytes: sum,
    close: () => z.close(),
    // The size in the file's own list can be wrong, so it is counted while unpacking
    save: (e, to) =>
      new Promise((ok, no) =>
        z.openReadStream(e, (x, s) => {
          if (x) return no(Error(`"${e.fileName}" is damaged.`));
          const w = fs.createWriteStream(to, { flags: 'wx' });
          let n = 0;
          s.on('data', d => {
            n += d.length;
            if (n > e.uncompressedSize) s.destroy(Error('too long'));
          });
          s.on('error', () => {
            w.destroy();
            no(Error(`"${e.fileName}" is damaged.`));
          });
          w.on('error', no);
          w.on('finish', ok);
          s.pipe(w);
        }),
      ),
  };
}
