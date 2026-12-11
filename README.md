# Vice City Reborn

Jeu 3D en monde ouvert construit avec React, TypeScript, Vite et Babylon.js.

## Démarrer en local

```bash
npm ci
npm run dev
```

## Vérifier et compiler

```bash
npm run check
npm run build
npm run preview
```

## Déploiement

- **Vercel** : importer ce dépôt, framework preset **Vite**, commande de build `npm run build`, dossier de sortie `dist`. Aucun serveur backend n'est nécessaire.
- **GitHub Pages** : la configuration Vite détecte automatiquement GitHub Actions et utilise le préfixe `/Vice-city-reborn-/`.

## Structure actuelle

Les modules sont gardés à la racine pour le moment, car les imports du moteur et du monde sont construits autour de chemins relatifs entre ces fichiers. Les composants d'interface sont `App.tsx`, `Controls.tsx` et `Overlays.tsx`; le moteur est réparti entre `game.ts`, `world.ts`, `city.ts`, `traffic.ts`, `vehicles.ts`, `character.ts`, `materials.ts`, `sky.ts`, `missions.ts`, `audio.ts`, `geo.ts`, `util.ts` et `babylon.ts`.

## Contrôle automatique

Chaque push ou pull request lance l'installation propre des dépendances, le contrôle TypeScript et la compilation Vite.
