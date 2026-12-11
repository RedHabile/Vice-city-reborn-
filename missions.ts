import { HW_Z, LOCS, loc, nodePos, type RGB, type Vec2, hex } from './util';
import type { Look } from './character';

export interface Line { who: string; text: string }
export interface NpcDef { id: string; name: string; pos: Vec2; face: number; look: Look }
export type Step =
  | { t: 'say'; lines: Line[] }
  | { t: 'goto'; to: Vec2; r: number; text: string; car?: boolean; time?: number }
  | { t: 'race'; pts: Vec2[]; time: number; text: string }
  | { t: 'follow'; spawn: { i: number; j: number; d: number }; goal: Vec2; text: string }
  | { t: 'reward'; cash: number; unlock?: string; upgrade?: boolean; note: string };
export interface Mission { id: number; title: string; summary: string; giver?: { pos: Vec2; npc: string }; step: Step[]; npcs: NpcDef[]; clock?: number }

const L = (shirt: string, pants: string, skin: string, hair: string, extra: Partial<Look> = {}): Look => ({ shirt: hex(shirt), pants: hex(pants), skin: hex(skin), hair: hex(hair), ...extra });
export const JAX_LOOK: Look = L('#e9e9ea', '#27303d', '#e0ac82', '#1a1209', { jacket: true, shades: false });
const lola = (p: Vec2): NpcDef => ({ id: 'lola', name: 'Lola Kane', pos: p, face: 0, look: L('#d94f30', '#1d1d22', '#c68642', '#7a1f1f', { jacket: false }) });
const teo: NpcDef = { id: 'teo', name: 'Vieux Téo', pos: { x: LOCS.cafe.x + 2, z: LOCS.cafe.z + 3 }, face: Math.PI, look: L('#2e7d8c', '#6b5b3e', '#8d5524', '#bdbdbd', { cap: true }) };
const mara: NpcDef = { id: 'mara', name: 'Mara Okoye', pos: { x: LOCS.port.x + 2, z: LOCS.port.z + 3 }, face: Math.PI, look: L('#f2c200', '#34495e', '#8d5524', '#222222', { jacket: true }) };
const kruger: NpcDef = { id: 'kruger', name: 'Kruger', pos: { x: LOCS.tower.x - 2, z: LOCS.tower.z + 3 }, face: Math.PI, look: L('#111114', '#111114', '#f1c9a5', '#d4b36a', { shades: true, jacket: true }) };
const vane: NpcDef = { id: 'vane', name: 'Marcus Vane', pos: { x: LOCS.quay.x, z: LOCS.quay.z + 3 }, face: Math.PI, look: L('#f5f5f0', '#f5f5f0', '#e0ac82', '#777777', { jacket: true }) };

export const INTRO_SHOTS = [
  { a: { p: [-260, 22, -820], t: [-60, 60, -300] }, b: { p: [-150, 38, -640], t: [30, 140, 120] }, dur: 8, cap: { text: 'VICE CITY REBORN', sub: 'Neo Vice — 2041', big: true } },
  { a: { p: [-380, 150, -60], t: [60, 140, 180] }, b: { p: [200, 175, 40], t: [60, 120, 200] }, dur: 8, cap: { text: 'Cinq ans à fuir mon passé.', sub: 'Ma ville n’a jamais cessé de m’appeler.' } },
  { a: { p: [-470, 70, -300], t: [-316, 6, -97] }, b: { p: [-345, 7, -112], t: [-316, 2.5, -97] }, dur: 8, cap: { text: 'Jax Rivera est de retour.', sub: 'Le garage de mon père. Mon dernier espoir.' } },
] as const;

