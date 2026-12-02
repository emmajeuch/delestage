# Planche d'aperçu des modèles : blender -b --factory-startup -P tools/blender/apercu.py -- src/assets/modeles.glb sortie.png
import bpy, sys, math
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'
sc.display.shading.color_type = 'MATERIAL'
sc.display.shading.show_shadows = True
sc.render.resolution_x, sc.render.resolution_y = 1800, 900
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
cam.location = (6.2, -9.5, 4.2)
cam.rotation_euler = (math.radians(68), 0, math.radians(0))
cam.data.lens = 28
sc.camera = cam
sc.world = bpy.data.worlds.new('w')
sc.render.filepath = a[1]
bpy.ops.render.render(write_still=True)
