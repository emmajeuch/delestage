// Plans des étages. Faits pour ce jeu (générés puis choisis à la main) :
// symétriques, sans cul-de-sac, couloirs d'une case, morgue au centre.
// # mur   . gélule   o fusée   ' ' sol vide   T issue de secours (passage d'un bord à l'autre)
// - porte de la morgue   h intérieur de la morgue   G départ de la Roue   P départ du joueur

export interface Floor {
  name: string;
  line: string;
  rows: string[];
}

export const FLOORS: Floor[] = [
  {
    name: 'Urgences',
    line: 'Le chariot de la pharmacie s’est renversé dans tout l’étage. Ramasse les gélules.',
    rows: [
      '#####################',
      '#....##.......##....#',
      '#.##.##.##.##.##.##.#',
      '#.##.##.##.##.##.##.#',
      '#o##....##.##....##o#',
      '#.########.########.#',
      '#.########.########.#',
      '#....##   G   ##....#',
      '####.## ##-## ##.####',
      '####.## #hhh# ##.####',
      '####.## ##### ##.####',
      'T....##       ##....T',
      '####.##.#####.##.####',
      '####.##.#####.##.####',
      '#....##.......##....#',
      '#.##.##.#####.##.##.#',
      '#.##.##.#####.##.##.#',
      '#o...##...P...##...o#',
      '#.#################.#',
      '#.#################.#',
      '#...................#',
      '#####################',
    ],
  },
  {
    name: 'Pédiatrie',
    line: 'Les veilleuses en forme de lune sont éteintes. Quelqu’un fredonne derrière les rideaux.',
    rows: [
      '#####################',
      '#...................#',
      '#.########.########.#',
      '#.########.########.#',
      '#o...##.......##...o#',
      '####.##.#####.##.####',
      '####.##.#####.##.####',
      '#....##   G   ##....#',
      '#.##### ##-## #####.#',
      '#.##### #hhh# #####.#',
      '#.##### ##### #####.#',
      'T....##       ##....T',
      '####.###########.####',
      '####.###########.####',
      '#...................#',
      '#.##.###########.##.#',
      '#.##.###########.##.#',
      '#o...##...P...##...o#',
      '#.#####.#####.#####.#',
      '#.#####.#####.#####.#',
      '#...................#',
      '#####################',
    ],
  },
  {
    name: 'Radiologie',
    line: 'Sous-sol. Les panneaux lumineux des radios clignotent encore sur les os de personne.',
    rows: [
      '#####################',
      '#...................#',
      '#.##.#####.#####.##.#',
      '#.##.#####.#####.##.#',
      '#o...##.......##...o#',
      '#######.#####.#######',
      '#######.#####.#######',
      '#....##   G   ##....#',
      '#.##.## ##-## ##.##.#',
      '#.##.## #hhh# ##.##.#',
      '#.##.## ##### ##.##.#',
      'T....##       ##....T',
      '#.#####.#####.#####.#',
      '#.#####.#####.#####.#',
      '#.##....#####....##.#',
      '#.##.###########.##.#',
      '#.##.###########.##.#',
      '#o...##...P...##...o#',
      '#.#####.#####.#####.#',
      '#.#####.#####.#####.#',
      '#.......#####.......#',
      '#####################',
    ],
  },
  {
    name: 'Buanderie',
    line: 'Les draps pendent du plafond. L’eau monte par la bouche d’égout.',
    rows: [
      '#####################',
      '#.......#####.......#',
      '#.#####.#####.#####.#',
      '#.#####.#####.#####.#',
      '#o##....#####....##o#',
      '#.##.##.#####.##.##.#',
      '#.##.##.#####.##.##.#',
      '#....##   G   ##....#',
      '####### ##-## #######',
      '####### #hhh# #######',
      '####### ##### #######',
      'T.##...       ...##.T',
      '#.##.##.##.##.##.##.#',
      '#.##.##.##.##.##.##.#',
      '#....##.##.##.##....#',
      '####.##.##.##.##.####',
      '####.##.##.##.##.####',
      '#o...##...P...##...o#',
      '#.#################.#',
      '#.#################.#',
      '#...................#',
      '#####################',
    ],
  },
  {
    name: 'Chaufferie',
    line: 'Le groupe électrogène est ici. Il tousse. Eux aussi.',
    rows: [
      '#####################',
      '#....##.......##....#',
      '#.##.##.#####.##.##.#',
      '#.##.##.#####.##.##.#',
      '#o##.##.#####.##.##o#',
      '#.##.##.#####.##.##.#',
      '#.##.##.#####.##.##.#',
      '#....##   G   ##....#',
      '####.## ##-## ##.####',
      '####.## #hhh# ##.####',
      '####.## ##### ##.####',
      'T....##       ##....T',
      '####.##.##.##.##.####',
      '####.##.##.##.##.####',
      '#....##.##.##.##....#',
      '#.#####.##.##.#####.#',
      '#.#####.##.##.#####.#',
      '#o........P........o#',
      '#.#################.#',
      '#.#################.#',
      '#...................#',
      '#####################',
    ],
  },
];

export interface Grid {
  w: number;
  h: number;
  cells: string[]; // une lettre par case, ligne par ligne
  player: { x: number; y: number };
  ghostStart: { x: number; y: number }; // case juste au-dessus de la porte
  door: { x: number; y: number };
  house: { x: number; y: number }[]; // intérieur de la morgue, de gauche à droite
  tunnelRow: number;
}

export function parse(rows: string[]): Grid {
  const h = rows.length;
  const w = rows[0].length;
  const cells: string[] = [];
  let player = { x: 0, y: 0 };
  let ghostStart = { x: 0, y: 0 };
  let door = { x: 0, y: 0 };
  const house: { x: number; y: number }[] = [];
  let tunnelRow = -1;
  for (let y = 0; y < h; y++) {
    if (rows[y].length !== w) throw new Error(`ligne ${y} de longueur ${rows[y].length}`);
    for (let x = 0; x < w; x++) {
      const c = rows[y][x];
      cells.push(c);
      if (c === 'P') player = { x, y };
      if (c === 'G') ghostStart = { x, y };
      if (c === '-') door = { x, y };
      if (c === 'h') house.push({ x, y });
      if (c === 'T') tunnelRow = y;
    }
  }
  return { w, h, cells, player, ghostStart, door, house, tunnelRow };
}
