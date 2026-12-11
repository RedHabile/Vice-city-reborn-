# Personnage humain 3D

Ce dossier contient le premier modèle humain importé pour Vice City Reborn.

## Fichiers
- `human-npc.obj` : géométrie du personnage.
- `human-npc.mtl` : matériaux et couleurs du personnage.

## État de préparation
- Format source : OBJ + MTL.
- Le MTL contient des couleurs de matériaux, mais aucune texture image externe référencée.
- Aucun squelette (rig) ni animation n'est fourni.
- Le modèle doit être converti ou chargé avec un chargeur OBJ compatible avant d'être utilisé dans Babylon.js.
- Pour des PNJ animés, il faudra ensuite un modèle riggé avec des animations, idéalement exporté en GLB.

Ne pas supprimer le fichier MTL : il accompagne le fichier OBJ.
