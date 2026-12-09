# Modèles de Délestage, faits par script dans Blender : les quatre ennemis et le mobilier de l'hôpital.
# Lancer : blender -b --factory-startup -P tools/blender/modeles.py -- src/assets/modeles.glb
# Repère Blender : X à droite, -Y vers l'avant, Z en haut (l'export glTF donne +Z avant, +Y haut).
# Chaque objet racine porte un nom que le jeu retrouve (Creature_Roue, Brancard, ...).
import bpy, bmesh, math, sys, random
from mathutils import Vector, noise

fichier = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'modeles.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
random.seed(7)


def mat(nom, couleur, metal=0.0, rugo=0.6, emission=None, force=0.0, vcol=False):
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*couleur, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rugo
    if emission:
        b.inputs['Emission Color'].default_value = (*emission, 1)
        b.inputs['Emission Strength'].default_value = force
    if vcol:
        # crasse peinte dans les sommets, multipliée à la couleur
        attr = nt.nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Col'
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs[6].default_value = (*couleur, 1)
        nt.links.new(attr.outputs['Color'], mix.inputs[7])
        nt.links.new(mix.outputs[2], b.inputs['Base Color'])
    return m


M = {
    'peau': mat('Peau', (0.40, 0.41, 0.40), 0, 0.6, vcol=True),
    'peau_toux': mat('PeauToux', (0.44, 0.42, 0.40), 0, 0.65, vcol=True),
    'blouse': mat('Blouse', (0.30, 0.40, 0.40), 0, 0.9, vcol=True),
    'masque': mat('Masque', (0.62, 0.66, 0.66), 0, 0.9),
    'oeil': mat('Oeil', (1, 1, 1), 0, 0.3, (1, 1, 1), 4),
    'chrome': mat('Chrome', (0.62, 0.62, 0.64), 1, 0.3),
    'metal_peint': mat('MetalPeint', (0.55, 0.56, 0.52), 0.3, 0.5),
    'noir': mat('Noir', (0.02, 0.02, 0.02), 0, 0.6),
    'caoutchouc': mat('Caoutchouc', (0.03, 0.03, 0.03), 0, 0.85),
    'matelas': mat('Matelas', (0.32, 0.45, 0.46), 0, 0.8),
    'drap': mat('Drap', (0.70, 0.70, 0.66), 0, 0.95),
    'poche': mat('Poche', (0.75, 0.80, 0.70), 0, 0.15),
    'ecran': mat('Ecran', (0.02, 0.05, 0.02), 0, 0.2, (0.25, 1.0, 0.4), 3),
    'plastique': mat('Plastique', (0.78, 0.76, 0.68), 0, 0.5),
    'rouge': mat('Rouge', (0.55, 0.04, 0.03), 0, 0.55),
    'flamme': mat('Flamme', (1, 0.5, 0.2), 0, 0.5, (1, 0.35, 0.1), 6),
    'orange': mat('Orange', (1.0, 0.36, 0.05), 0, 0.35, (1.0, 0.3, 0.02), 0.6),
    'blanc': mat('Blanc', (0.85, 0.82, 0.75), 0, 0.35),
    'led_bleue': mat('LedBleue', (0.3, 0.6, 1), 0, 0.3, (0.3, 0.6, 1), 6),
    'neon': mat('Neon', (0.9, 0.95, 1), 0, 0.3, (0.85, 0.93, 1), 3),
    'porte': mat('Porte', (0.45, 0.48, 0.48), 0.6, 0.45),
    'hublot': mat('Hublot', (0.03, 0.05, 0.06), 0.2, 0.05),
    'sortie': mat('Sortie', (0.3, 0.03, 0.01), 0, 0.4, (1.0, 0.25, 0.05), 3),
    'vert': mat('VertCoop', (0.12, 0.30, 0.14), 0, 0.7),
    'creme': mat('Creme', (0.80, 0.74, 0.58), 0, 0.7),
    'laiton': mat('Laiton', (0.75, 0.6, 0.3), 1, 0.35),
    'rose': mat('Rose', (0.95, 0.65, 0.75), 0, 0.5),
    'carton': mat('Carton', (0.55, 0.42, 0.28), 0, 0.9),
}


def lier(o, parent=None):
    scene.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


def vide(nom, parent=None, loc=(0, 0, 0)):
    o = lier(bpy.data.objects.new(nom, None), parent)
    o.location = loc
    return o


def depuis_bm(nom, bm, matl, parent):
    me = bpy.data.meshes.new(nom)
    bm.to_mesh(me)
    bm.free()
    o = lier(bpy.data.objects.new(nom, me), parent)
    o.data.materials.append(matl)
    return o


def boite(nom, taille, loc, matl, parent, rot=(0, 0, 0), biseau=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector(taille), verts=bm.verts)
    o = depuis_bm(nom, bm, matl, parent)
    o.location = loc
    o.rotation_euler = rot
    if biseau:
        b = o.modifiers.new('biseau', 'BEVEL')
        b.width = biseau
        b.segments = 2
    return o


def cyl(nom, r, h, loc, matl, parent, rot=(0, 0, 0), segs=16, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=h)
    o = depuis_bm(nom, bm, matl, parent)
    o.location = loc
    o.rotation_euler = rot
    return o


