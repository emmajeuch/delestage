// Règles reprises du fonctionnement de Pac-Man (étude : replica/recon.md),
// remises à l'échelle d'un jeu à la première personne, plus lent.

export const TILE = 2.5; // mètres par case
export const BASE_SPEED = 2.9; // cases par seconde à 100 %
export const SPRINT = 1.45; // course (Maj)
export const STAMINA = 3; // secondes de course
export const STAMINA_REGEN = 0.6; // secondes regagnées par seconde de marche
// ponytail: les durées d'origine sont faites pour une vitesse ~4 fois plus haute ; on les étire d'un seul facteur.
export const TIME_SCALE = 1.6;
export const ORIGINAL_DOTS = 244;
export const EXTRA_LIFE = 10000;
export const START_LIVES = 3;
export const LAST_LEVEL = 5;
// Talkie de la sécurité : deux fois par étage, il montre les ennemis sur la carte.
export const RADAR_AT = [0.25, 0.6]; // part des gélules mangées
export const RADAR_REVEAL = 12; // secondes
export const RADAR_LIFE = 30; // secondes avant qu'il se taise
export const RADAR_POINTS = 100;

export const GHOST_POINTS = [200, 400, 800, 1600];
export const BONUS = [
  { name: 'une casquette de coopérative agricole', value: 100 },
  { name: 'une radio météo à manivelle', value: 300 },
  { name: 'un thermos de café tiède', value: 500 },
  { name: 'les clés d’un pick-up', value: 500 },
  { name: 'un bracelet de naissance', value: 700 },
];

// Vitesses en fraction de BASE_SPEED : joueur, joueur pendant la fusée, ennemis, ennemis effrayés, issue de secours.
export function speeds(level: number) {
  if (level <= 1) return { player: 0.8, playerFright: 0.9, ghost: 0.75, fright: 0.5, tunnel: 0.4 };
  if (level <= 4) return { player: 0.9, playerFright: 0.95, ghost: 0.85, fright: 0.55, tunnel: 0.45 };
  return { player: 1, playerFright: 1, ghost: 0.95, fright: 0.6, tunnel: 0.5 };
}

// Alternance lumière (dispersion) / noir (poursuite), en secondes d'origine.
export function modeSchedule(level: number): number[] {
  if (level <= 1) return [7, 20, 7, 20, 5, 20, 5, Infinity];
  if (level <= 4) return [7, 20, 7, 20, 5, 1033, 1 / 60, Infinity];
  return [5, 20, 5, 20, 5, 1037, 1 / 60, Infinity];
}

const FRIGHT = [6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0, 1, 0];
export function frightSeconds(level: number): number {
  return FRIGHT[Math.min(level, FRIGHT.length) - 1];
}

// Accélération de la Roue : [gélules restantes d'origine, vitesse] pour les deux paliers.
export function elroy(level: number): [number, number, number, number] {
  const t: [number, number, number, number][] = [
    [20, 0.8, 10, 0.85], [30, 0.9, 15, 0.95], [40, 0.9, 20, 0.95], [40, 0.9, 20, 0.95], [40, 1, 20, 1.05],
  ];
  return t[Math.min(level, t.length) - 1];
}

// Gélules à manger avant que chaque ennemi quitte la morgue (index 1, 2, 3), en gélules d'origine.
export function houseLimits(level: number): number[] {
  if (level <= 1) return [0, 0, 30, 60];
  if (level === 2) return [0, 0, 0, 50];
  return [0, 0, 0, 0];
}
export const GLOBAL_RELEASE = [0, 7, 17, 32];
export function idleRelease(level: number): number {
  return level >= 5 ? 3 : 4;
}

// Les quatre ennemis, nommés d'après ce qu'on entend d'eux.
export const GHOSTS = [
  { name: 'la Roue', hint: 'un grincement de roue de brancard. Elle fonce droit sur toi.' },
  { name: 'le Bip', hint: 'le bip d’un moniteur. Il t’attend quatre cases devant toi.' },
  { name: 'l’Écho', hint: 'le grincement de la Roue, en retard. Il te prend en tenaille avec elle.' },
  { name: 'la Toux', hint: 'une toux sèche. Elle approche, puis recule quand elle est près.' },
];
