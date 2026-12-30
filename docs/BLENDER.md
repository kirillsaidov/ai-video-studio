# 3D videos with Blender

The studio can use [Blender](https://www.blender.org), a free 3D program, in two ways:

- **Videos in 3D.** The AI writes a 3D scene, and the studio renders it with Blender without opening a window. Things move when your words say so.
- **Your open Blender**, if you want: the AI in the chat looks at the window you have open and works in it with you.

The first needs only Blender. The second needs an add-on as well.

## 1. Install Blender

Get version **5.1 or newer** from [blender.org](https://www.blender.org/download/) and unpack it anywhere. It does not have to be in the system path. The packages of many Linux systems are older.

The studio locks Blender in while it renders: no internet, and none of your files except the 3D scenes and media of the video. It uses `bubblewrap` for that:

```sh
sudo apt install bubblewrap
```

## 2. Show it to the studio

1. Open the page **MCP** and there **Blender**.
2. The studio looks in the system path, at a Blender that is running with the add-on, and in the usual folders. If it finds none, enter the program or its folder, for example `/opt/blender-5.3`.
3. Press **Test**. It renders one small picture, which takes about 10 seconds the first time.

When you see the picture, the style **3D** can be chosen for new videos. Until then it is shown, but locked.
Instead of the page you can set `BLENDER=/opt/blender-5.3/blender` in `.env`. What is entered on the page wins.

## 3. Your first 3D video

Press **New video**, choose the style **3D**, and tell the AI what the video is about. It can also be ordered as a job. Choose something that is better seen in space: how a lock works, why a ship floats, how big the planets are.

- The preview plays small **drafts**. The finished pictures are rendered with **Make video**.
- Rendering takes time: 1 to 4 seconds for each picture without a strong graphics card, so half a minute of movement can take the better part of an hour. Pictures in which nothing moves are not rendered again, and neither is what did not change. A stopped render goes on where it was.
- **3D rendering** on the Project page: *Fast* is the usual choice. *Realistic* has real reflections and glass, and takes many times longer.
- **A 3D model** you have or downloaded: upload it on the Media page of the video, then tell the AI where it should stand. It takes `.glb` (best, with its colors), `.obj`, `.stl`, `.ply`, `.fbx` and `.blend`.
- One 3D scene can also stand in a video of any other style.

The 3D scenes are files in the folder `3d/` of the video: `.py`, written by the AI, or `.blend`, made by you. By command: `node video.mjs blender <video>` makes the drafts, `node video.mjs blender <video> save 3d/cube.py` makes a Blender file of a scene, to work on by hand.

## 4. Connect your open Blender (optional)

1. Download the add-on **MCP** from [Blender Lab](https://www.blender.org/lab/mcp-server/). You need only the part for Blender: the studio speaks to it directly, so its separate MCP server is not needed.
2. In Blender: **Edit > Preferences > Add-ons**, the menu at the top right, **Install from Disk**.
3. Open **MCP** in the list of add-ons, start its server, and switch on **Auto Start**.
4. In the studio, on **MCP > Blender**, press **Check again**. It says "Connected".
5. Switch on **Let the AI in the chat use my open Blender**.

Then you can write in the chat of a video: "make the cube in my Blender red", or "use what I have open as scene 2".

**What this allows:** the AI works in your window without asking each time. Its code runs inside your Blender, with your rights, and can reach all your files. Only you can switch it on, jobs never use it, and with "Plan only" the AI can look but change nothing. Save your work before, and switch it off when you do not need it.

## Problems

| Problem | Solution |
|---|---|
| "... is too old" | Install 5.1 or newer from blender.org, and enter its folder |
| Blender is not found | Enter the full path of the program or its folder |
| "folder of its own" | Blender stands together with other files. Unpack it into its own folder |
| The style 3D is locked again | Blender was updated or moved. Press **Test** again |
| No answer from the open window | Blender is closed, or the server of the add-on is not started. With another port in the add-on, set the same `BLENDER_PORT` in `.env` |
| Rendering is slow | The graphics card may be switched off. On laptops with NVIDIA, `prime-select query` shows which one is used; `sudo prime-select on-demand` and a restart switch it on. Otherwise choose 720p or 24 frames per second for the video |
| The studio runs in Docker | 3D is not available there yet. Start the studio without Docker, see [DEPLOYMENT.md](../DEPLOYMENT.md#without-docker) |