def sphere(nom, r, loc, matl, parent, ech=(1, 1, 1), segs=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=max(6, segs // 2 + 2), radius=r)
    bmesh.ops.scale(bm, vec=Vector(ech), verts=bm.verts)
    o = depuis_bm(nom, bm, matl, parent)
    o.location = loc
    return o


def tube(nom, a, b, r, matl, parent, segs=8):
    """Cylindre de a à b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    o = cyl(nom, r, d.length, (a + b) / 2, matl, parent, segs=segs)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return o


def roue(nom, loc, parent, r=0.05):
    w = cyl(nom, r, 0.025, loc, M['caoutchouc'], parent, rot=(0, math.pi / 2, 0), segs=12)
    return w


def lisse(o, angle=0.6):
    for p in o.data.polygons:
        p.use_smooth = True


# ---------------------------------------------------------------- corps (métaballes)
def corps(nom, os_, parent, matl, bosses=0.012, seed=0):
    """os_ : liste de segments (a, b, r_a, r_b) ; des métaballes tout du long, puis maillage, peau bosselée, crasse."""
    mb = bpy.data.metaballs.new(nom + '_mb')
    mb.resolution = 0.028
    mb.render_resolution = 0.028
    mb.threshold = 0.6
    for a, b, ra, rb in os_:
        a, b = Vector(a), Vector(b)
        n = max(2, int((b - a).length / 0.035))
        for i in range(n + 1):
            t = i / n
            e = mb.elements.new()
            e.co = a.lerp(b, t)
            e.radius = (ra + (rb - ra) * t) * 1.7
            e.stiffness = 2.0
    ob = bpy.data.objects.new(nom + '_meta', mb)
    scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    bpy.data.objects.remove(ob)
    o = lier(bpy.data.objects.new(nom, me), parent)
    o.data.materials.append(matl)
    # peau bosselée et crasse : dans les sommets
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    col = bm.loops.layers.color.new('Col')
    for v in bm.verts:
        p = v.co * 9 + Vector((seed, seed * 2, 0))
        v.co += v.normal * noise.noise(p) * bosses
    for f in bm.faces:
        for l in f.loops:
            z = l.vert.co.z
            n = noise.noise(l.vert.co * 6 + Vector((seed, 0, 3))) * 0.5 + 0.5
            k = 0.55 + 0.45 * n
            k *= 0.6 + 0.4 * min(1, max(0, (z - 0.1) / 1.2))  # plus sombre vers le bas
            l[col] = (k, k * 0.96, k * 0.9, 1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    lisse(o)
    d = o.modifiers.new('allege', 'DECIMATE')
    d.ratio = 0.45
    return o


def squelette(h=1.0, voute=0.0, epaules=0.24, bras=1.0, jambes=1.0, maigre=1.0, tete=1.0, cou=0.0):
    """Un corps humain trop long. voute : penché vers l'avant (-Y). Renvoie segments et position de la tête."""
    s = h
    bassin = Vector((0, 0, 0.95 * s * jambes))
    torse = Vector((0, -0.10 * voute, 1.32 * s))
    poitrine = Vector((0, -0.25 * voute - 0.02, 1.58 * s))
    nuque = Vector((0, -0.38 * voute - 0.06, 1.78 * s - 0.06 * voute))
    tete_c = nuque + Vector((cou * 0.05, -0.07 - 0.1 * voute, 0.15 * tete))
    m = maigre
    os_ = [
        ('bassin', bassin - Vector((0, 0, 0.12)), torse, None),
        ('poitrine', torse, poitrine, 'bassin'),
        ('cou', poitrine, nuque, 'poitrine'),
        ('tete', nuque, tete_c + Vector((0, 0, 0.12)), 'cou'),
    ]
    segs = [
        (bassin, torse, 0.13 * m, 0.12 * m),
        (torse, poitrine, 0.12 * m, 0.16 * m),
        (poitrine, nuque, 0.10 * m, 0.045),
        (nuque, tete_c, 0.045, 0.06),
    ]
    for sx in (-1, 1):
        ep = poitrine + Vector((sx * epaules, 0.02, 0.06))
        coude = ep + Vector((sx * 0.07, -0.05 - 0.12 * voute, -0.42 * s * bras))
        poignet = coude + Vector((sx * 0.02, -0.08 - 0.1 * voute, -0.40 * s * bras))
        main = poignet + Vector((sx * 0.01, -0.03, -0.12))
        segs += [(poitrine, ep, 0.07 * m, 0.055), (ep, coude, 0.045, 0.035), (coude, poignet, 0.035, 0.027), (poignet, main, 0.03, 0.022)]
        c = 'G' if sx < 0 else 'D'
        for k in range(4):  # doigts trop longs
            dx = (k - 1.5) * 0.018
            segs.append((main, main + Vector((sx * 0.01 + dx, -0.02 - 0.01 * k, -0.16 - 0.03 * (k % 2))), 0.011, 0.006))
        hanche = bassin + Vector((sx * 0.1, 0, -0.02))
        genou = hanche + Vector((sx * 0.02, -0.05, -0.46 * s * jambes))
        cheville = genou + Vector((sx * 0.01, 0.06, -0.42 * s * jambes))
        pied = cheville + Vector((0, -0.16, -0.04))
        segs += [(bassin, hanche, 0.08 * m, 0.07 * m), (hanche, genou, 0.065 * m, 0.04), (genou, cheville, 0.04, 0.03), (cheville, pied, 0.03, 0.025)]
        os_ += [
            (f'epaule{c}', poitrine, ep, 'poitrine'),
            (f'bras{c}', ep, coude, f'epaule{c}'),
            (f'avantbras{c}', coude, poignet, f'bras{c}'),
            (f'main{c}', poignet, main + Vector((0, -0.02, -0.14)), f'avantbras{c}'),
            (f'cuisse{c}', hanche, genou, 'bassin'),
            (f'tibia{c}', genou, cheville, f'cuisse{c}'),
            (f'pied{c}', cheville, pied, f'tibia{c}'),
        ]
    # côtes qui saillent
    for k in range(4):
        z = poitrine.z - 0.06 - k * 0.07
        y = poitrine.y + 0.02 * voute
        for sx in (-1, 1):
            segs.append((Vector((0, y - 0.08 * m, z)), Vector((sx * 0.12 * m, y - 0.04, z - 0.03)), 0.018, 0.016))
    return segs, tete_c, os_


# ---------------------------------------------------------------- squelette et animations
def dist_segment(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (p - (a + ab * t)).length


def rigger(racine, nom, os_, pieces):
    """Crée l'armature, y attache les pièces (« auto » : poids selon la distance aux os ; un nom d'os : tout sur cet os ;
    une liste : partagé entre ces os seulement)."""
    arm = bpy.data.objects.new(nom + '_squelette', bpy.data.armatures.new(nom + '_os'))
    scene.collection.objects.link(arm)
    arm.parent = racine
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for n, a, b, par in os_:
        eb = arm.data.edit_bones.new(n)
        eb.head, eb.tail = a, b
        if par:
            eb.parent = arm.data.edit_bones[par]
    bpy.ops.object.mode_set(mode='OBJECT')
    for obj, mode in pieces:
        mw = obj.matrix_world.copy()
        obj.parent = arm
        obj.matrix_world = mw
        groupes = {n: obj.vertex_groups.new(name=n) for n, *_ in os_}
        if isinstance(mode, str) and mode != 'auto':
            groupes[mode].add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
        else:
            permis = [o for o in os_ if mode == 'auto' or o[0] in mode]
            for v in obj.data.vertices:
                pw = mw @ v.co
                ds = sorted((dist_segment(pw, Vector(a), Vector(b)), n) for n, a, b, _ in permis)[:2]
                ws = [1 / (d + 0.015) ** 4 for d, _ in ds]
                tot = sum(ws)
                for (d, n), w in zip(ds, ws):
                    groupes[n].add([v.index], w / tot, 'REPLACE')
        mod = obj.modifiers.new('squelette', 'ARMATURE')
        mod.object = arm
    return arm


def animer(arm, nom, cles, images=24):
    """cles : (os, axe, valeurs réparties sur la boucle) ; axe 'l' = montée du bassin."""
    act = bpy.data.actions.new(nom)
    arm.animation_data_create()
    arm.animation_data.action = act
    for os_nom, axe, valeurs in cles:
        pb = arm.pose.bones[os_nom]
        pb.rotation_mode = 'XYZ'
        for k, v in enumerate(valeurs):
            f = 1 + round(k * images / (len(valeurs) - 1))
            if axe == 'l':
                pb.location[1] = v
                pb.keyframe_insert('location', index=1, frame=f)
            else:
                pb.rotation_euler[axe] = v
                pb.keyframe_insert('rotation_euler', index=axe, frame=f)
    piste = arm.animation_data.nla_tracks.new()
    piste.name = nom
    piste.strips.new(nom, 1, act)
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)


def marche(arm, nom, pas=0.45, genou=0.6, bras=0.3, boite=0.0, tronc=0.06, images=24):
    """Une marche en boucle. boite : une jambe plus raide que l'autre."""
    a, g = pas, genou
    animer(arm, nom + '_Marche', [
        ('cuisseG', 0, [-a, 0, a, 0, -a]),
        ('cuisseD', 0, [a * (1 - boite), 0, -a * (1 - boite), 0, a * (1 - boite)]),
        ('tibiaG', 0, [0.05, g, 0.1, 0.1, 0.05]),
        ('tibiaD', 0, [0.1, 0.1, 0.05, g * (1 - boite), 0.1]),
        ('brasG', 0, [bras, 0, -bras, 0, bras]),
        ('brasD', 0, [-bras, 0, bras, 0, -bras]),
        ('avantbrasG', 0, [-0.2, -0.35, -0.2, -0.35, -0.2]),
        ('avantbrasD', 0, [-0.2, -0.35, -0.2, -0.35, -0.2]),
        ('poitrine', 1, [tronc, 0, -tronc, 0, tronc]),
        ('tete', 0, [0.05, -0.05, 0.05, -0.05, 0.05]),
        ('bassin', 'l', [0, 0.03, 0, 0.03, 0]),
    ], images)


def attente(arm, nom, saccade=0.0):
    """Respiration lente, tête qui se tord par à-coups."""
    animer(arm, nom + '_Attente', [
        ('poitrine', 0, [0, 0.05, 0, 0.05, 0]),
        ('tete', 2, [0, 0.0, 0.25 + saccade, 0.25 + saccade, 0.0, -0.3 - saccade, -0.3 - saccade, 0]),
        ('tete', 0, [0, 0.1, 0.1, 0, 0.15, 0.15, 0.05, 0]),
        ('mainG', 0, [0, 0.1, 0, 0.1, 0]),
        ('mainD', 0, [0.1, 0, 0.1, 0, 0.1]),
    ], 72)


def yeux(parent, tete, ecart=0.045, r=0.017, avance=0.12):
    return [sphere(f'Oeil{"G" if sx < 0 else "D"}', r, tete + Vector((sx * ecart, -avance, 0.01)), M['oeil'], parent, segs=8) for sx in (-1, 1)]


def tete(nom, centre, parent, matl, ech=(0.85, 1.0, 1.25), r=0.12):
    o = sphere(nom, r, centre, matl, parent, ech, segs=16)
    lisse(o)
    return o


# ---------------------------------------------------------------- les quatre
def pied_perfusion(nom, parent, loc):
    p = vide(nom, parent, loc)
    tube(nom + '_mat', (0, 0, 0.08), (0, 0, 1.9), 0.014, M['chrome'], p)
    for k in range(5):
        a = k * 2 * math.pi / 5
        tube(f'{nom}_pied{k}', (0, 0, 0.08), (0.24 * math.cos(a), 0.24 * math.sin(a), 0.05), 0.012, M['chrome'], p)
        roue(f'{nom}_roue{k}', (0.24 * math.cos(a), 0.24 * math.sin(a), 0.035), p, 0.03)
    tube(nom + '_crochet', (-0.12, 0, 1.88), (0.12, 0, 1.88), 0.008, M['chrome'], p)
    sphere(nom + '_poche', 0.07, (0.1, 0, 1.72), M['poche'], p, (0.8, 0.35, 1.4))
    tube(nom + '_tubulure', (0.1, 0, 1.6), (0.05, -0.25, 1.0), 0.004, M['poche'], p)
    return p


def creature_roue(nom='Creature_Roue', echo=False):
    r = vide(nom)
    segs, t, os_ = squelette(h=1.0, voute=0.75, epaules=0.23, bras=1.15, maigre=0.9, cou=0.6 if echo else 0)
    c = corps(nom + '_corps', segs, r, M['peau'], seed=3 if echo else 1)
    tt = tete(nom + '_tete', t, r, M['peau'], (0.8, 1.15, 1.2))
    ye = yeux(r, t, 0.04, 0.016, 0.13)
    # la mâchoire pend
    ma = sphere(nom + '_machoire', 0.06, t + Vector((0, -0.09, -0.11)), M['peau'], r, (0.9, 0.8, 1.4))
    if not echo:
        pied_perfusion(nom + '_perf', r, (0.35, -0.38, 0))
    court = nom.split('_')[1]
    arm = rigger(r, court, os_, [(c, 'auto'), (tt, 'tete'), (ma, 'tete')] + [(e, 'tete') for e in ye])
    marche(arm, court, pas=0.4, genou=0.7, bras=0.15, boite=0.0 if echo else 0.55, tronc=0.12)
    attente(arm, court, 0.3 if echo else 0)
    return r


def creature_bip():
    r = vide('Creature_Bip')
    segs, t, os_ = squelette(h=1.12, voute=0.15, epaules=0.22, bras=1.25, maigre=0.75)
    segs = segs[:3] + segs[4:]  # pas de tête : un moniteur
    c = corps('Bip_corps', segs, r, M['peau'], seed=5)
    ecr = vide('Bip_moniteur', r, t + Vector((0, 0.02, 0.06)))
    pieces = [
        boite('Bip_boitier', (0.32, 0.26, 0.26), (0, 0.03, 0), M['plastique'], ecr),
        boite('Bip_ecran', (0.25, 0.01, 0.19), (0, -0.105, 0.01), M['ecran'], ecr),
        tube('Bip_cable', (0, 0.15, -0.05), (0.05, 0.3, -0.7), 0.012, M['noir'], ecr),
    ]
    # deux points verts : ses « yeux »
    pieces += [sphere(f'Oeil{"G" if sx < 0 else "D"}', 0.014, (sx * 0.05, -0.115, 0.04), M['oeil'], ecr, segs=8) for sx in (-1, 1)]
    bpy.context.view_layer.update()
    arm = rigger(r, 'Bip', os_, [(c, 'auto')] + [(p, 'tete') for p in pieces])
    marche(arm, 'Bip', pas=0.55, genou=0.35, bras=0.05, tronc=0.02, images=30)
    attente(arm, 'Bip', 0.15)
    return r


def creature_toux():
    r = vide('Creature_Toux')
    segs, t, os_ = squelette(h=0.82, voute=1.0, epaules=0.2, bras=1.0, maigre=1.05, tete=0.9)
    c = corps('Toux_corps', segs, r, M['peau_toux'], seed=9)
    tt = tete('Toux_tete', t, r, M['peau_toux'], (0.95, 1.05, 1.1), 0.11)
    ye = yeux(r, t, 0.04, 0.014, 0.1)
    # masque chirurgical
    mq = sphere('Toux_masque', 0.075, t + Vector((0, -0.085, -0.04)), M['masque'], r, (1.1, 0.55, 0.8))
    # blouse d'hôpital : un cône ouvert sur les épaules
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=20, radius1=0.36, radius2=0.18, depth=0.85)
    for v in bm.verts:
        v.co.x += noise.noise(v.co * 5) * 0.03
        v.co.y += noise.noise(v.co * 5 + Vector((3, 0, 0))) * 0.03
    col = bm.loops.layers.color.new('Col')
    for f in bm.faces:
        for l in f.loops:
            k = 0.5 + 0.5 * (noise.noise(l.vert.co * 4) * 0.5 + 0.5)
            l[col] = (k, k, k * 0.95, 1)
    bl = depuis_bm('Toux_blouse', bm, M['blouse'], r)
    bl.location = (0, -0.25, 1.0)
    bl.rotation_euler = (-0.45, 0, 0)
    lisse(bl)
    bpy.context.view_layer.update()
    arm = rigger(r, 'Toux', os_, [(c, 'auto'), (tt, 'tete'), (mq, 'tete'), (bl, ['bassin', 'poitrine', 'cou'])] + [(e, 'tete') for e in ye])
    marche(arm, 'Toux', pas=0.25, genou=0.5, bras=0.1, tronc=0.08, images=20)
    attente(arm, 'Toux', 0)
    return r


# ---------------------------------------------------------------- mobilier
def brancard():
    r = vide('Brancard')
    boite('Br_plateau', (0.62, 1.9, 0.06), (0, 0, 0.82), M['metal_peint'], r, biseau=0.01)
    boite('Br_matelas', (0.58, 1.82, 0.08), (0, 0, 0.89), M['matelas'], r, biseau=0.03)
    boite('Br_drap', (0.6, 1.0, 0.03), (0.02, 0.35, 0.945), M['drap'], r, rot=(0, 0.05, 0.04), biseau=0.01)
    for sx in (-1, 1):
        tube(f'Br_rail{sx}', (sx * 0.33, -0.85, 1.0), (sx * 0.33, 0.85, 1.0), 0.012, M['chrome'], r)
        for sy in (-1, 1):
            tube(f'Br_pied{sx}{sy}', (sx * 0.26, sy * 0.8, 0.8), (sx * 0.26, sy * 0.8, 0.12), 0.02, M['chrome'], r)
            roue(f'Br_roue{sx}{sy}', (sx * 0.26, sy * 0.8, 0.06), r, 0.06)
    tube('Br_traverse', (-0.26, 0, 0.3), (0.26, 0, 0.3), 0.015, M['chrome'], r)
    return r


def fauteuil():
    r = vide('Fauteuil')
    boite('Fa_assise', (0.46, 0.44, 0.04), (0, 0, 0.5), M['noir'], r, biseau=0.01)
    boite('Fa_dossier', (0.46, 0.04, 0.42), (0, 0.22, 0.75), M['noir'], r, rot=(0.12, 0, 0), biseau=0.01)
    for sx in (-1, 1):
        g = cyl(f'Fa_grande{sx}', 0.3, 0.03, (sx * 0.28, 0.08, 0.3), M['caoutchouc'], r, rot=(0, math.pi / 2, 0), segs=24)
        cyl(f'Fa_cercle{sx}', 0.27, 0.01, (sx * 0.3, 0.08, 0.3), M['chrome'], r, rot=(0, math.pi / 2, 0), segs=24)
        roue(f'Fa_petite{sx}', (sx * 0.2, -0.28, 0.06), r, 0.06)
        tube(f'Fa_cadre{sx}', (sx * 0.24, 0.22, 0.98), (sx * 0.24, 0.22, 0.3), 0.012, M['chrome'], r)
        tube(f'Fa_bras{sx}', (sx * 0.24, 0.2, 0.68), (sx * 0.24, -0.15, 0.68), 0.012, M['chrome'], r)
        tube(f'Fa_repose{sx}', (sx * 0.18, -0.2, 0.48), (sx * 0.18, -0.34, 0.12), 0.012, M['chrome'], r)
        tube(f'Fa_poignee{sx}', (sx * 0.24, 0.22, 0.98), (sx * 0.24, 0.34, 0.98), 0.018, M['caoutchouc'], r)
    return r


def lit():
    r = vide('Lit')
    boite('Li_cadre', (0.95, 2.05, 0.12), (0, 0, 0.5), M['metal_peint'], r, biseau=0.01)
    boite('Li_matelas', (0.9, 1.95, 0.16), (0, 0, 0.64), M['matelas'], r, biseau=0.04)
    boite('Li_drap', (0.96, 1.2, 0.05), (0, 0.3, 0.73), M['drap'], r, rot=(0, 0.03, 0.02), biseau=0.02)
    boite('Li_oreiller', (0.6, 0.3, 0.1), (0, -0.82, 0.77), M['drap'], r, biseau=0.04)
    for sy, h in ((-1, 1.05), (1, 0.85)):
        boite(f'Li_tete{sy}', (0.95, 0.04, h - 0.3), (0, sy * 1.02, 0.3 + (h - 0.3) / 2), M['plastique'], r, biseau=0.02)
    for sx in (-1, 1):
        for sy in (-1, 1):
            tube(f'Li_pied{sx}{sy}', (sx * 0.42, sy * 0.95, 0.45), (sx * 0.42, sy * 0.95, 0.1), 0.025, M['chrome'], r)
            roue(f'Li_roue{sx}{sy}', (sx * 0.42, sy * 0.95, 0.06), r, 0.06)
    return r


def chariot():
    """Le chariot de la pharmacie, renversé sur le flanc, des boîtes tout autour."""
    r = vide('Chariot')
    c = vide('Ch_corps', r, (0, 0, 0.32))
    c.rotation_euler = (0, math.pi / 2 - 0.08, 0.2)
    boite('Ch_caisse', (0.9, 0.55, 0.6), (0, 0, 0), M['metal_peint'], c, biseau=0.015)
    for k in range(3):
        boite(f'Ch_tiroir{k}', (0.84, 0.02, 0.16), (0, -0.28, -0.18 + k * 0.19), M['blanc'], c, biseau=0.005)
        tube(f'Ch_poignee{k}', (-0.2, -0.3, -0.18 + k * 0.19), (0.2, -0.3, -0.18 + k * 0.19), 0.008, M['chrome'], c)
    for sx in (-1, 1):
        for sy in (-1, 1):
            roue(f'Ch_roue{sx}{sy}', (sx * 0.4, sy * 0.22, -0.36), c, 0.05)
    for k in range(9):
        boite(f'Ch_boite{k}', (0.12, 0.08, 0.05), (random.uniform(-0.3, 0.6), random.uniform(-0.6, 0.6), 0.025), M['blanc'] if k % 3 else M['carton'], r,
              rot=(0, 0, random.uniform(0, 3)))
    return r


def chaises():
    r = vide('Chaises')
    for k in range(3):
        x = (k - 1) * 0.52
        boite(f'Cs_assise{k}', (0.46, 0.44, 0.05), (x, 0, 0.45), M['orange'] if k != 1 else M['noir'], r, biseau=0.02)
        boite(f'Cs_dos{k}', (0.46, 0.05, 0.42), (x, 0.22, 0.72), M['orange'] if k != 1 else M['noir'], r, rot=(0.1, 0, 0), biseau=0.02)
    tube('Cs_poutre', (-0.8, 0.02, 0.35), (0.8, 0.02, 0.35), 0.02, M['chrome'], r)
    for x in (-0.65, 0.65):
        tube(f'Cs_pied{x}', (x, 0.02, 0.35), (x, -0.15, 0.0), 0.018, M['chrome'], r)
        tube(f'Cs_pied2{x}', (x, 0.02, 0.35), (x, 0.2, 0.0), 0.018, M['chrome'], r)
    return r


def neon():
    r = vide('Neon')
    boite('Ne_boitier', (1.25, 0.24, 0.05), (0, 0, 0), M['metal_peint'], r, biseau=0.01)
    for sy in (-0.06, 0.06):
        t = cyl(f'Ne_tube{sy}', 0.016, 1.15, (0, sy, -0.035), M['neon'], r, rot=(0, math.pi / 2, 0), segs=10)
        t.name = 'Neon_tube' if sy < 0 else 'Neon_tube2'
    return r


def fusee():
    r = vide('Fusee')
    cyl('Fu_corps', 0.03, 0.34, (0, 0, 0), M['rouge'], r, rot=(0, math.pi / 2, 0), segs=12)
    cyl('Fu_capuchon', 0.032, 0.06, (-0.2, 0, 0), M['noir'], r, rot=(0, math.pi / 2, 0), segs=12)
    sphere('Fu_bout', 0.028, (0.18, 0, 0), M['flamme'], r, segs=10)
    return r


def gelule():
    r = vide('Gelule')
    for k, m in ((-1, M['orange']), (1, M['blanc'])):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.06)
        for v in bm.verts:
            if v.co.x * k < 0:
                v.co.x = 0
            v.co.x += k * 0.07 if v.co.x * k > 0 else 0
        o = depuis_bm('Ge_' + ('a' if k < 0 else 'b'), bm, m, r)
        lisse(o)
    return r


