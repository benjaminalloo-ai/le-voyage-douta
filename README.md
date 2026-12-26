# Le Voyage d'Outa

Jeu d'exploration contemplative en **vue à la 3e personne** (WebGL2 / Three.js / PWA Android paysage) mettant en scène une grande vallée forestière de **1 km²** peuplée d'assets naturels **Blender 4.0.2** dans un style Pixar avec textures PBR réalistes.

## Fonctionnalités
- **Grande carte continue (1 024 m × 1 024 m)** : forêt dense de chênes/sapins/bouleaux, plaine aux fleurs, plateau rocheux, rivière sinueuse, lac et **2 cascades** animées.
- **13 assets Blender optimisés mobile (`2,6 Mio` au total)** : chêne Pixar (`LOD0` + `LOD1`), sapin, bouleau, buissons, fougères, champignons, souche, tronc tombé, rochers moussus, 2 ponts cintrés en bois, cairns lumineux.
- **Eau réaliste GLSL** : profondeur réelle via *heightmap*, teinte turquoise → émeraude, reflets Fresnel du ciel dynamique, caustiques, écume animée et brume de cascade.
- **Cycle jour/nuit, 4 saisons & ciel interactif** : nuages dérivant selon le vent, soleil/lune/étoiles/lucioles, arc-en-ciel après la pluie, automne doré, accumulation de neige en hiver.
- **Pensé pour Android (PWA paysage)** : joystick virtuel flottant, caméra tactile + pincement zoom, mode photo, 3 profils de qualité (`Éco`, `Équilibré`, `Ultra`), **Carnet d'Outa** (9 lieux + téléportation), audio ambiant procédural Web Audio.

## Développement local
```bash
npm install
npm run dev
npm run build
```

## Régénération des assets Blender (optionnel)
```bash
python3 assets_src/prepare_textures.py
blender --background --factory-startup --python assets_src/build_assets.py
```
