# Personnage humain 3D

Premier modèle humain importé pour Vice City Reborn.

## Fichiers
- `human-npc.obj` : géométrie du personnage.
- `A-highly-realistic-3D-human-male-NPC-for-a-premium-open-world-crime-action-video.mtl` : matériaux et couleurs. Le fichier OBJ référence ce nom exact.

## État de préparation
- Format source : OBJ + MTL.
- Le MTL contient des couleurs de matériaux, mais aucune texture image externe référencée.
- Aucun squelette (rig) ni animation n'est fourni.
- Le modèle n'est pas encore branché au système de PNJ. Il faut d'abord le convertir ou le charger correctement dans Babylon.js.
- Pour obtenir des PNJ animés, il faudra un modèle riggé, idéalement exporté en GLB avec ses animations.

Ne pas renommer le fichier MTL sans modifier également la ligne `mtllib` du fichier OBJ.