def talkie():
    r = vide('Talkie')
    boite('Ta_corps', (0.09, 0.05, 0.2), (0, 0, 0.1), M['noir'], r, biseau=0.01)
    tube('Ta_antenne', (0.028, 0, 0.2), (0.028, 0, 0.36), 0.008, M['caoutchouc'], r)
    boite('Ta_grille', (0.06, 0.005, 0.07), (0, -0.026, 0.07), M['metal_peint'], r)
    sphere('Talkie_led', 0.009, (-0.028, -0.026, 0.17), M['led_bleue'], r, segs=8)
    cyl('Ta_bouton', 0.012, 0.02, (0.02, 0, 0.21), M['metal_peint'], r, segs=10)
    return r


def porte_morgue():
    r = vide('PorteMorgue')
    for sx in (-1, 1):
        battant = boite(f'Pm_battant{sx}', (1.2, 0.07, 2.35), (sx * 0.61, 0, 1.18), M['porte'], r, biseau=0.01)
        cyl(f'Pm_hublot{sx}', 0.17, 0.08, (sx * 0.61, 0, 1.6), M['hublot'], r, rot=(math.pi / 2, 0, 0), segs=20)
        cyl(f'Pm_cerclage{sx}', 0.19, 0.075, (sx * 0.61, 0, 1.6), M['chrome'], r, rot=(math.pi / 2, 0, 0), segs=20)
        boite(f'Pm_plaque{sx}', (0.6, 0.075, 0.3), (sx * 0.61, 0, 0.18), M['chrome'], r)
    return r


