import type { BuildingType, DishId, Good, ItemId, Job, SkillId, TechId, UnitKind, VehicleType } from '../sim/types';

// 24x24 칸에 선으로 그린 이 게임만의 그림들. 채운 부분은 class="f"로 표시한다.
const G: Record<Good, string> = {
  wood: '<path d="M4 15 15 4l5 5L9 20z"/><ellipse cx="6.5" cy="17.5" rx="3.5" ry="2" transform="rotate(45 6.500 17.5)"/>', stone: '<path d="m4 17 3-8 6-4 6 5 1 7-5 2H7zM7 9l5 3 1-7M12 12l3 7"/>',
  food: '<path d="M12 21V8M12 12q-5 0-5-5 5 0 5 5 0-5 5-5 0 5-5 5M12 18q-5 0-5-5 5 0 5 5 0-5 5-5 0 5-5 5M12 7V3"/>', meat: '<path d="M8 14q-3-6 3-9 6-2 8 3 1 6-6 8-3 1-5-2zl-4 4m0 0q-2-1-2 1t2 1q0 2 2 1t-1-2"/><circle cx="14" cy="9" r="2"/>',
  hide: '<path d="M6 4q3 2 6 0 3 2 6 0-1 4 2 6-3 2-2 6l-3-1-3 5-3-5-3 1q1-4-2-6 3-2 2-6z"/>', herb: '<path d="M12 21q0-8 6-14 2 9-6 12Q4 17 5 9q6 2 7 10"/><path d="M12 9q-1-4 1-6 2 3-1 6z"/>',
  fiber: '<path d="M5 20Q8 12 6 4m6 16q0-9 2-16m-4 16Q9 11 11 4m5 16q-1-8 3-14M5 14h13"/>', copper: '<path d="m3 18 4-9 6-3 7 6-1 6z"/><path class="f" d="m9 12 3-1 1 3-3 1zM15 14l2 1-1 2-2-1z"/>',
  iron: '<path d="m3 18 4-9 6-3 7 6-1 6z"/><path d="m7 15 3-4 3 5 3-5"/>', gem: '<path d="M12 3 5 10l7 11 7-11zM5 10h14M9 10l3 11 3-11-3-7z"/>', gold: '<circle cx="12" cy="12" r="8"/><path d="M12 7q-3 3-3 6a3 3 0 0 0 6 0q0-3-3-6z"/>',
  plank: '<path d="M3 9 17 4l4 3-14 5zM3 9v4l4 3v-4M7 16l14-5V7M10 15v4l11-4v-4"/>', brick: '<path d="M3 6h18v12H3zM3 12h18M9 6v6m6-6v6M6 12v6m6-6v6m6-6v6"/>', cloth: '<path d="M5 5h11v13q-4 3-8 0t-3 0zM16 5q4 0 4 4v8q-2 2-4 1M8 9h5M8 13h5"/>',
  leather: '<path d="M6 4h12l1 5-2 3 2 8H5l2-8-2-3z"/><path d="M9 8h6M9 16h6" stroke-dasharray="2 2"/>', bronze: '<path d="m4 16 3-7h10l3 7zM7 9l2-3h6l2 3"/>', steel: '<path d="m3 13 2-5h7l2 5zM10 19l2-5h7l2 5z"/>', powder: '<path d="M7 9h10l2 11H5zM9 9q-1-3 2-3 0-3 3-3M8 14h8"/><path class="f" d="m15 2 1 2 2 0-1.5 1.5.5 2-2-1z"/>',
};
const SKILL: Record<SkillId, string> = {
  dash: '<path d="M4 18 18 4l2 0 0 2L8 18M4 12h4M3 8h7M6 21l3-3"/>', bash: '<path d="M9 4 17 6v6q-1 5-5 8-6-4-6-10zM19 8l2-1m-2 5h3m-3 4 2 1"/>', whirl: '<path d="M12 4a8 8 0 1 1-8 8m4 0a4 4 0 1 0 4-4M12 1v6l4-3z"/>', pierce: '<path d="M3 21 16 8M13 5l7-1-1 7zM8 8l-4-4m12 16-4-4"/>',
  sweep: '<path d="M3 15q9 7 18 0M5 11q7 5 14 0M17 17l4-2-1-4"/>', leap: '<path d="M4 9q6-9 13 2M17 5v6h-6M4 20h16M8 16l-2 4m10-4 2 4m-6-5v5"/>', cleave: '<path d="M3 12a9 9 0 0 1 18 0M12 21V8m0 0q-6 0-6 5 3-1 6 0m0-5q6 0 6 5-3-1-6 0"/>', hook: '<path d="M20 4 9 15M9 9v7a4 4 0 0 1-6-1m13-1h5m-5 4h5"/>',
  frenzy: '<path d="M4 5q8 1 10 9M8 3q8 2 9 10M3 9q7 1 8 9M13 3q7 3 7 11"/>', smash: '<path d="M13 3h7v6h-7zM14 9 6 17M3 21l5-1m4 1 2-4m2 4 4-2M4 14l-2-2"/>', quake: '<path d="M12 3v9M8 8l4 4 4-4M3 16l4-1 3 3 4-3 3 3 4-2M6 21h12"/>', roar: '<path d="M4 9v6h4l5 4V5L8 9zM16 9q2 3 0 6m3-9q4 6 0 12"/>',
  steady: '<circle cx="12" cy="12" r="7"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/>', butt: '<path d="M3 15 14 9l6 2-2 4-6 0-7 4zM17 6l2-3m1 5 3-1"/>', volley: '<path d="M4 12a8 8 0 0 1 14-5l2 2m0-5v5h-5M20 12a8 8 0 0 1-14 5l-2-2m0 5v-5h5"/><circle class="f" cx="12" cy="12" r="2"/>', fan: '<path d="M4 20 12 4m0 0-3 2m3-2 1 3M4 20 19 9m0 0-4 0m4 0-2 3M4 20l9-13"/>',
  backstep: '<path d="M21 6 10 12m0 0 5 1m-5-1 3-4M9 20l-6-3 5-4M3 17h9"/>', longshot: '<path d="M2 12h18m-4-4 4 4-4 4M6 7v10M10 9v6"/>', heavy: '<path d="M5 21 15 9M9 4q8 0 11 9-3-4-8-4-1-3-3-5zM3 14l3 1m1-6 0 3"/>', wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7"/>',
  harvest: '<circle cx="12" cy="12" r="3"/><path d="M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2 2m8 8 2 2M18 6l-2 2m-8 8-2 2"/>', hammering: '<path d="M9 4h9v5H9zM13 9l-1 11M4 6l3 1M3 11h4M5 16l3-2"/>', mend: '<path d="M4 20V11l8-7 8 7v9zM12 10v8m-4-4h8"/>', brace: '<path d="M4 4v16M20 4v16M4 6l16 12M4 18 20 6"/>',
  flask: '<path d="M10 3h4v5l4 8q1 5-6 5t-6-5l4-8zM8 14h8"/><path class="f" d="M12 14q-3 3 0 5 3-2 0-5z"/>', quick: '<path d="M7 21v-6L4 11l2-1 3 2V4h2v7h1V3h2v8h1V5h2v12l-2 4M19 5h3m-3 4h3"/>', whet: '<path d="M4 18 17 5l3-1-1 3L8 18M3 21h14M19 13l1 2 2 0-2 2"/>',
};
const JOB: Record<Job, string> = { gatherer: '<path d="M6 21 15 9M8 4q8 0 12 9-4-4-9-4-1-3-3-5z"/>', builder: '<path d="M7 4h11v6H7zM12 10v11M7 6 4 7v3l3-1"/>', crafter: '<path d="M4 8h13q0 4-5 4v3l4 4H6l3-4v-3Q5 12 4 8zM17 8h4"/>', soldier: '<path d="M4 20 17 7l3-3 0 0-1 4L7 20M5 15l5 5M20 20 13 13M9 9 4 4l0 0 1 4 3 3M19 15l-5 5"/>' };
const HOUSE: Record<BuildingType, string> = {
  hall: '<path d="M3 11 12 4l9 7M5 10v10h14V10"/><path class="f" d="M12 10q-5 5 0 9 5-4 0-9z"/>', storehouse: '<path d="M4 10 12 4l8 6v10H4zM8 20v-6h8v6M8 17h8"/>', house: '<path d="M3 12 12 4l9 8M6 10v10h12V10M10 20v-5h4v5"/>', barracks: '<path d="M4 21V6l8-3 8 3v15M9 21V11l6 6m0-6-6 6"/>',
  outpost: '<path d="M8 21l2-10h4l2 10M7 11h10M12 11V9"/><path class="f" d="M12 2q-4 4 0 7 4-3 0-7z"/>', tower: '<path d="M7 21V10H5V5h3v2h2V5h4v2h2V5h3v5h-2v11zM12 13v3"/>', workshop: '<path d="M3 13 9 8v4l6-4v4l5-3v11H3zM7 16h3m4 0h3"/>', wall: '<path d="M3 8h4V5h4v3h2V5h4v3h4v12H3zM3 14h18M9 8v6m6-6v6M6 14v6m6-6v6m6-6v6"/>', gate: '<path d="M3 20V6h18v14M7 20v-7a5 5 0 0 1 10 0v7M12 8v12"/>',
  cookfire: '<path d="M4 20 18 15M6 15l14 5"/><path class="f" d="M12 4q-6 6 0 11 6-5 0-11z"/>', farm: '<path d="M3 20q9-5 18 0M4 15q8-4 16 0M12 12V4m0 4q-3 0-4-3 4 0 4 3 0-3 4-3-1 3-4 3"/>', mine: '<path d="M3 20 8 8l5-4 8 16zM9 20v-5a3 3 0 0 1 6 0v5"/>', stable: '<path d="M6 21v-7L4 11l5-6 2 1 4-2 0 5 4 5v7M9 11l2 0"/>',
  siegeyard: '<circle cx="8" cy="18" r="3"/><circle cx="17" cy="18" r="3"/><path d="M4 15h16M8 15 18 4m-8 6 8 5"/><circle class="f" cx="18" cy="4" r="2"/>', slingtower: '<path d="M7 21V11h10v10M5 11h14M9 11l6-6"/><circle class="f" cx="16" cy="4.5" r="2"/>', trap: '<path d="M3 19h18M5 19 7 9l2 10 3-13 3 13 2-10 2 10"/>',
  market: '<path d="M4 10h16l-2-5H6zM5 10v10h14V10M4 10q2 3 4 0 2 3 4 0 2 3 4 0 2 3 4 0"/>', academy: '<path d="M12 6Q8 3 3 5v14q5-2 9 1 4-3 9-1V5q-5-2-9 1zM12 6v14"/>', monument: '<path d="M6 21h12M8 18h8M9 18 11 4l1-2 1 2 2 14"/>', stage: '<path d="M3 20h18l-3-5H6zM5 15V4q3 4 7 0 4 4 7 0v11"/>',
  wonder: '<path d="M3 21h18M5 21l2-6h10l2 6M8 15l1-4h6l1 4"/><path class="f" d="M12 1q-5 5 0 9 5-4 0-9z"/>', observatory: '<path d="M4 21h16M6 21v-6h12v6M6 15a6 6 0 0 1 12 0M12 11l5-6M19 3l0 0M5 5h2M6 4v2"/>',
};
const TECH: Record<TechId, string> = {
  fire: HOUSE.cookfire, knap: '<path d="M12 3 6 12l3 9h6l3-9zM12 3l-1 9 4 9M6 12h5l7 0"/>', cord: '<path d="M5 4q14 4 0 8t0 8M19 4Q5 8 19 12t0 8"/>', frame: '<path d="M4 21V9l8-6 8 6v12M4 9h16M4 21 20 9M20 21 4 9"/>', track: '<path class="f" d="M8 13q-3 1-2 4 2 2 3-1zM16 7q-3 1-2 4 2 2 3-1z"/><path d="M5 10l1 1m3-2v2m4-7 1 1m3-2v2"/>',
  kiln: '<path d="M4 20V12a8 8 0 0 1 16 0v8zM9 20v-4a3 3 0 0 1 6 0v4M12 4V2"/>', mining: HOUSE.mine, bronze: G.bronze, wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3v6m0 6v6M3 12h6m6 0h6"/>', writing: '<path d="M19 3Q9 5 7 16l-2 5M7 16q9 0 12-13M10 21h9"/>', trade: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>',
  tame: HOUSE.stable, gunpowder: G.powder, ironwork: G.steel, siegecraft: HOUSE.siegeyard, calendar: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>', arts: '<path d="M12 3a9 9 0 1 0 0 18q3 0 2-3t3-3h2q3-1 2-5-2-7-9-7z"/><circle class="f" cx="8" cy="9" r="1.3"/><circle class="f" cx="13" cy="7" r="1.3"/><circle class="f" cx="7" cy="14" r="1.3"/>', drill: '<path d="M6 21V7l3-4v18M15 21V7l3-4v18M4 12h16"/>',
};
const DISH: Record<DishId, string> = { roast: '<path d="M3 21 21 3"/><circle cx="8" cy="16" r="3"/><circle cx="12.5" cy="11.5" r="3"/><circle cx="17" cy="7" r="3"/>', stew: '<path d="M3 11h18q0 9-9 9t-9-9zM8 8q-2-2 0-5m4 5q-2-2 0-5m4 5q-2-2 0-5"/>', bread: '<path d="M4 14q-2-7 8-8 10 1 8 8v5H4zM8 10l2 3m2-4 2 3m2-2 1 2"/>', tea: '<path d="M4 10h13v5q0 5-6 5t-7-5zM17 11q4 0 4 3t-4 3M8 7q-2-2 0-4m4 4q-2-2 0-4"/>', feast: '<path d="M2 18h20M4 18q0-9 8-9t8 9M12 9V6M9 21h6"/><circle class="f" cx="12" cy="5" r="1.5"/>' };
const ITEM: Record<string, string> = {
  blade: '<path d="M8 16 19 3l2 0 0 3L10 18M5 13l6 6M3 21l4-4"/>', spear: '<path d="M3 21 15 9M13 6l8-3-3 8z"/>', cleaver: '<path d="M6 21 15 7M12 4q7-3 9 5-4-1-7 3-1-4-2-8z"/>', maul: '<path d="M11 3h9v8h-9zM13 11 5 21"/>', bow: '<path d="M6 3q14 4 14 18M6 3l14 18M3 14 14 7m0 0-4 0m4 0-1 4"/>', gun: '<path d="M2 17 5 12h14l3-1v-2H9L3 12zM11 12v3h3v-3"/>',
  head: '<path d="M4 15a8 9 0 0 1 16 0v3H4zM12 6v12M4 15h16"/>', body: '<path d="M8 4 3 7l2 5 2-1v9h10v-9l2 1 2-5-5-3q-4 4-8 0z"/>', feet: '<path d="M7 3h6v9l6 4q2 1 1 4H7zM7 16h6"/>', cloak: '<path d="M9 4h6l5 16q-8-3-16 0zM9 4l3 4 3-4M12 8v10"/>', axe: '<path d="M7 21 15 6M12 4q5-3 8 1l-3 6q-3-2-6-1z"/>', pick: '<path d="M6 21 14 7M5 7q8-6 16 3-5-3-8-3-4 0-8 0z"/>', hammer: '<path d="M9 4h10v5H9zM14 9 8 21"/>',
  fang: '<path d="M6 4q7 1 12 3-1 9-9 14 2-8-3-17z"/>', shell: '<path d="M12 20 3 11q2-7 9-7t9 7zM12 20V4M12 20 7 6m5 14 5-14"/>', ember: '<path d="M10 3h4v4q5 2 5 8a7 6 0 0 1-14 0q0-6 5-8z"/><path class="f" d="M12 10q-4 4 0 8 4-4 0-8z"/>', feather: '<path d="M4 21 16 8M7 18Q4 9 19 3q2 12-12 15zM11 13h5"/>', potion: '<path d="M10 3h4v4q5 2 5 8a7 6 0 0 1-14 0q0-6 5-8zM6 14h12"/>', ammo: '<circle class="f" cx="8" cy="9" r="3"/><circle class="f" cx="16" cy="9" r="3"/><circle class="f" cx="12" cy="16" r="3"/>',
};
const UNIT: Partial<Record<UnitKind, string>> = { pikeman: ITEM.spear, archer: ITEM.bow, bulwark: SKILL.bash, musketeer: ITEM.gun };
const RIDE: Record<VehicleType, string> = { horse: HOUSE.stable, cart: '<path d="M2 8h15v7H2zM17 12h5"/><circle cx="7" cy="18" r="3"/><circle cx="14" cy="18" r="3"/>', ram: '<path d="M3 15 7 6h10l4 9M2 11h17"/><path class="f" d="M19 9l3 2-3 2z"/><circle cx="7" cy="18" r="2.5"/><circle cx="17" cy="18" r="2.5"/>', catapult: HOUSE.siegeyard };
const UI = {
  bag: '<path d="M5 9h14l1 12H4zM8 9a4 5 0 0 1 8 0M9 14h6"/>', map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/>', trophy: '<path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H3q0 5 4 5m10-5h4q0 5-4 5M12 14v4m-4 3h8"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3M6 6l2 2m8 8 2 2M18 6l-2 2m-8 8-2 2"/>',
  lock: '<path d="M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3"/>', shield: '<path d="M12 3 5 6v6q0 6 7 9 7-3 7-9V6z"/>', skull: '<path d="M5 12a7 8 0 1 1 14 0l-2 4v4H7v-4z"/><circle class="f" cx="9.5" cy="12" r="1.5"/><circle class="f" cx="14.5" cy="12" r="1.5"/>', sun: TECH.calendar, moon: '<path d="M16 3a9 9 0 1 0 5 12Q12 15 16 3z"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l4 2"/>',
  warm: HOUSE.cookfire, fed: DISH.stew, up: '<path d="m5 13 7-8 7 8M12 5v15"/>', book: HOUSE.academy, speed: SKILL.wind, heart: '<path d="M12 20Q2 13 5 7q4-4 7 1 3-5 7-1 3 6-7 13z"/>', attack: JOB.soldier, guard: '<path d="M12 3 5 6v6q0 6 7 9 7-3 7-9V6z"/>', follow: '<circle cx="12" cy="6" r="3"/><path d="M6 21q0-9 6-9t6 9"/>', auto: '<path d="M3 11 12 4l9 7M6 10v10h12V10"/>', squad: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2 20q0-7 6-7t6 7M15 14q6-1 7 6"/>', hand: SKILL.quick,
};

export type IconName = keyof typeof UI;
const wrap = (body: string, cls = '') => `<svg class="ico${cls && ` ${cls}`}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
export const goodIcon = (g: Good, cls = '') => wrap(G[g], `g-${g} ${cls}`);
export const skillIcon = (s: SkillId) => wrap(SKILL[s]);
export const jobIcon = (j: Job) => wrap(JOB[j]);
export const buildingIcon = (b: BuildingType) => wrap(HOUSE[b]);
export const techIcon = (t: TechId) => wrap(TECH[t]);
export const dishIcon = (d: DishId) => wrap(DISH[d]);
export const itemIcon = (i: ItemId | 'potion' | 'ammo') => wrap(ITEM[i.replace(/\d$/, '')]);
export const slotIcon = (s: string) => wrap(ITEM[s === 'weapon' ? 'blade' : s === 'charm' ? 'ember' : s], 'empty');
export const unitIcon = (u: UnitKind) => wrap(UNIT[u] ?? UI.skull);
export const vehicleIcon = (v: VehicleType) => wrap(RIDE[v]);
export const uiIcon = (n: IconName) => wrap(UI[n]);
