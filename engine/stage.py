"""Runs inside Blender: builds the 3D scenes of a video and renders their pictures.

A scene file is 3d/<name>.py in the video:

    from stage import *

    def build(s):
        s.floor()
        box = s.box(at=(0, 0, 1), color='#e4572e')
        s.move(box, (3, 0, 1), s.cue('moves'), 0.8)

Lengths are meters. x goes to the right, y away from the viewer, z up. Times are seconds from the start of the shot.
The whole of Blender (bpy) can be used as well. A scene must come out the same each time: no clock, no unseeded randomness.
"""

import json
import math
import os
import sys
import traceback

import bpy
from mathutils import Vector

__all__ = ["bpy", "math", "Vector", "rgb"]
VIDEO = "/video"


def rgb(c):
    """'#rrggbb' or (r, g, b) from 0 to 1, as Blender counts colors"""
    if not isinstance(c, str):
        return tuple(c)[:3]
    h = c.lstrip("#")
    if len(h) == 3:
        h = "".join(x * 2 for x in h)
    if len(h) != 6:
        raise ValueError(f"{c!r} is not a color. Write it like '#e4572e'.")
    v = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


def curves():
    """Every animation curve of this file"""
    for a in bpy.data.actions:
        for layer in a.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    yield from bag.fcurves