def sortie():
    r = vide('Sortie')
    boite('So_boitier', (0.62, 0.1, 0.22), (0, 0, 0), M['blanc'], r, biseau=0.01)
    boite('So_face', (0.54, 0.005, 0.15), (0, -0.051, 0), M['sortie'], r)
    boite('So_face2', (0.54, 0.005, 0.15), (0, 0.051, 0), M['sortie'], r)
    return r


def bonus():
    # casquette de coopérative
    r = vide('Bonus1')
    sphere('Bo_calotte', 0.1, (0, 0, 0), M['vert'], r, (1, 1.05, 0.75), 16)
    boite('Bo_visiere', (0.16, 0.12, 0.012), (0, -0.13, -0.01), M['vert'], r, rot=(0.15, 0, 0), biseau=0.005)
    boite('Bo_patch', (0.08, 0.005, 0.04), (0, -0.098, 0.03), M['creme'], r, rot=(0.3, 0, 0))
    # radio météo à manivelle
    r = vide('Bonus2')
    boite('Ra_corps', (0.24, 0.08, 0.14), (0, 0, 0), M['rouge'], r, biseau=0.015)
    cyl('Ra_hp', 0.045, 0.01, (-0.05, -0.04, 0), M['noir'], r, rot=(math.pi / 2, 0, 0), segs=16)
    tube('Ra_antenne', (0.09, 0, 0.07), (0.12, 0, 0.32), 0.005, M['chrome'], r)
    tube('Ra_manivelle', (0.12, 0, 0), (0.15, 0.03, -0.06), 0.01, M['noir'], r)
    # thermos
    r = vide('Bonus3')
    cyl('Th_corps', 0.05, 0.28, (0, 0, 0), M['vert'], r, segs=16)
    cyl('Th_bouchon', 0.052, 0.07, (0, 0, 0.17), M['metal_peint'], r, segs=16)
    # clés de pick-up
    r = vide('Bonus4')
    cyl('Cl_anneau', 0.035, 0.006, (0, 0, 0), M['laiton'], r, rot=(math.pi / 2, 0, 0), segs=16)
    for k in range(2):
        boite(f'Cl_cle{k}', (0.018, 0.004, 0.09), (0.02 * k, 0, -0.07), M['chrome'], r, rot=(0, 0.25 * k, 0))
        boite(f'Cl_tete{k}', (0.035, 0.008, 0.03), (0.02 * k, 0, -0.01), M['noir'], r)
    # bracelet de naissance
    r = vide('Bonus5')
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=24, radius1=0.04, radius2=0.04, depth=0.015)
    o = depuis_bm('Bc_bande', bm, M['rose'], r)
    sol = o.modifiers.new('ep', 'SOLIDIFY')
    sol.thickness = 0.004
    boite('Bc_carte', (0.03, 0.008, 0.012), (0, -0.044, 0), M['blanc'], r)


