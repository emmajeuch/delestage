# Textures de Délestage, cuites dans Blender (Cycles) à partir de matériaux procéduraux :
# une image de couleur et une image de relief (normal map) par surface.
# Lancer : blender -b --factory-startup -P tools/blender/textures.py -- src/assets/tex
import bpy, os, sys

dossier = os.path.abspath(sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'tex')
os.makedirs(dossier, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = 4
sc.cycles.device = 'CPU'
TAILLE = 512

bpy.ops.mesh.primitive_plane_add(size=2)
plan = bpy.context.active_object


def rgb(h):
    h = h.lstrip('#')
    return tuple(pow(int(h[i:i + 2], 16) / 255, 2.2) for i in (0, 2, 4)) + (1,)


class Graphe:
    def __init__(self, nom):
        self.m = bpy.data.materials.new(nom)
        self.m.use_nodes = True
        self.nt = self.m.node_tree
        self.bsdf = self.nt.nodes.get('Principled BSDF')
        self.coord = self.nt.nodes.new('ShaderNodeTexCoord').outputs['UV']

    def n(self, t, **kw):
        node = self.nt.nodes.new(t)
        for k, v in kw.items():
            if k in node.inputs:
                node.inputs[k].default_value = v
            else:
                setattr(node, k, v)
        return node

    def lien(self, a, b):
        self.nt.links.new(a, b)

    def bruit(self, echelle, detail=6, rugo=0.6):
        b = self.n('ShaderNodeTexNoise', Scale=echelle, Detail=detail, Roughness=rugo)
        self.lien(self.coord, b.inputs['Vector'])
        return b.outputs['Fac']

    def rampe(self, entree, a, b, pa=0.3, pb=0.7, couleurs=None):
        r = self.n('ShaderNodeValToRGB')
        r.color_ramp.elements[0].position = pa
        r.color_ramp.elements[1].position = pb
        r.color_ramp.elements[0].color = couleurs[0] if couleurs else (a, a, a, 1)
        r.color_ramp.elements[1].color = couleurs[1] if couleurs else (b, b, b, 1)
        self.lien(entree, r.inputs['Fac'])
        return r.outputs['Color']

    def mix(self, mode, a, b, fac=1.0):
        m = self.n('ShaderNodeMix', data_type='RGBA', blend_type=mode)
        m.inputs['Factor'].default_value = fac
        for entree, val in ((6, a), (7, b)):
            if isinstance(val, tuple):
                m.inputs[entree].default_value = val
            else:
                self.lien(val, m.inputs[entree])
        return m.outputs[2]

    def math(self, op, a, b=None):
        m = self.n('ShaderNodeMath', operation=op)
        for i, val in ((0, a), (1, b)):
            if val is None:
                continue
            if isinstance(val, (int, float)):
                m.inputs[i].default_value = val
            else:
                self.lien(val, m.inputs[i])
        return m.outputs[0]

    def finir(self, couleur, hauteur, force=1.0, rugo=0.7):
        self.lien(couleur, self.bsdf.inputs['Base Color'])
        bump = self.n('ShaderNodeBump', Strength=force, Distance=0.02)
        self.lien(hauteur, bump.inputs['Height'])
        self.lien(bump.outputs['Normal'], self.bsdf.inputs['Normal'])
        self.bsdf.inputs['Roughness'].default_value = rugo
        return self


def briques(g, echelle, mortier, decalage, ratio_h, couleur1, couleur2, couleur_mortier, biais=0.0):
    b = g.n('ShaderNodeTexBrick', Scale=echelle, **{'Mortar Size': mortier, 'Brick Width': 0.5, 'Row Height': 0.25 * ratio_h, 'Bias': biais})
    b.offset = decalage
    b.inputs['Color1'].default_value = couleur1
    b.inputs['Color2'].default_value = couleur2
    b.inputs['Mortar'].default_value = couleur_mortier
    g.lien(g.coord, b.inputs['Vector'])
    return b


def crasse(g, couleur, force=0.55, echelle=4):
    # taches et coulures : du bruit étiré vers le bas
    sep = g.n('ShaderNodeMapping')
    sep.inputs['Scale'].default_value = (6, 0.7, 1)
    g.lien(g.coord, sep.inputs['Vector'])
    cb = g.n('ShaderNodeTexNoise', Scale=echelle, Detail=8, Roughness=0.7)
    g.lien(sep.outputs['Vector'], cb.inputs['Vector'])
    coul = g.rampe(cb.outputs['Fac'], 0, 1, 0.52, 0.75)
    t = g.rampe(g.bruit(3, 8, 0.65), 0, 1, 0.45, 0.7)
    tache = g.mix('LIGHTEN', coul, t)
    sombre = g.mix('MULTIPLY', couleur, (0.32, 0.28, 0.22, 1))
    m = g.n('ShaderNodeMix', data_type='RGBA', blend_type='MIX')
    g.lien(couleur, m.inputs[6])
    g.lien(sombre, m.inputs[7])
    fac = g.math('MULTIPLY', g.n('ShaderNodeRGBToBW').outputs[0], force)
    bw = fac.node.inputs[0].links[0].from_node
    g.lien(tache, bw.inputs[0])
    g.lien(fac, m.inputs['Factor'])
    return m.outputs[2]


def mur_peint(nom, bas, haut, filet):
    g = Graphe(nom)
    v = g.n('ShaderNodeSeparateXYZ')
    g.lien(g.coord, v.inputs[0])
    y = v.outputs['Y']
    # deux tons, filet coloré, main courante
    zone = g.math('GREATER_THAN', y, 0.42)
    c = g.n('ShaderNodeMix', data_type='RGBA')
    c.inputs[6].default_value = rgb(bas)
    c.inputs[7].default_value = rgb(haut)
    g.lien(zone, c.inputs['Factor'])
    f1 = g.math('MULTIPLY', g.math('GREATER_THAN', y, 0.405), g.math('LESS_THAN', y, 0.43))
    c2 = g.n('ShaderNodeMix', data_type='RGBA')
    g.lien(c.outputs[2], c2.inputs[6])
    c2.inputs[7].default_value = rgb(filet)
    g.lien(f1, c2.inputs['Factor'])
    rail = g.math('MULTIPLY', g.math('GREATER_THAN', y, 0.47), g.math('LESS_THAN', y, 0.505))
    c3 = g.n('ShaderNodeMix', data_type='RGBA')
    g.lien(c2.outputs[2], c3.inputs[6])
    c3.inputs[7].default_value = rgb('#b8b3a6')
    g.lien(rail, c3.inputs['Factor'])
    # peinture écaillée par endroits
    vor = g.n('ShaderNodeTexVoronoi', Scale=9)
    g.lien(g.coord, vor.inputs['Vector'])
    ecaille = g.math('MULTIPLY', g.math('LESS_THAN', vor.outputs['Distance'], 0.12), g.math('GREATER_THAN', g.bruit(2.5), 0.58))
    c4 = g.n('ShaderNodeMix', data_type='RGBA')
    g.lien(c3.outputs[2], c4.inputs[6])
    c4.inputs[7].default_value = rgb('#7d7768')
    g.lien(ecaille, c4.inputs['Factor'])
    couleur = crasse(g, c4.outputs[2])
    h = g.math('ADD', g.math('MULTIPLY', rail, 0.6), g.math('MULTIPLY', g.bruit(40, 4), 0.08))
    h = g.math('SUBTRACT', h, g.math('MULTIPLY', ecaille, 0.25))
    return g.finir(couleur, h, 0.8, 0.8)


def mur_briques(nom):
    g = Graphe(nom)
    b = briques(g, 4, 0.03, 0.5, 1.0, rgb('#6e3424'), rgb('#4e2418'), rgb('#2a1d16'), -0.2)
    couleur = crasse(g, g.mix('MULTIPLY', b.outputs['Color'], g.rampe(g.bruit(25), 0.7, 1.0)), 0.6)
    h = g.math('ADD', g.math('SUBTRACT', 1, b.outputs['Fac']), g.math('MULTIPLY', g.bruit(30), 0.15))
    return g.finir(couleur, h, 1.0, 0.85)


def mur_carrelage(nom):
    g = Graphe(nom)
    b = briques(g, 8, 0.012, 0.0, 2.0, rgb('#c9cfcb'), rgb('#b9c0bc'), rgb('#5e6664'))
    v = g.n('ShaderNodeSeparateXYZ')
    g.lien(g.coord, v.inputs[0])
    frise = g.math('MULTIPLY', g.math('GREATER_THAN', v.outputs['Y'], 0.36), g.math('LESS_THAN', v.outputs['Y'], 0.42))
    c = g.n('ShaderNodeMix', data_type='RGBA')
    g.lien(b.outputs['Color'], c.inputs[6])
    c.inputs[7].default_value = rgb('#4f7880')
    g.lien(frise, c.inputs['Factor'])
    couleur = crasse(g, c.outputs[2], 0.5)
    h = g.math('SUBTRACT', 1, b.outputs['Fac'])
    return g.finir(couleur, h, 0.9, 0.25)


def mur_beton(nom):
    g = Graphe(nom)
    base = g.mix('MULTIPLY', rgb('#6b6e70'), g.rampe(g.bruit(6, 10, 0.7), 0.65, 1.05))
    vor = g.n('ShaderNodeTexVoronoi', Scale=60)
    g.lien(g.coord, vor.inputs['Vector'])
    trous = g.math('LESS_THAN', vor.outputs['Distance'], 0.08)
    v = g.n('ShaderNodeSeparateXYZ')
    g.lien(g.coord, v.inputs[0])
    joint = g.math('LESS_THAN', g.math('ABSOLUTE', g.math('SUBTRACT', v.outputs['Y'], 0.5)), 0.006)
    c = g.mix('MULTIPLY', base, g.rampe(g.math('MAXIMUM', trous, joint), 1, 0.35))
    couleur = crasse(g, c, 0.45)
    h = g.math('SUBTRACT', g.math('MULTIPLY', g.bruit(20, 10, 0.7), 0.4), g.math('MULTIPLY', g.math('MAXIMUM', trous, joint), 0.5))
    return g.finir(couleur, h, 0.9, 0.9)


def sol(nom, a, b, echelle=8, brillant=0.55):
    g = Graphe(nom)
    ch = g.n('ShaderNodeTexChecker', Scale=echelle)
    ch.inputs['Color1'].default_value = rgb(a)
    ch.inputs['Color2'].default_value = rgb(b)
    g.lien(g.coord, ch.inputs['Vector'])
    joints = briques(g, echelle / 2, 0.008, 0.0, 2.0, (1, 1, 1, 1), (1, 1, 1, 1), (0.25, 0.25, 0.25, 1))
    c = g.mix('MULTIPLY', ch.outputs['Color'], joints.outputs['Color'])
    c = g.mix('MULTIPLY', c, g.rampe(g.bruit(14, 8, 0.6), 0.75, 1.0))
    couleur = crasse(g, c, 0.4, 2.5)
    h = g.math('ADD', g.math('SUBTRACT', 1, joints.outputs['Fac']), g.math('MULTIPLY', g.bruit(60, 3), 0.05))
    return g.finir(couleur, h, 0.6, brillant)


def plafond(nom):
    g = Graphe(nom)
    b = briques(g, 4, 0.02, 0.0, 2.0, rgb('#9a978c'), rgb('#8f8c81'), rgb('#3b3a36'))
    vor = g.n('ShaderNodeTexVoronoi', Scale=120)
    g.lien(g.coord, vor.inputs['Vector'])
    points = g.rampe(vor.outputs['Distance'], 0.55, 1.0, 0.05, 0.25)
    c = g.mix('MULTIPLY', b.outputs['Color'], points)
    couleur = crasse(g, c, 0.6, 3)
    h = g.math('SUBTRACT', 1, b.outputs['Fac'])
    return g.finir(couleur, h, 0.8, 0.95)


SURFACES = [
    ('mur1', mur_peint('Mur1', '#4f6b5c', '#bcb9a6', '#7a2f22')),
    ('mur2', mur_peint('Mur2', '#7d6a3a', '#c6ba8e', '#2f5d7c')),
    ('mur3', mur_beton('Mur3')),
    ('mur4', mur_carrelage('Mur4')),
    ('mur5', mur_briques('Mur5')),
    ('sol1', sol('Sol1', '#727a6e', '#5b6258')),
    ('sol2', sol('Sol2', '#41627c', '#34516b')),
    ('sol3', sol('Sol3', '#3e3f3d', '#353634', 4, 0.75)),
    ('sol4', sol('Sol4', '#545b59', '#474d4b', 10, 0.2)),
    ('sol5', sol('Sol5', '#403d38', '#38352f', 3, 0.8)),
    ('plafond', plafond('Plafond')),
]


def cuire(g, nom, genre):
    img = bpy.data.images.new(f'{nom}_{genre}', TAILLE, TAILLE)
    if genre == 'n':
        img.colorspace_settings.name = 'Non-Color'
    tex = g.nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    g.nt.nodes.active = tex
    plan.data.materials.clear()
    plan.data.materials.append(g.m)
    bpy.context.view_layer.objects.active = plan
    plan.select_set(True)
    if genre == 'c':
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, margin=0)
    else:
        bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', margin=0)
    g.nt.nodes.remove(tex)
    img.filepath_raw = os.path.join(dossier, f'{nom}_{genre}.jpg')
    img.file_format = 'JPEG'
    sc.render.image_settings.quality = 88
    img.save()
    print('CUIT', img.filepath_raw)


for nom, g in SURFACES:
    cuire(g, nom, 'c')
    cuire(g, nom, 'n')
print('TEXTURES OK')