class Stage:
    def __init__(self, x):
        self.dur, self.fps, self.cues, self.clear = x["dur"], x["fps"], x["cues"], x["clear"]
        self.scene = bpy.context.scene
        self._colors = {}
        self._far = []
        self._look = None
        self.light()
        self.background("#1b2130")
        self.camera()

    # ---- time
    def cue(self, name):
        """The second at which the words of this cue are spoken"""
        if name not in self.cues:
            known = ", ".join(self.cues) or "none"
            raise KeyError(f"There is no cue {name!r}. Cues given in scenes.js: {known}")
        return self.cues[name]

    def frame(self, t):
        return 1 + t * self.fps

    # ---- surroundings
    def background(self, color, strength=1.0):
        w = self.scene.world or bpy.data.worlds.new("World")
        self.scene.world = w
        n = next((n for n in w.node_tree.nodes if n.type == "BACKGROUND"), None)
        if n is None:
            n = w.node_tree.nodes.new("ShaderNodeBackground")
            out = w.node_tree.nodes.new("ShaderNodeOutputWorld")
            w.node_tree.links.new(n.outputs[0], out.inputs[0])
        n.inputs[0].default_value = (*rgb(color), 1)
        n.inputs[1].default_value = strength
        # Blender would look for a sun in the plain color, which takes a third of the time and shows nothing
        w.sun_threshold = 0
        self._fade()

    def light(self, power=1.0, warm="#fff1de", cool="#b9d0ff"):
        """A large soft light from the upper left, a weaker one from the right, and one from behind for the edges"""
        for o in [o for o in self.scene.objects if o.name.startswith("Stage light")]:
            bpy.data.objects.remove(o)
        for name, at, watt, size, color in (
            ("key", (-6, -7, 9), 900, 5, warm),
            ("fill", (8, -6, 5), 300, 7, cool),
            ("edge", (3, 9, 8), 500, 4, cool),
        ):
            d = bpy.data.lights.new("Stage light " + name, "AREA")
            d.energy, d.size, d.color = watt * power, size, rgb(color)
            # One clear shadow. More of them take long and only disturb
            d.use_shadow = name == "key"
            o = self._add("Stage light " + name, d, at)
            o.rotation_euler = (Vector((0, 0, 0.5)) - o.location).to_track_quat("-Z", "Y").to_euler()

    def floor(self, color="#2a3244", size=200, rough=0.7, fade=(16, 42)):
        """fade: between these distances from the camera it turns into the background, so that no hard line stands behind the things. None = a hard one"""
        o = self.box(size=(size, size, 0.1), at=(0, 0, -0.05), color=color, rough=rough, round=0, name="Floor")
        if not fade:
            return o
        m = o.data.materials[0].copy()
        o.data.materials[0] = m
        t = m.node_tree
        new, link = t.nodes.new, t.links.new
        out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
        near = out.inputs["Surface"].links[0].from_socket
        far, mix, way, sight = (new("ShaderNode" + n) for n in ("Emission", "MixShader", "MapRange", "CameraData"))
        far.name = "Far"
        way.inputs["From Min"].default_value, way.inputs["From Max"].default_value = fade
        way.interpolation_type = "SMOOTHSTEP"
        link(sight.outputs["View Distance"], way.inputs["Value"])
        link(way.outputs["Result"], mix.inputs[0])
        link(near, mix.inputs[1])
        link(far.outputs[0], mix.inputs[2])
        link(mix.outputs[0], out.inputs["Surface"])
        self._far.append(far)
        self._fade()
        return o

    def _fade(self):
        w = self.scene.world
        n = w and next((n for n in w.node_tree.nodes if n.type == "BACKGROUND"), None)
        for far in self._far if n else []:
            far.inputs[0].default_value = n.inputs[0].default_value
            far.inputs[1].default_value = n.inputs[1].default_value

    def camera(self, at=(0, -13, 5), look=(0, 0, 1), lens=45):
        """Where the camera stands, the point it looks at, and its lens in mm (more = closer)"""
        if self.scene.camera is None:
            self.scene.camera = self._add("Camera", bpy.data.cameras.new("Camera"), at)
            self._look = self._add("Look", None, look)
            c = self.scene.camera.constraints.new("TRACK_TO")
            c.target, c.track_axis, c.up_axis = self._look, "TRACK_NEGATIVE_Z", "UP_Y"
        self.scene.camera.location, self._look.location = at, look
        self.scene.camera.data.lens = lens
        return self.scene.camera

    def fly(self, at=None, look=None, t=0.0, d=2.0, lens=None):
        """Move the camera, the point it looks at, or both"""
        if at is not None:
            self.key(self.scene.camera, "location", at, t, d)
        if look is not None:
            self.key(self._look, "location", look, t, d)
        if lens is not None:
            self.key(self.scene.camera.data, "lens", lens, t, d)

    # ---- things
    def _add(self, name, data, at, parent=None):
        o = bpy.data.objects.new(name, data)
        self.scene.collection.objects.link(o)
        o.location = at
        if parent is not None:
            o.parent = parent
        return o

    def material(self, color="#d8dee9", rough=0.45, metal=0.0, glow=0.0, glass=0.0, alpha=1.0):
        """alpha: 0.3 lets one see through, for water or a cut-open wall. glass bends the light, and needs Realistic to look right"""
        k = (str(color), rough, metal, glow, glass, alpha)
        if k in self._colors:
            return self._colors[k]
        m = bpy.data.materials.new("Material")
        if m.node_tree is None:
            m.use_nodes = True
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        c = (*rgb(color), 1)
        b.inputs["Base Color"].default_value = c
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        b.inputs["Transmission Weight"].default_value = glass
        b.inputs["Emission Color"].default_value = c
        b.inputs["Emission Strength"].default_value = glow
        if alpha < 1:
            b.inputs["Alpha"].default_value = alpha
            m.surface_render_method = "BLENDED"
            m.use_transparency_overlap = False
        self._colors[k] = m
        return m

    def _mesh(self, make, name, at, smooth, look, turn=(0, 0, 0), parent=None):
        import bmesh

        me, b = bpy.data.meshes.new(name), bmesh.new()
        make(bmesh.ops, b)
        for f in b.faces:
            f.smooth = smooth
        b.to_mesh(me)
        b.free()
        me.materials.append(self.material(**look))
        o = self._add(name, me, at, parent)
        o.rotation_euler = [math.radians(x) for x in turn]
        return o

    def box(self, size=1.0, at=(0, 0, 0.5), color="#d8dee9", round=0.06, name="Box", turn=(0, 0, 0), parent=None, **look):
        """size: one number or (x, y, z). at = its middle. round = how round the edges are, in meters"""
        x = (size,) * 3 if isinstance(size, (int, float)) else tuple(size)

        def make(ops, b):
            ops.create_cube(b, size=1)
            ops.scale(b, vec=x, verts=b.verts)

        o = self._mesh(make, name, at, round > 0, {"color": color, **look}, turn, parent)
        if round > 0:
            m = o.modifiers.new("Round", "BEVEL")
            m.width, m.segments, m.harden_normals = min(round, min(x) * 0.49), 4, True
        return o

    def ball(self, r=0.5, at=(0, 0, 0.5), color="#d8dee9", name="Ball", parent=None, **look):
        return self._mesh(
            lambda ops, b: ops.create_uvsphere(b, u_segments=48, v_segments=24, radius=r),
            name, at, True, {"color": color, **look}, parent=parent,
        )

    def cylinder(self, r=0.5, h=1.0, at=(0, 0, 0.5), color="#d8dee9", top=None, name="Cylinder", turn=(0, 0, 0), parent=None, **look):
        """top = the radius at the top, 0 for a cone"""
        o = self._mesh(
            lambda ops, b: ops.create_cone(
                b, cap_ends=True, segments=64, radius1=r, radius2=r if top is None else top, depth=h
            ),
            name, at, False, {"color": color, **look}, turn, parent,
        )
        for f in o.data.polygons:
            f.use_smooth = len(f.vertices) < 5
        return o

    def arrow(self, start, end, color="#f0c36a", thick=0.06, **look):
        a, b = Vector(start), Vector(end)
        d = b - a
        if d.length < 1e-6:
            raise ValueError("An arrow needs two different points.")
        g = self._add("Arrow", None, a)
        g.rotation_mode = "QUATERNION"
        g.rotation_quaternion = d.to_track_quat("Z", "Y")
        tip = min(thick * 5, d.length * 0.5)
        self.cylinder(thick, d.length - tip, (0, 0, (d.length - tip) / 2), color, name="Shaft", parent=g, **look)
        self.cylinder(thick * 2.6, tip, (0, 0, d.length - tip / 2), color, 0, "Tip", parent=g, **look)
        return g

    def text(self, body, at=(0, 0, 1), size=0.8, color="#ffffff", depth=0.04, stand=True, parent=None, **look):
        """Letters in the scene, for a short word on or beside a thing. Sentences and code belong into scenes.js, where they stay sharp"""
        d = bpy.data.curves.new("Text", "FONT")
        d.body, d.size, d.extrude, d.align_x, d.align_y = str(body), size, depth, "CENTER", "CENTER"
        d.materials.append(self.material(color=color, **look))
        o = self._add("Text", d, at, parent)
        o.rotation_euler = (math.radians(90) if stand else 0, 0, 0)
        return o

    def group(self, things, at=(0, 0, 0)):
        """Things that move together. Their places stay as they are, seen from `at`"""
        g = self._add("Group", None, at)
        for o in things:
            o.parent = g
        return g

    def load(self, file, name=None, at=(0, 0, 0), size=None):
        """A model from the video: assets/x.glb, .obj, .stl, .fbx, .ply or .blend (name = one object in it). size = its largest side in meters"""
        f = os.path.realpath(os.path.join(VIDEO, file))
        if not f.startswith(VIDEO + "/") or not os.path.isfile(f):
            raise FileNotFoundError(f"There is no model {file!r} in this video.")
        old, kind = set(bpy.data.objects), f.rsplit(".", 1)[-1].lower()
        if kind == "blend":
            with bpy.data.libraries.load(f) as (src, dst):
                if name and name not in src.objects:
                    raise KeyError(f"{file} has no object {name!r}. It has: {', '.join(src.objects)}")
                dst.objects = [name] if name else list(src.objects)
            new = [o for o in dst.objects if o and o.type not in ("CAMERA", "LIGHT")]
            for o in new:
                self.scene.collection.objects.link(o)
        else:
            how = {
                "glb": bpy.ops.import_scene.gltf, "gltf": bpy.ops.import_scene.gltf, "obj": bpy.ops.wm.obj_import,
                "stl": bpy.ops.wm.stl_import, "ply": bpy.ops.wm.ply_import, "fbx": bpy.ops.wm.fbx_import,
            }.get(kind)
            if how is None:
                raise ValueError(f"Models of the kind .{kind} cannot be loaded.")
            how(filepath=f)
            new = [o for o in bpy.data.objects if o not in old]
        g = self._add("Model", None, (0, 0, 0))
        for o in new:
            if o.parent not in new:
                o.parent = g
        bpy.context.view_layer.update()
        p = [o.matrix_world @ Vector(c) for o in new if o.type in ("MESH", "CURVE", "FONT", "SURFACE") for c in o.bound_box]
        if size and p:
            side = max(max(v[i] for v in p) - min(v[i] for v in p) for i in range(3))
            g.scale = (size / side,) * 3 if side else g.scale
        g.location = at
        return g

    # ---- movement. Give the movements of one thing in the order of time
    def key(self, thing, what, value, t, d=0.6, ease="soft"):
        """Change any value of Blender from what it is to `value`, from second t on, within d seconds.
        ease: soft, out (arrives gently), back (a little too far and back), bounce, even"""
        thing.keyframe_insert(what, frame=self.frame(t))
        setattr(thing, what, value)
        thing.keyframe_insert(what, frame=self.frame(t + max(d, 1e-3)))
        kind = {"soft": ("CUBIC", "EASE_IN_OUT"), "out": ("CUBIC", "EASE_OUT"), "back": ("BACK", "EASE_OUT"),
                "bounce": ("BOUNCE", "EASE_OUT"), "even": ("LINEAR", "AUTO")}
        if ease not in kind:
            raise ValueError(f"ease is one of: {', '.join(kind)}")
        a, slot = thing.animation_data.action, thing.animation_data.action_slot
        for layer in a.layers:
            for strip in layer.strips:
                bag = strip.channelbag(slot)
                for c in bag.fcurves if bag else ():
                    if c.data_path != what:
                        continue
                    for k in c.keyframe_points:
                        if abs(k.co.x - self.frame(t)) < 1e-3:
                            k.interpolation, k.easing = kind[ease]

    def move(self, thing, to, t, d=0.6, ease="soft"):
        self.key(thing, "location", to, t, d, ease)

    def turn(self, thing, degrees, t, d=0.6, ease="soft"):
        """To these angles around x, y and z"""
        self.key(thing, "rotation_euler", [math.radians(x) for x in degrees], t, d, ease)

    def size(self, thing, by, t, d=0.6, ease="soft"):
        self.key(thing, "scale", (by,) * 3 if isinstance(by, (int, float)) else by, t, d, ease)

    def _seen(self, thing, on, t):
        for o in (thing, *thing.children_recursive):
            for v, f in ((not on, max(0, self.frame(t) - 0.5)), (on, self.frame(t))):
                o.hide_render = not v
                o.keyframe_insert("hide_render", frame=f)

    def pop(self, thing, t, d=0.5, ease="back"):
        """It appears at second t, growing from nothing"""
        full = tuple(thing.scale)
        thing.scale = (1e-4,) * 3
        self.key(thing, "scale", full, t, d, ease)
        self._seen(thing, True, t)

    def leave(self, thing, t, d=0.4):
        """It shrinks to nothing"""
        self.key(thing, "scale", (1e-4,) * 3, t, d, "soft")
        self._seen(thing, False, t + d)


