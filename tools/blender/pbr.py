# Prépare les textures photo d'ambientCG (CC0) pour le jeu :
# couleur et relief recopiés, rugosité et occlusion réunies dans une seule image (R = occlusion, G = rugosité),
# comme three.js les lit.
# Lancer : blender -b --factory-startup -P tools/blender/pbr.py -- <dossier des JPG ambientCG> src/assets/pbr
import bpy, os, sys
import numpy as np

src, dst = sys.argv[sys.argv.index('--') + 1:][:2]
dst = os.path.abspath(dst)
os.makedirs(dst, exist_ok=True)
ids = sorted({f.split('_1K-JPG_')[0] for f in os.listdir(src) if '_1K-JPG_' in f})


def charger(chemin):
    im = bpy.data.images.load(chemin)
    im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
    return im, px


for i in ids:
    base = os.path.join(src, f'{i}_1K-JPG_')
    for nom, suffixe in (('Color', 'c'), ('NormalGL', 'n')):
        # recompressées en JPEG qualité 82 : 3 à 4 fois plus légères, sans perte visible en jeu
        im = bpy.data.images.load(base + nom + '.jpg')
        im.colorspace_settings.name = 'Non-Color'
        im.file_format = 'JPEG'
        im.save(filepath=os.path.join(dst, f'{i}_{suffixe}.jpg'), quality=82)
    im, r = charger(base + 'Roughness.jpg')
    out = np.ones_like(r)
    out[..., 1] = r[..., 0]
    out[..., 2] = 0
    if os.path.exists(base + 'AmbientOcclusion.jpg'):
        _, ao = charger(base + 'AmbientOcclusion.jpg')
        out[..., 0] = ao[..., 0]
    w, h = im.size
    o = bpy.data.images.new(f'{i}_orm', w, h)
    o.colorspace_settings.name = 'Non-Color'
    o.pixels = out.ravel()
    o.filepath_raw = os.path.join(dst, f'{i}_orm.jpg')
    o.file_format = 'JPEG'
    o.save(quality=82)
    print('PBR', i)
print('PBR OK', len(ids))