# ---------------------------------------------------------------- décor mural (dos contre le mur en y = 0, face vers -Y)
M['bois'] = mat('BoisPorte', (0.42, 0.30, 0.20), 0, 0.55)
M['cadre'] = mat('Cadre', (0.55, 0.56, 0.55), 0.7, 0.35)
M['extincteur'] = mat('Extincteur', (0.55, 0.03, 0.02), 0.2, 0.3)
M['radiateur'] = mat('Radiateur', (0.75, 0.74, 0.70), 0.3, 0.45)
M['grille'] = mat('Grille', (0.6, 0.6, 0.58), 0.5, 0.5)
M['verre'] = mat('Verre', (0.05, 0.07, 0.08), 0.0, 0.05)


def porte_chambre():
    r = vide('PorteChambre')
    boite('Pc_cadre_h', (1.12, 0.1, 0.06), (0, -0.02, 2.13), M['cadre'], r)
    for sx in (-1, 1):
        boite(f'Pc_cadre{sx}', (0.06, 0.1, 2.16), (sx * 0.53, -0.02, 1.08), M['cadre'], r)
    boite('Pc_battant', (1.0, 0.045, 2.08), (0, -0.03, 1.05), M['bois'], r, biseau=0.006)
    boite('Pc_vitre', (0.16, 0.05, 0.7), (0.22, -0.03, 1.45), M['verre'], r)
    boite('Pc_plaque', (0.2, 0.06, 0.3), (-0.32, -0.035, 1.1), M['chrome'], r)
    boite('Pc_garde', (1.0, 0.05, 0.25), (0, -0.035, 0.14), M['chrome'], r)
    tube('Pc_poignee', (-0.38, -0.08, 1.02), (-0.24, -0.08, 1.02), 0.012, M['chrome'], r)
    boite('Pc_numero', (0.18, 0.012, 0.1), (0, -0.02, 2.28), M['blanc'], r)
    return r


