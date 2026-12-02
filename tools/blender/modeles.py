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
    'peau': mat('Peau', (0.30, 0.29, 0.27), 0, 0.75, vcol=True),
    'peau_toux': mat('PeauToux', (0.36, 0.33, 0.30), 0, 0.8, vcol=True),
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
    mb.resolution = 0.035
    mb.render_resolution = 0.035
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
    d.ratio = 0.35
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
        for k in range(4):  # doigts trop longs
            dx = (k - 1.5) * 0.018
            segs.append((main, main + Vector((sx * 0.01 + dx, -0.02 - 0.01 * k, -0.16 - 0.03 * (k % 2))), 0.011, 0.006))
        hanche = bassin + Vector((sx * 0.1, 0, -0.02))
        genou = hanche + Vector((sx * 0.02, -0.05, -0.46 * s * jambes))
        cheville = genou + Vector((sx * 0.01, 0.06, -0.42 * s * jambes))
        pied = cheville + Vector((0, -0.16, -0.04))
        segs += [(bassin, hanche, 0.08 * m, 0.07 * m), (hanche, genou, 0.065 * m, 0.04), (genou, cheville, 0.04, 0.03), (cheville, pied, 0.03, 0.025)]
    # côtes qui saillent
    for k in range(4):
        z = poitrine.z - 0.06 - k * 0.07
        y = poitrine.y + 0.02 * voute
        for sx in (-1, 1):
            segs.append((Vector((0, y - 0.08 * m, z)), Vector((sx * 0.12 * m, y - 0.04, z - 0.03)), 0.018, 0.016))
    return segs, tete_c


def yeux(parent, tete, ecart=0.045, r=0.017, avance=0.12):
    for sx in (-1, 1):
        sphere(f'Oeil{"G" if sx < 0 else "D"}', r, tete + Vector((sx * ecart, -avance, 0.01)), M['oeil'], parent, segs=8)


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
    segs, t = squelette(h=1.0, voute=0.75, epaules=0.23, bras=1.15, maigre=0.9, cou=0.6 if echo else 0)
    corps(nom + '_corps', segs, r, M['peau'], seed=3 if echo else 1)
    tete(nom + '_tete', t, r, M['peau'], (0.8, 1.15, 1.2))
    yeux(r, t, 0.04, 0.016, 0.13)
    # la mâchoire pend
    sphere(nom + '_machoire', 0.06, t + Vector((0, -0.09, -0.11)), M['peau'], r, (0.9, 0.8, 1.4))
    if not echo:
        pied_perfusion(nom + '_perf', r, (0.35, -0.38, 0))
    return r


def creature_bip():
    r = vide('Creature_Bip')
    segs, t = squelette(h=1.12, voute=0.15, epaules=0.22, bras=1.25, maigre=0.75)
    segs = segs[:3] + segs[4:]  # pas de tête : un moniteur
    corps('Bip_corps', segs, r, M['peau'], seed=5)
    ecr = vide('Bip_moniteur', r, t + Vector((0, 0.02, 0.06)))
    boite('Bip_boitier', (0.32, 0.26, 0.26), (0, 0.03, 0), M['plastique'], ecr, biseau=0.02)
    boite('Bip_ecran', (0.25, 0.01, 0.19), (0, -0.105, 0.01), M['ecran'], ecr)
    tube('Bip_cable', (0, 0.15, -0.05), (0.05, 0.3, -0.7), 0.012, M['noir'], ecr)
    # deux points verts : ses « yeux »
    for sx in (-1, 1):
        sphere(f'Oeil{"G" if sx < 0 else "D"}', 0.014, (sx * 0.05, -0.115, 0.04), M['oeil'], ecr, segs=8)
    return r


def creature_toux():
    r = vide('Creature_Toux')
    segs, t = squelette(h=0.82, voute=1.0, epaules=0.2, bras=1.0, maigre=1.05, tete=0.9)
    corps('Toux_corps', segs, r, M['peau_toux'], seed=9)
    tete('Toux_tete', t, r, M['peau_toux'], (0.95, 1.05, 1.1), 0.11)
    yeux(r, t, 0.04, 0.014, 0.1)
    # masque chirurgical
    sphere('Toux_masque', 0.075, t + Vector((0, -0.085, -0.04)), M['masque'], r, (1.1, 0.55, 0.8))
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

bpy.ops.export_scene.gltf(filepath=fichier, export_format='GLB', use_selection=False, export_apply=True, export_yup=True)
print('EXPORT OK', fichier)