export const MISSIONS: Mission[] = [
  {
    id: 1, title: 'Retour au bercail', summary: 'Retrouve Lola au garage Rivera Motors.', clock: 18.2,
    npcs: [lola(LOCS.lola), teo],
    step: [
      { t: 'say', lines: [
        { who: 'Lola Kane', text: 'Jax ?! Cinq ans sans un mot… et tu débarques comme si de rien n’était.' },
        { who: 'Jax', text: 'Je sais. Je suis désolé, Lola. J’ai reçu le message de papa. Où est Dante ?' },
        { who: 'Lola Kane', text: 'Ton frère a disparu il y a trois semaines. Vane Holdings veut racheter le garage… et ils ne demandent pas poliment.' },
        { who: 'Lola Kane', text: 'La Vortex GT est là, dehors. Vérifiée, pleine, et prête. Monte dedans.' },
        { who: 'Lola Kane', text: 'Va voir Téo au Café Marea, sur la plage. Il était le dernier à avoir parlé à Dante.' },
      ] },
      { t: 'goto', to: LOCS.cafe, r: 9, text: 'Rejoins Téo au Café Marea (plage)', car: false },
      { t: 'say', lines: [
        { who: 'Vieux Téo', text: 'Les Rivera ! Ton frère disait que tu reviendrais quand ça sentirait la poudre.' },
        { who: 'Vieux Téo', text: 'Dante a volé un disque dur à Vane. Il l’a caché… quelque part au port. Il m’a juste dit : « quai 7 ».' },
        { who: 'Jax', text: 'Alors je vais au port.' },
        { who: 'Vieux Téo', text: 'Cherche Mara, la chef de quai. Elle te fera confiance si tu lui dis que c’est pour Dante.' },
      ] },
      { t: 'reward', cash: 500, note: 'Chapitre 1 terminé' },
    ],
  },
  {
    id: 2, title: 'Le port ne dort jamais', summary: 'Parle à Mara, au bureau du port.',
    giver: { pos: LOCS.port, npc: 'mara' }, npcs: [mara],
    step: [
      { t: 'say', lines: [
        { who: 'Mara Okoye', text: 'Dante… Alors c’est toi, le frère. Il a laissé un colis pour toi avant de disparaître.' },
        { who: 'Mara Okoye', text: 'Mais Vane surveille le quai 7. Le colis est dans l’entrepôt de la zone industrielle, à l’est. Tu as 3 minutes avant la relève des gardes.' },
        { who: 'Jax', text: 'Compris. Je file.' },
      ] },
      { t: 'goto', to: LOCS.warehouse, r: 10, text: 'Livre-toi à l’entrepôt (zone industrielle) !', car: true, time: 190 },
      { t: 'say', lines: [
        { who: 'Jax', text: 'Un coffre vide… et une clé de casier. « Autoroute A1 » est gravé dessus.' },
        { who: 'Lola Kane', text: '(téléphone) Jax ? Tu as trouvé quelque chose ? Je te le dis : la Marlin au garage est à toi si tu en as besoin.' },
      ] },
      { t: 'reward', cash: 800, unlock: 'marlin', note: 'Marlin S débloquée au garage' },
    ],
  },
  {
    id: 3, title: 'Course sur l’A1', summary: 'Rejoins le départ sur l’autoroute.',
    npcs: [],
    step: [
      { t: 'say', lines: [
        { who: 'Lola Kane', text: '(téléphone) Le casier de l’A1 appartient à Vega, un pilote de Vane. Il parie sur des courses. Gagne-la, et il parlera.' },
        { who: 'Lola Kane', text: 'Il t’attend au départ, tout à l’ouest de l’autoroute, tout au nord de la ville.' },
      ] },
      { t: 'goto', to: { x: -560, z: HW_Z + 40.5 }, r: 14, text: 'Rejoins la ligne de départ (A1, extrémité ouest)', car: true },
      { t: 'say', lines: [
        { who: 'Vega', text: 'Alors c’est toi, le petit Rivera ? Six points de contrôle, soixante secondes. Si tu perds, tu oublies Dante.' },
        { who: 'Jax', text: 'Compte à rebours.' },
      ] },
      { t: 'race', time: 62, text: 'Course A1 : passe tous les points de contrôle', pts: [-380, -190, 0, 190, 380, 600].map((x) => ({ x, z: HW_Z + 40.5 })) },
      { t: 'say', lines: [
        { who: 'Vega', text: 'Pas mal… Vane garde le disque dans sa tour, au dernier étage. Kruger, son bras droit, sort chaque nuit pour aller au port.' },
        { who: 'Vega', text: 'Suis-le, et tu sauras où est le coffre.' },
      ] },
      { t: 'reward', cash: 1500, upgrade: true, note: 'Moteur amélioré (+8 % de vitesse)' },
    ],
  },
  {
    id: 4, title: 'Filature', summary: 'Retrouve Kruger devant la Vane Tower.',
    npcs: [kruger],
    step: [
      { t: 'goto', to: LOCS.tower, r: 10, text: 'Va à la Vane Tower (centre-ville)', car: false },
      { t: 'say', lines: [
        { who: 'Jax', text: '(à lui-même) Kruger… il monte dans cette berline noire.' },
        { who: 'Lola Kane', text: '(téléphone) Reste à distance, Jax. Pas trop près, pas trop loin. Si tu le perds, c’est fini.' },
      ] },
      { t: 'follow', spawn: { i: 1, j: 1, d: 3 }, goal: nodePos(4, -4), text: 'Suis la berline noire de Kruger (reste proche, mais discret)' },
      { t: 'goto', to: LOCS.quay, r: 14, text: 'Kruger s’arrête près du port : rejoins le quai 7', car: false },
      { t: 'say', lines: [
        { who: 'Jax', text: 'Le quai 7… Il s’arrête. Vane en personne est là.' },
      ] },
      { t: 'reward', cash: 1200, note: 'Filature réussie' },
    ],
  },
  {
    id: 5, title: 'Reborn', summary: 'Affronte Vane sur le quai.',
    npcs: [vane],
    step: [
      { t: 'goto', to: LOCS.quay, r: 10, text: 'Avance sur le quai 7', car: false },
      { t: 'say', lines: [
        { who: 'Marcus Vane', text: 'Jax Rivera. Le fils prodigue. Ton frère était plus malin que toi : il a emporté mes secrets dans la tombe.' },
        { who: 'Jax', text: 'Dante est vivant. Tu le sais, sinon tu ne serais pas ici.' },
        { who: 'Marcus Vane', text: '… Les gens bougent vite, dans cette ville. Mais pas aussi vite qu’une Vortex GT, n’est-ce pas ?' },
        { who: 'Lola Kane', text: '(téléphone) Jax, la police portuaire arrive ! Vane a dû les appeler pour couvrir ses arrières. Dante est caché dans le phare sud. Va, maintenant !' },
        { who: 'Jax', text: 'Cette ville m’a rendu ce que j’avais perdu. Maintenant, c’est à moi de la reprendre.' },
        { who: 'Narrateur', text: 'À SUIVRE… Le monde de Neo Vice est à toi. Explore, conduis, améliore ta collection.' },
      ] },
      { t: 'reward', cash: 3000, unlock: 'bison', note: 'Bison 4x4 débloqué — Mode libre !' },
    ],
  },
];

export const CAR_COLORS = ['#d3202b', '#2b5fb4', '#f2c200', '#1f1f23', '#f0f0f0', '#2f6b46', '#8e44ad', '#e67e22', '#00b8d4'];
export const START_CASH = 250;
export type { RGB };
export { loc };