def extincteur():
    r = vide('Extincteur')
    boite('Ex_support', (0.12, 0.03, 0.2), (0, -0.015, 1.15), M['metal_peint'], r)
    cyl('Ex_corps', 0.075, 0.5, (0, -0.1, 1.0), M['extincteur'], r, segs=20)
    sphere('Ex_dome', 0.075, (0, -0.1, 1.25), M['extincteur'], r, (1, 1, 0.5), 16)
    cyl('Ex_tete', 0.025, 0.08, (0, -0.1, 1.31), M['noir'], r, segs=12)
    tube('Ex_tuyau', (0.02, -0.12, 1.33), (0.09, -0.16, 0.95), 0.012, M['noir'], r)
    boite('Ex_poignee', (0.12, 0.02, 0.015), (0, -0.1, 1.36), M['metal_peint'], r)
    return r


def horloge():
    r = vide('Horloge')
    cyl('Ho_boitier', 0.17, 0.05, (0, -0.025, 2.2), M['plastique'], r, rot=(math.pi / 2, 0, 0), segs=32)
    cyl('Ho_cadran', 0.155, 0.01, (0, -0.052, 2.2), M['blanc'], r, rot=(math.pi / 2, 0, 0), segs=32)
    for k in range(12):
        a = k * math.pi / 6
        boite(f'Ho_trait{k}', (0.008, 0.004, 0.025), (0.13 * math.sin(a), -0.058, 2.2 + 0.13 * math.cos(a)), M['noir'], r, rot=(0, -a, 0))
    boite('Ho_heures', (0.012, 0.004, 0.08), (0.02, -0.06, 2.22), M['noir'], r, rot=(0, -0.6, 0))
    boite('Ho_minutes', (0.008, 0.004, 0.12), (-0.03, -0.062, 2.17), M['noir'], r, rot=(0, -3.7, 0))
    return r


def radiateur():
    r = vide('Radiateur')
    for k in range(14):
        boite(f'Ra_elem{k}', (0.05, 0.08, 0.6), (-0.36 + k * 0.055, -0.06, 0.45), M['radiateur'], r, biseau=0.01)
    tube('Ra_tuyau', (-0.42, -0.06, 0.2), (0.42, -0.06, 0.2), 0.015, M['radiateur'], r)
    return r


def distributeur():
    r = vide('Distributeur')
    boite('Di_boite', (0.12, 0.1, 0.25), (0, -0.05, 1.25), M['blanc'], r, biseau=0.01)
    boite('Di_bouton', (0.07, 0.02, 0.05), (0, -0.105, 1.2), M['metal_peint'], r)
    boite('Di_fenetre', (0.06, 0.005, 0.06), (0, -0.101, 1.3), M['verre'], r)
    return r


def panneau():
    r = vide('Panneau')
    boite('Pa_plaque', (0.7, 0.02, 0.2), (0, -0.01, 1.85), M['blanc'], r)
    return r


def poubelle():
    r = vide('Poubelle')
    cyl('Po_corps', 0.15, 0.45, (0, -0.2, 0.225), M['metal_peint'], r, segs=20, r2=0.16)
    cyl('Po_couvercle', 0.162, 0.03, (0, -0.2, 0.46), M['chrome'], r, segs=20)
    boite('Po_pedale', (0.1, 0.06, 0.015), (0, -0.37, 0.03), M['noir'], r)
    return r


def grille():
    r = vide('Grille')
    boite('Gr_cadre', (0.6, 0.6, 0.02), (0, 0, 0), M['grille'], r)
    for k in range(9):
        boite(f'Gr_lame{k}', (0.54, 0.02, 0.025), (0, -0.24 + k * 0.06, -0.015), M['noir'], r, rot=(0.6, 0, 0))
    return r


# ---------------------------------------------------------------- les Draps et le Disjoncteur (v4)
M['linge'] = mat('Linge', (0.62, 0.62, 0.58), 0, 0.95, vcol=True)
M['tableau'] = mat('Tableau', (0.22, 0.23, 0.22), 0.5, 0.45)
M['voyant'] = mat('Voyant', (1.0, 0.35, 0.05), 0, 0.4, (1.0, 0.3, 0.05), 5)
M['cable'] = mat('Cable', (0.03, 0.03, 0.03), 0, 0.5)
M['cuivre'] = mat('Cuivre', (0.72, 0.42, 0.25), 1, 0.35)