# ---- rendering
def moving():
    """Whether pictures can change without a curve changing. Then every one is rendered"""
    for o in bpy.data.objects:
        if o.rigid_body or o.soft_body or o.particle_systems:
            return True
        for m in o.modifiers:
            if m.type in ("CLOTH", "FLUID", "DYNAMIC_PAINT", "OCEAN", "WAVE", "NODES", "MESH_SEQUENCE_CACHE", "BUILD", "EXPLODE"):
                return True
    if any(i.source in ("MOVIE", "SEQUENCE") for i in bpy.data.images):
        return True
    h = bpy.app.handlers
    if h.frame_change_pre or h.frame_change_post or h.render_pre or h.depsgraph_update_post:
        return True
    every = [*bpy.data.objects, *bpy.data.materials, *bpy.data.worlds, *bpy.data.lights, *bpy.data.cameras, *bpy.data.meshes,
             *bpy.data.curves, *bpy.data.scenes, *bpy.data.shape_keys, *bpy.data.node_groups, *bpy.data.armatures]
    trees = [x.node_tree for x in every if getattr(x, "node_tree", None)]
    data = [x.animation_data for x in (*every, *trees) if getattr(x, "animation_data", None)]
    return any(len(a.drivers) or len(a.nla_tracks) for a in data)


