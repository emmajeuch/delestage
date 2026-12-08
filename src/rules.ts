// Règles de Délestage v4. Le fonctionnement vient de Dark Deception (étude : replica/dark-deception.md,
// cahier : design/cahier-v4.md), lui-même parti de Pac-Man. Noms, lieux et monstres sont à nous.

export const TILE = 2.5; // mètres par case
export const WALK = 2.6; // cases par seconde
export const SPRINT = 1.45; // course (Espace / Maj)
export const STAMINA = 3; // secondes de course
export const STAMINA_REGEN = 0.6; // secondes regagnées par seconde de marche
export const START_LIVES = 3;
export const STREAK_LIFE = 100; // gélules d'affilée sans mourir pour une vie de plus
export const LAST_LEVEL = 5;
export const ORB_STUN = 15; // fusée : monstres aveuglés
export const RED_REVEAL = 60; // gélule rouge : monstres visibles
export const RED_BONUS = 10;
export const TARGET_TIME = 300; // secondes, pour le rang

export type Kind = 'roue' | 'toux' | 'echo' | 'drap' | 'bip' | 'disj';

// Les monstres de chaque étage (le Disjoncteur s'ajoute après la clé, à partir de l'étage 2).
export const FLOOR_ENEMIES: { kind: Kind; n: number; fakes?: number }[][] = [
  [{ kind: 'roue', n: 3 }],
  [{ kind: 'toux', n: 2 }],
  [{ kind: 'echo', n: 4 }],
  [{ kind: 'drap', n: 4, fakes: 4 }],
  [{ kind: 'bip', n: 3 }],
];

// Vitesse de chaque monstre, en fraction de la marche du joueur.
export const ENEMY_SPEED: Record<Kind, number> = {
  roue: 0.82, // plus lente que toi en course, presque aussi rapide que ta marche quand elle te voit
  toux: 0.85,
  echo: 1.5, // seulement quand tu ne le regardes pas
  drap: 0.75,
  bip: 1.15, // plus rapide que ta marche, plus lent que ta course
  disj: 0.72,
};

export const MONSTERS: Record<Kind, { name: string; hint: string }> = {
  roue: { name: 'la Roue', hint: 'un grincement de brancard. Elles sont trois, prennent toujours le plus court chemin et accélèrent quand elles te voient. En courant, tu les sèmes.' },
  toux: { name: 'la Toux', hint: 'une toux sèche. Elle erre, puis réapparaît quelques cases devant toi. Si tu l’entends tousser, change de couloir.' },
  echo: { name: 'l’Écho', hint: 'ne bouge pas tant que tu le regardes. Dès que tu tournes la tête, il fonce. Il sait toujours où tu es.' },
  drap: { name: 'les Draps', hint: 'des tas de linge. Certains sont vides, d’autres se réveillent quand tu passes trop près et crachent du linge mouillé qui te fige.' },
  bip: { name: 'le Bip', hint: 'invisible en ronde : on entend son bip et on voit un éclair rouge à chaque pas. Ta course fait du bruit et l’attire.' },
  disj: { name: 'le Disjoncteur', hint: 'apparaît quand tu prends la clé. Lent, il ne s’arrête jamais et sait toujours où tu es. Rien ne l’arrête : file à l’ascenseur.' },
};

// Pouvoirs : un nouveau avant chaque étage à partir du 2e, améliorables de 2 à 6 (index 0 à 4).
export type PowerId = 'adrenaline' | 'flash' | 'cameras' | 'aimant';
export const POWERS: Record<PowerId, { name: string; unlock: number; desc: string; dur: number[]; cd: number[]; radius?: number[] }> = {
  adrenaline: { name: 'Adrénaline', unlock: 2, desc: 'Tu cours beaucoup plus vite.', dur: [6.75, 7.5, 8.25, 9, 9.75], cd: [9.5, 9, 8.5, 8, 7.5] },
  flash: { name: 'Flash', unlock: 3, desc: 'Un éclair de radiologie aveugle les monstres proches.', dur: [4, 4.5, 5, 5.5, 6], cd: [35, 32, 29, 26, 23], radius: [6, 7, 8, 9, 10] },
  cameras: { name: 'Caméras', unlock: 4, desc: 'La sécurité te montre les monstres à travers les murs, et les vrais draps.', dur: [5, 6, 7, 8, 9], cd: [8.5, 8, 7.5, 7, 6.5] },
  aimant: { name: 'Aimant', unlock: 5, desc: 'L’aimant de l’IRM attire les gélules autour de toi.', dur: [0, 0, 0, 0, 0], cd: [10, 9.5, 9, 8.5, 8], radius: [5, 5.6, 6.2, 6.8, 7.4] },
};
export const POWER_IDS = Object.keys(POWERS) as PowerId[];
export const ADRENALINE = 1.6;
export const MAX_UPGRADE = 4;

// Rang de fin d'étage, sur 100.
export interface FloorStats {
  time: number;
  red: boolean;
  secrets: number;
  livesLost: number;
  bestStreak: number;
}
export function rank(s: FloorStats): { points: number; letter: 'S' | 'A' | 'B' | 'C' | 'D'; skill: number } {
  const points =
    (s.time <= TARGET_TIME ? 40 : 0) + (s.red ? 10 : 0) + Math.min(2, s.secrets) * 5 + (s.livesLost === 0 ? 20 : 0) + (s.bestStreak >= STREAK_LIFE ? 20 : 0);
  const letter = points >= 90 ? 'S' : points >= 70 ? 'A' : points >= 50 ? 'B' : points >= 30 ? 'C' : 'D';
  const skill = { S: 4, A: 3, B: 2, C: 1, D: 1 }[letter];
  return { points, letter, skill };
}

export const SECRETS = [
  ['une casquette de coopérative agricole', 'une radio météo à manivelle'],
  ['un doudou lapin sans oreille', 'un bracelet de naissance'],
  ['un dosimètre arrêté', 'une plaque de radio sans nom'],
  ['une alliance dans une poche', 'un ticket de laverie'],
  ['les clés d’un pick-up', 'un thermos de café tiède'],
];