def tissu(nom, taille, coupes, hauteur, collisions, images=70, rigidite=12, masse=0.25):
    """Un drap simulé (tissu de Blender) qui tombe sur des objets de collision, figé à la dernière image."""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=coupes, y_segments=coupes, size=taille / 2)
    me = bpy.data.meshes.new(nom)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(nom, me)
    scene.collection.objects.link(o)
    o.location = (0, 0, hauteur)
    for c in collisions:
        c.modifiers.new('collision', 'COLLISION')
        c.collision.thickness_outer = 0.015
        c.collision.cloth_friction = 8
    cl = o.modifiers.new('tissu', 'CLOTH')
    st = cl.settings
    st.quality = 12
    st.mass = masse
    st.tension_stiffness = st.compression_stiffness = rigidite
    st.bending_stiffness = 0.15
    st.air_damping = 1.5
    cl.collision_settings.distance_min = 0.015
    # le tissu se touche lui-même : sans ça, des plis se superposent et scintillent
    cl.collision_settings.use_self_collision = True
    cl.collision_settings.self_distance_min = 0.012
    cl.point_cache.frame_start = 1
    cl.point_cache.frame_end = images
    scene.frame_start, scene.frame_end = 1, images
    for f in range(1, images + 1):
        scene.frame_set(f)
    deps = bpy.context.evaluated_depsgraph_get()
    final = bpy.data.meshes.new_from_object(o.evaluated_get(deps))
    final.transform(o.matrix_world)  # le tissu est simulé dans son propre repère : on le remet à sa vraie hauteur
    bpy.data.objects.remove(o)
    obj = bpy.data.objects.new(nom, final)
    scene.collection.objects.link(obj)
    scene.frame_set(1)
    return obj


def drap():
    """Un vrai drap d'hôpital tombé sur une silhouette voûtée (simulation de tissu), deux trous pour les yeux."""
    r = vide('Drap')
    segs, t, _ = squelette(h=0.95, voute=0.55, epaules=0.24, bras=0.9, maigre=1.2)
    fig = corps('Drap_figure', segs, None, M['noir'], bosses=0.0)
    bpy.context.view_layer.update()
    sol = boite('Drap_sol', (6, 6, 1.0), (0, 0, -0.5), M['noir'], None)
    toile = tissu('Drap_toile', 2.6, 46, t.z + 0.35, [fig, sol], images=80)
    # deux trous face aux yeux
    bm = bmesh.new()
    bm.from_mesh(toile.data)
    yeux_pos = [t + Vector((sx * 0.055, -0.13, 0.0)) for sx in (-1, 1)]
    trous = [f for f in bm.faces if any((f.calc_center_median() - e).length < 0.035 for e in yeux_pos)]
    bmesh.ops.delete(bm, geom=trous, context='FACES')
    col = bm.loops.layers.color.new('Col')
    for f in bm.faces:
        for l in f.loops:
            z = l.vert.co.z
            k = 0.55 + 0.45 * min(1, z / 1.8) + 0.08 * noise.noise(l.vert.co * 7)
            l[col] = (k, k * 0.97, k * 0.9, 1)
    bm.to_mesh(toile.data)
    bm.free()
    toile.data.materials.append(M['linge'])
    toile.parent = r
    so = toile.modifiers.new('epaisseur', 'SOLIDIFY')
    so.thickness = 0.01
    lisse(toile)
    for o in (fig, sol):
        bpy.data.objects.remove(o)
    for sx in (-1, 1):
        sphere(f'Oeil{"G" if sx < 0 else "D"}', 0.014, t + Vector((sx * 0.055, -0.08, 0.0)), M['oeil'], r, segs=8)
    return r


def tas_linge():
    """Un tas de draps sales par terre (deux draps simulés tombés sur un panier renversé)."""
    r = vide('TasLinge')
    base = boite('Tl_base', (0.55, 0.45, 0.28), (0, 0, 0.14), M['noir'], None, rot=(0, 0, 0.3))
    sol = boite('Tl_sol', (6, 6, 1.0), (0, 0, -0.5), M['noir'], None)
    bpy.context.view_layer.update()
    poses = []
    for k, (taille, h) in enumerate(((1.7, 0.9), (1.3, 1.4))):
        # le second drap tombe sur le premier (sinon ils se traversent et scintillent)
        t = tissu(f'Tl_drap{k}', taille, 34, h, [base, sol] + poses, images=60, rigidite=8, masse=0.35)
        poses.append(t)
        t.data.materials.append(M['linge'])
        bm = bmesh.new()
        bm.from_mesh(t.data)
        col = bm.loops.layers.color.new('Col')
        for f in bm.faces:
            for l in f.loops:
                kk = 0.5 + 0.3 * (noise.noise(l.vert.co * 5) * 0.5 + 0.5)
                l[col] = (kk, kk * 0.96, kk * 0.88, 1)
        bm.to_mesh(t.data)
        bm.free()
        t.parent = r
        lisse(t)
    for o in (base, sol):
        bpy.data.objects.remove(o)
    return r


