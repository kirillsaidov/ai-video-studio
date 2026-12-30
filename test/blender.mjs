// A program that behaves like Blender towards the studio, and an add-on like the one of Blender Lab. No Blender is needed for the tests.
import fs from 'fs';
import net from 'net';
import { execFileSync } from 'child_process';
export const canLock = (() => {
  try {
    execFileSync('bwrap', ['--unshare-all', '--ro-bind', '/', '/', 'true'], { stdio: 'ignore' });
    return fs.existsSync('/usr/bin/python3');
  } catch {
    return false;
  }
})();
// In a folder of its own, as Blender is. It draws pictures of one color and writes down what it was asked for
export function pretend(dir, version = '5.3.1') {
  fs.mkdirSync(dir, { recursive: true });
  const pic = (format, name) => {
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x2a9d8f:s=640x360',
      '-vf',
      'noise=alls=40:allf=t',
      '-frames:v',
      '1',
      `${dir}/${name}`,
    ]);
  };
  pic('mjpeg', 'a.jpg');
  pic('png', 'a.png');
  fs.writeFileSync(
    dir + '/blender',
    `#!/usr/bin/python3
import json, os, shutil, socket, sys, time
if "--version" in sys.argv:
    print("Blender ${version}")
    sys.exit()
here = os.path.dirname(os.path.realpath(__file__))
for i, x in enumerate(json.load(open("/job/job.json"))):
    f = "/video/" + x["file"]
    text = open(f, errors="replace").read()
    if "PROBE" in text:
        def can(what):
            try:
                what()
                return True
            except Exception:
                return False
        print("@! " + json.dumps(json.dumps({
            "home": can(lambda: os.listdir(${JSON.stringify(process.env.HOME)})),
            "script": os.path.exists("/video/SCRIPT.md"),
            "net": can(lambda: socket.create_connection(("1.1.1.1", 53), 2)),
            "own": can(lambda: socket.create_connection(("127.0.0.1", int(text.split("PORT=")[1].split()[0])), 2)),
            "write": can(lambda: open("/video/3d/new.py", "w")),
            "secret": [k for k in os.environ if "KEY" in k],
        })), flush=True)
        os._exit(3)
    if "WRONG" in text:
        print("@! " + json.dumps(x["file"] + ", line 1: NameError: WRONG"), flush=True)
        os._exit(3)
    n = 0
    for k in x["frames"]:
        if "STOP" in text and n == 3:
            os._exit(9)
        if "LINK" in text:
            os.symlink("/etc/hostname", f"/out/{i}-{k}")
        else:
            shutil.copy(here + ("/a.png" if x["clear"] else "/a.jpg"), f"/out/{i}-{k}")
        n += 1
        print(f"@@ {i} {k}", flush=True)
    if x.get("save"):
        open(f"/out/{i}.blend", "w").write("BLENDER")
        print(f"@@ {i} saved", flush=True)
`,
    { mode: 0o755 },
  );
  return dir + '/blender';
}
// said(code) = the answer to a piece of code
export const addon = said =>
  new Promise(r => {
    const got = [],
      s = net
        .createServer(c => {
          let b = '';
          c.on('error', () => {});
          c.on('data', d => {
            b += d;
            if (!b.endsWith('\0')) return;
            const x = JSON.parse(b.slice(0, -1));
            got.push(x);
            const a = Buffer.from(JSON.stringify(said(x.code)) + '\0');
            // In two parts, as longer answers come
            c.write(a.subarray(0, 5));
            setTimeout(() => c.end(a.subarray(5)), 20);
          });
        })
        .listen(0, 'localhost', () => r({ port: /** @type {any} */ (s.address()).port, got, close: () => s.close() }));
  });