def fast_or_real(scene, x):
    r = scene.render
    if x["engine"] == "real":
        r.engine = "CYCLES"
        c = scene.cycles
        c.samples, c.use_adaptive_sampling, c.use_denoising, c.denoiser = x["samples"], True, True, "OPENIMAGEDENOISE"
        try:
            p = bpy.context.preferences.addons["cycles"].preferences
            for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
                try:
                    p.compute_device_type = kind
                except TypeError:
                    continue
                p.get_devices()
                found = [d for d in p.devices if d.type == kind]
                if found:
                    for d in p.devices:
                        d.use = d.type == kind
                    c.device = "GPU"
                    print("DEVICE", found[0].name, flush=True)
                    break
        except Exception as e:  # without a graphics card the processor does it
            print("No graphics card for this:", e)
    else:
        r.engine = "BLENDER_EEVEE"
        scene.eevee.taa_render_samples = x["samples"]


def shoot(i, x):
    made = x["file"].endswith(".blend")
    if made:
        bpy.ops.wm.open_mainfile(filepath=f"{VIDEO}/{x['file']}", load_ui=False, use_scripts=False)
        if bpy.context.scene.camera is None:
            raise ValueError("This Blender file has no camera.")
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    r = s.render
    if not made:
        r.fps, r.fps_base = x["fps"], 1
        # The colors come out as they were written, beside the drawn parts of the video
        s.view_settings.view_transform = "Standard"
        with open(f"{VIDEO}/{x['file']}", encoding="utf-8") as f:
            text = f.read()
        room = {"__name__": "scene", "__file__": f"{VIDEO}/{x['file']}"}
        exec(compile(text, x["file"], "exec"), room)
        if not callable(room.get("build")):
            raise ValueError("The file needs a function: def build(s):")
        room["build"](Stage(x))
    s = bpy.context.scene
    r = s.render
    fast_or_real(s, x)
    r.resolution_x, r.resolution_y, r.resolution_percentage = x["w"], x["h"], 100
    r.use_border = r.use_file_extension = r.use_overwrite = False
    r.use_overwrite = True
    r.use_compositing = made and r.use_compositing
    r.use_sequencer = False
    r.film_transparent = x["clear"]
    r.image_settings.file_format = "PNG" if x["clear"] else "JPEG"
    r.image_settings.color_mode = "RGBA" if x["clear"] else "RGB"
    r.image_settings.quality, r.image_settings.compression = 95, 15
    own = r.fps / r.fps_base
    start = s.frame_start if made else 1
    when = lambda n: start + n / x["fps"] * own
    always, all_ = moving(), list(curves())
    # What is not simulated can be entered at any place; a simulation needs the frames before it
    values = lambda n: [round(c.evaluate(when(n)), 6) for c in all_]
    last = None
    for n in x["frames"]:
        now = None if always else values(n)
        if last is not None and now is not None and now == last[1]:
            print(f"@@ {i} {n} = {last[0]}", flush=True)
            continue
        f = when(n)
        s.frame_set(int(f), subframe=f - int(f))
        r.filepath = f"/out/{i}-{n}"
        bpy.ops.render.render(write_still=True)
        print(f"@@ {i} {n}", flush=True)
        last = (n, now)
    if x.get("save"):
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=f"/out/{i}.blend", compress=True, copy=True)
        print(f"@@ {i} saved", flush=True)


def main():
    with open("/job/job.json", encoding="utf-8") as f:
        job = json.load(f)
    sys.modules["stage"] = sys.modules[__name__]
    sys.path.insert(0, VIDEO + "/3d")
    for i, x in enumerate(job):
        try:
            shoot(i, x)
        except Exception as e:
            t = [q for q in traceback.extract_tb(e.__traceback__) if q.filename == x["file"] or q.filename.startswith(VIDEO)]
            where = f", line {t[-1].lineno}" if t else ""
            said = e.args[0] if isinstance(e, KeyError) and e.args else e
            print("@! " + json.dumps(f"{x['file']}{where}: {type(e).__name__}: {said}"), flush=True)
            sys.stdout.flush()
            os._exit(3)


if __name__ == "__main__":
    main()