def disjoncteur():
    """Le Disjoncteur : un torse d'armoire électrique qui flotte, des bras trop longs, des câbles à la place des jambes."""
    r = vide('Disjoncteur')
    boite('Dj_armoire', (0.7, 0.42, 1.05), (0, 0, 1.75), M['tableau'], r, biseau=0.03)
    boite('Dj_porte', (0.6, 0.02, 0.92), (0, -0.215, 1.75), M['metal_peint'], r, rot=(0, 0, -0.35))
    for i in range(4):
        for j in range(5):
            boite(f'Dj_inter{i}{j}', (0.06, 0.05, 0.11), (-0.22 + i * 0.15, -0.2, 2.1 - j * 0.17), M['noir'], r)
            if (i * 5 + j) % 3 == 0:
                sphere(f'Dj_voyant{i}{j}', 0.018, (-0.22 + i * 0.15, -0.23, 2.15 - j * 0.17), M['voyant'], r, segs=8)
    # tête : une cage de lampe de chantier, deux voyants pour yeux
    cyl('Dj_cou', 0.06, 0.25, (0, -0.02, 2.38), M['cuivre'], r, segs=10)
    # tête : la cage d'une baladeuse de chantier, une ampoule qui grésille dedans
    for k, z in enumerate((2.45, 2.62, 2.79)):
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, segments=16, radius=0.19 if k == 1 else 0.15)
        cerc = depuis_bm(f'Dj_anneau{k}', bm, M['cable'], r)
        cerc.location = (0, -0.06, z)
        sk = cerc.modifiers.new('fil', 'SKIN')
        for v in cerc.data.skin_vertices[0].data:
            v.radius = (0.012, 0.012)
    for k in range(8):
        a_ = k * math.pi / 4
        tube(f'Dj_barreau{k}', (0.15 * math.cos(a_), -0.06 + 0.15 * math.sin(a_), 2.45), (0.19 * math.cos(a_), -0.06 + 0.19 * math.sin(a_), 2.62), 0.01, M['cable'], r)
        tube(f'Dj_barreau{k}b', (0.19 * math.cos(a_), -0.06 + 0.19 * math.sin(a_), 2.62), (0.15 * math.cos(a_), -0.06 + 0.15 * math.sin(a_), 2.79), 0.01, M['cable'], r)
    sphere('Dj_ampoule', 0.08, (0, -0.06, 2.6), M['voyant'], r, (1, 1, 1.3), 14)
    for sx in (-1, 1):
        sphere(f'Oeil{"G" if sx < 0 else "D"}', 0.035, (sx * 0.08, -0.23, 2.64), M['oeil'], r, segs=10)
    # bras : câbles gainés, mains en griffes de cuivre
    for sx in (-1, 1):
        epaule = Vector((sx * 0.42, 0, 2.15))
        coude = Vector((sx * 0.62, -0.25, 1.45))
        poignet = Vector((sx * 0.55, -0.45, 0.75))
        tube(f'Dj_bras{sx}', epaule, coude, 0.05, M['cable'], r)
        tube(f'Dj_avbras{sx}', coude, poignet, 0.04, M['cable'], r)
        for k in range(4):
            a = (k - 1.5) * 0.35
            tube(f'Dj_griffe{sx}{k}', poignet, poignet + Vector((sx * 0.05 + math.sin(a) * 0.08, -0.12, -0.28)), 0.012, M['cuivre'], r)
    # câbles qui pendent sous l'armoire
    for k in range(9):
        a = k * 2 * math.pi / 9
        dep = Vector((math.cos(a) * 0.25, math.sin(a) * 0.15, 1.22))
        mil = dep + Vector((math.cos(a) * 0.15, math.sin(a) * 0.1, -0.5))
        fin = mil + Vector((math.cos(a * 2) * 0.1, 0.1, -0.45 - (k % 3) * 0.12))
        tube(f'Dj_cable{k}a', dep, mil, 0.025, M['cable'], r)
        tube(f'Dj_cable{k}b', mil, fin, 0.02, M['cable'], r)
        sphere(f'Dj_cosse{k}', 0.03, fin, M['cuivre'], r, segs=6)
    return r


def rideau():
    """Le rideau métallique de la pharmacie (lames, coffre, barre basse, cadenas)."""
    r = vide('Rideau')
    M['rideau'] = M.get('rideau') or mat('RideauMetal', (0.42, 0.43, 0.42), 0.8, 0.45)
    for k in range(26):
        boite(f'Ri_lame{k}', (2.4, 0.05, 0.085), (0, 0, 0.12 + k * 0.088), M['rideau'], r, biseau=0.008)
    boite('Ri_bas', (2.42, 0.07, 0.08), (0, 0, 0.05), M['metal_peint'], r)
    boite('Ri_coffre', (2.5, 0.3, 0.32), (0, 0.06, 2.6), M['metal_peint'], r, biseau=0.01)
    for sx in (-1, 1):
        boite(f'Ri_rail{sx}', (0.06, 0.1, 2.42), (sx * 1.22, 0, 1.21), M['metal_peint'], r)
    boite('Ri_cadenas', (0.07, 0.04, 0.09), (0.5, -0.06, 0.1), M['laiton'], r, biseau=0.01)
    return r


def ascenseur():
    """L'ascenseur de service : portes inox coulissantes, cadre, bouton d'appel, voyant d'étage."""
    r = vide('Ascenseur')
    M['inox'] = M.get('inox') or mat('Inox', (0.7, 0.7, 0.72), 1.0, 0.28)
    M['led_verte'] = M.get('led_verte') or mat('LedVerte', (0.2, 1, 0.4), 0, 0.3, (0.2, 1, 0.4), 6)
    boite('Asc_cadre_h', (1.5, 0.12, 0.14), (0, -0.02, 2.2), M['inox'], r)
    for sx in (-1, 1):
        boite(f'Asc_cadre{sx}', (0.1, 0.11, 2.12), (sx * 0.7, -0.02, 1.06), M['inox'], r)
        boite(f'Asc_porte{"G" if sx < 0 else "D"}', (0.64, 0.04, 2.12), (sx * 0.325, -0.01, 1.06), M['inox'], r)
    boite('Asc_panneau', (0.14, 0.03, 0.3), (0.95, -0.02, 1.15), M['inox'], r)
    sphere('Asc_bouton', 0.025, (0.95, -0.045, 1.2), M['led_verte'], r, (1, 0.5, 1), 10)
    boite('Asc_indic', (0.3, 0.02, 0.1), (0, -0.04, 2.4), M['noir'], r)
    boite('Asc_fleche', (0.08, 0.01, 0.05), (0, -0.052, 2.4), M['led_verte'], r)
    return r


def gyrophare():
    """Un gyrophare d'alarme, fixé au mur."""
    r = vide('Gyrophare')
    M['gyro'] = M.get('gyro') or mat('Gyro', (0.8, 0.05, 0.02), 0, 0.2, (1, 0.05, 0.02), 3)
    boite('Gy_socle', (0.14, 0.06, 0.08), (0, -0.03, 2.55), M['noir'], r)
    sphere('Gy_dome', 0.065, (0, -0.075, 2.6), M['gyro'], r, (1, 1, 1.2), 14)
    return r


rideau()
ascenseur()
gyrophare()
tas_linge()
drap()
disjoncteur()
porte_chambre()
extincteur()
horloge()
radiateur()
distributeur()
panneau()
poubelle()
grille()
creature_roue()
creature_roue('Creature_Echo', echo=True)
creature_bip()
creature_toux()
brancard()
fauteuil()
lit()
chariot()
chaises()
neon()
fusee()
gelule()
talkie()
porte_morgue()
sortie()
bonus()

# ranger les racines côte à côte pour l'aperçu dans Blender (le jeu les replace)
racines = [o for o in scene.objects if o.parent is None]
for i, o in enumerate(racines):
    o.location.x += (i % 6) * 2.5
    o.location.y += (i // 6) * 2.5
print('OBJETS', [o.name for o in racines])

bpy.ops.export_scene.gltf(filepath=fichier, export_format='GLB', use_selection=False, export_apply=True, export_yup=True,
                          export_animations=True, export_animation_mode='NLA_TRACKS', export_skins=True)
print('EXPORT OK', fichier)
