// Lógica pura del juego (sin DOM): reto diario, equipos de los rivales (Red, Cynthia), IA y combate.
// Todo es determinista: misma fecha + mismas elecciones = mismo combate.
import {Battle, Dex} from '@pkmn/sim';
import {TeamGenerators} from '@pkmn/randoms';
import {BALANCE} from './balance.js';
import {dayNumber, retoBoss, rotationAt, addDays} from './roster.js';

export {dayNumber, retoBoss, rotationAt, ROSTER_MAX} from './roster.js';

export const FORMAT = 'gen9customgame';
export const POOL_SIZE = 6;
export const TEAM_SIZE = 6;
const dex = Dex.forGen(9);
const toID = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// El reto cambia para todo el mundo a la vez: a medianoche (00:00) hora de España.
export const RESET_HOUR = 0;
const madrid = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'});
const madridParts = d => Object.fromEntries(madrid.formatToParts(d).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));

// Fecha del reto vigente en el instante `d`.
export function today(d = new Date()) {
  const p = madridParts(new Date(d.getTime() - RESET_HOUR * 36e5));
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

// Milisegundos hasta el próximo reto.
// ponytail: ignora el día del cambio de hora (el contador se desvía 1 h ese día).
export function msToNext(d = new Date()) {
  const p = madridParts(d);
  const since = (((p.hour - RESET_HOUR) % 24 + 24) % 24) * 3600 + p.minute * 60 + p.second;
  return (86400 - since) * 1000 - d.getMilliseconds();
}

// FNV-1a → 4 palabras de 16 bits, formato de semilla de Showdown.
export function seedFor(text) {
  const out = [];
  for (let k = 0; k < 4; k++) {
    let h = 0x811c9dc5;
    for (const c of `${text}#${k}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    out.push((h >>> 0) & 0xffff);
  }
  return out;
}

// Modo Liga Pokémon: equipo aleatorio de Gen 1-9 y 5 rivales seguidos (4 del Alto Mando y el Campeón)
// elegidos cada día entre los de Redle. Entre combate y combate tu equipo se cura.
export const LEAGUE = {id: 'liga', gens: [1, 9], maxEVs: 508, team: [], rounds: 5, gimmicks: ['tera', 'mega', 'dynamax']};
export function leagueLineup(date) {
  const r = rng(`liga:${date}`), ids = activeIds(date);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return ids.slice(0, LEAGUE.rounds);
}
// Desde el 6-11, a la Liga llegas entrenado al máximo, como sus rivales: es el final de la aventura.
export const leaguePool = date => pool(`liga:${date}`, {...LEAGUE, trained: date >= PICK_FROM, rule: poolRule(date, 'blue')}); // Gravedad no es clima: igual contra todos

// Reglas del día: el mismo giro para todos los combates de ese día (o ninguno). Si el rival trae su
// propio clima (granizo de Red), las reglas de clima no se aplican contra él.
// Los dobles del domingo no tienen regla del día: la gracia es la sinergia de cada dupla.
export const RULES = ['inverse', 'trickroom', 'gravity', 'sun', 'rain', 'sand', 'snow'];
const RULE_WEATHER = {sun: 'sunnyday', rain: 'raindance', sand: 'sandstorm', snow: 'snowscape'};
export function ruleFor(date, boss) {
  if (boss === DOUBLES.id) return 'none';
  const r = rng(`regla:${date}`)();
  const rule = r < 0.4 ? 'none' : RULES[Math.floor((r - 0.4) / 0.6 * RULES.length)];
  return RULE_WEATHER[rule] && BOSSES[boss]?.weather ? 'none' : rule;
}
// Combate inverso: la tabla de tipos al revés (regla oficial de Showdown, que @pkmn/sim no trae).
const INVERSE = {name: 'Inverse Battle', effectType: 'Condition',
  onFieldStart() { this.add('-fieldstart', 'move: Inverse Battle'); },
  onNegateImmunity: false, onEffectivenessPriority: 1,
  onEffectiveness(typeMod, target, type, move) {
    if (move && move.id === 'freezedry' && type === 'Water') return;
    if (move && !this.dex.getImmunity(move, type)) return 1;
    return -typeMod;
  }};
function applyRule(battle, rule) {
  const holder = battle.p2.pokemon[0];
  if (RULE_WEATHER[rule]) {
    battle.field.setWeather(RULE_WEATHER[rule], holder);
    battle.field.weatherState.duration = 0;
  } else if (rule !== 'none') {
    if (rule === 'inverse') battle.dex.data.Conditions.inversebattle ||= INVERSE;
    const id = rule === 'inverse' ? 'inversebattle' : rule;
    battle.field.addPseudoWeather(id, holder);
    battle.field.pseudoWeather[id].duration = 0; // 0 = no se acaba
  }
}

const NOT_ALLOWED = new Set(['Restricted Legendary', 'Sub-Legendary', 'Mythical', 'Ultra Beast']);

// Los 6 Pokémon del día contra `boss`: sets de Random Battle Gen 9 de Showdown, sin legendarios,
// solo de las generaciones del rival (Red: Gen 1-2; Cynthia: Gen 1-4), a nivel 100.
// Equipo número `i` de ese día y rival (0 = el sorteo normal; los demás, sorteos alternativos).
// Dobles desde el 8-11-2026: tu equipo sin EVs (el primer domingo se ganó el 79 %: la IA de dobles se deja explotar más).
const DOUBLES_HARD_FROM = '2026-11-08';
// Desde el 6-12-2026, un pelín más fácil: 128 EVs repartidos al azar (con 0 se ganaba el 29 %; con 252, el 79 %).
const DOUBLES_EVS = {from: '2026-12-06', maxEVs: 128};
const doublesEVs = date => (date >= DOUBLES_EVS.from ? DOUBLES_EVS.maxEVs : date >= DOUBLES_HARD_FROM ? 0 : DOUBLES.maxEVs);
// `more`: cambios sobre los datos del rival (p. ej., sin EVs en el reto del día). No cambia qué Pokémon salen.
export const poolFor = (boss, date, i = 0, more = {}) => pool(i ? `${boss}:${date}~${i}` : `${boss}:${date}`,
  {...configOf(boss), ...(boss === DOUBLES.id ? {maxEVs: doublesEVs(date)} : {}), rule: poolRule(date, boss), ...more, team: teamOf(boss, date)});
// La regla del día para la que se reparte el equipo (desde el 1-12-2026; antes, los equipos no la tenían en cuenta).
const RULE_AWARE_FROM = '2026-12-01';
const poolRule = (date, boss) => (/^\d{4}-\d\d-\d\d$/.test(date) && date >= RULE_AWARE_FROM ? ruleFor(date, boss) : 'none');
// Equipo del día: el sorteo normal salvo que la tabla de equilibrio (balance.js) diga que era casi imposible o
// demasiado fácil; entonces, el sorteo alternativo que sí cae en el rango. Ver scripts/build-balance.mjs.
export const dailyPool = (date, boss = 'red') => poolFor(boss, date, BALANCE[`${boss}:${date}`] || 0);

// ---------- Reto del día (desde el 5-11-2026) ----------
// Cada día un rival protagonista, el mismo para todo el mundo, que se juega antes que los demás. El 5-11 (estreno) te
// tocaban 8 Pokémon y elegías 6; desde el 6-11 el reto son los 6 del día de ese rival, los mismos para todos (el primer
// día se ganó el 92 %: con 8 para elegir siempre había un equipazo). Elegir 6 de 8 pasa al resto de campeones.
export const RETO = {id: 'reto', from: '2026-11-05'};
// La rueda de rivales del reto (y, desde el 7-12-2026, la rotación de campeones) está en roster.js.
export const retoOpen = date => date >= RETO.from;
// Desde el 2-12-2026 el reto se juega en dos modos, cada uno con sus 3 intentos, su clasificación y su % de victorias:
// Difícil (el de siempre, modo 'reto': tus 6 sin EVs) y Normal (modo 'normal': los mismos 6, entrenados como los de un
// jugador de competitivo, ver competitive). Los rivales son los mismos en los dos.
export const NORMAL = {id: 'normal'};
export const isReto = mode => mode === RETO.id || mode === NORMAL.id;
// Desde el 6-11, contra cualquier campeón tus Pokémon llegan sin EVs (IVs perfectos) y, salvo en el reto, te tocan 8
// para elegir 6. En la Liga, en cambio, llegas entrenado al máximo, como sus rivales (ver leaguePool).
export const PICK_FROM = '2026-11-06';
export const PICK = {size: 8, pick: TEAM_SIZE};
// 8 para elegir: los 6 del día (los de la tabla de equilibrio) y 2 más de los sorteos 9-11, sin repetir Pokémon.
const balanced = (boss, date, more) => poolFor(boss, date, BALANCE[`${boss}:${date}`] || 0, more);
function eight(boss, date, more) {
  const six = balanced(boss, date, more), have = new Set(six.map(s => dex.species.get(s.species).baseSpecies));
  const extra = [9, 10, 11].flatMap(i => poolFor(boss, date, i, more)).filter(s => {
    const base = dex.species.get(s.species).baseSpecies;
    return !have.has(base) && have.add(base);
  });
  return [...six, ...extra.slice(0, PICK.size - six.length)];
}
// `date` puede ser una clave de práctica (equipo al azar): entonces el rival se pasa aparte.
export function retoPool(date, boss = retoBoss(date), mode = RETO.id) {
  const more = mode === NORMAL.id ? {trained: 'competitive'} : {};
  return date >= PICK_FROM ? balanced(boss, date, {maxEVs: 0, ...more}) : eight(boss, date, more);
}
// Tu equipo contra un campeón fuera del reto: desde el 6-11, 8 sin EVs para elegir 6.
export const bossPool = (date, boss, normal = false) => (date >= PICK_FROM ? eight(boss, date, {maxEVs: 0, ...(normal ? {trained: 'competitive'} : {})}) : dailyPool(date, boss));
// Normal contra el resto de campeones (desde el 8-12-2026, como en el reto): el modo <campeón>n (bluen, leonn…), con los
// mismos 8 para elegir pero entrenados como en competitivo; su guardado, intentos y ranking van aparte. El modo con el
// nombre del campeón a secas es Difícil, el de siempre.
export const champNormal = id => id + 'n';
export const champOf = mode => (BOSSES[mode] ? mode : typeof mode === 'string' && mode.endsWith('n') && BOSSES[mode.slice(0, -1)] ? mode.slice(0, -1) : null);
export const isChampNormal = mode => !BOSSES[mode] && !!champOf(mode);

// Equipo de cualquier modo en un día (para el Salón de la Fama y la Pokédex, que salen del historial).
export const poolOf = (mode, date) => (mode === 'liga' ? leaguePool(date) : isReto(mode) ? retoPool(date, retoBoss(date), mode)
  : mode === DOUBLES.id ? dailyPool(date, mode) : bossPool(date, champOf(mode), isChampNormal(mode)));
// Todos los Pokémon que te pueden tocar en cualquier modo, sin repetir formas, en orden de Pokédex.
let dexCache;
export function pokedexList() {
  if (dexCache) return dexCache;
  const seed = [1, 2, 3, 4], ids = [...Object.keys(TeamGenerators.getTeamGenerator('gen9randombattle', seed).randomSets),
    ...Object.keys(TeamGenerators.getTeamGenerator('gen9randomdoublesbattle', seed).randomDoublesSets),
    ...Object.keys(TeamGenerators.getTeamGenerator('gen8randombattle', seed).randomSets)];
  const list = new Map();
  for (const id of ids) {
    const sp = dex.species.get(id);
    if (sp.bst < 420 || sp.tags.some(t => NOT_ALLOWED.has(t))) continue;
    const base = dex.species.get(sp.baseSpecies);
    list.set(base.name, {name: base.name, num: base.num, gen: base.gen});
  }
  return (dexCache = [...list.values()].sort((a, b) => a.num - b.num));
}

function pool(key, {gens: [lo, hi], team, maxEVs, maxIVs = 31, format = 9, gimmicks = [], doubles = false, trained = false, rule = 'none', shareGimmick = false}) {
  const gen = TeamGenerators.getTeamGenerator(`gen${format}random${doubles ? 'doubles' : ''}battle`, seedFor(`pool:${key}`));
  const dex = Dex.forGen(format);
  const sets = doubles ? gen.randomDoublesSets : gen.randomSets; // cada formato tiene su propia lista de Pokémon
  const taken = new Set(team.map(s => dex.species.get(s.species).baseSpecies));
  // ponytail: corte por stats base; afinar con datos de partidas reales
  const candidates = Object.keys(sets).map(id => dex.species.get(id))
    .filter(sp => sp.gen >= lo && sp.gen <= hi && sp.bst >= 420 && !sp.tags.some(t => NOT_ALLOWED.has(t)) && !taken.has(sp.baseSpecies));
  const r = rng(`pick:${key}`), out = [], seen = new Set();
  // Contra quien megaevoluciona, el primero de tu equipo también puede hacerlo (y luckyGimmick le da su megapiedra).
  const megas = shareGimmick && gimmicks.includes('mega') ? candidates.filter(sp => (sp.otherFormes || []).map(f => dex.species.get(f)).some(f => f.isMega && f.requiredItem && f.isNonstandard !== 'Future')) : []; // las de X/Y y ROZA (las de Leyendas Z-A aún no tienen sprites)
  while (out.length < POOL_SIZE) {
    const list = !out.length && megas.length ? megas : candidates, sp = list[Math.floor(r() * list.length)];
    if (seen.has(sp.baseSpecies)) continue;
    seen.add(sp.baseSpecies);
    const set = gen.randomSet(sp.name, {}, out.length === 0, doubles);
    if (!gimmicks.includes('tera')) noTeraBlast(set, sets[sp.id], key);
    if (rule === 'gravity') noGravityMoves(set, sets[sp.id], dex);
    out.push({...set, level: 100, gigantamax: false, ...wildTraining(set, key, maxEVs, maxIVs), ...(trained === 'competitive' ? competitive(set, rule) : trained ? tailored(set) : {})});
  }
  luckyGimmick(out, key, gimmicks, dex, shareGimmick);
  return out;
}

// Sin Teracristalización, Teraexplosión es un Ataque Normal de 80 sin más: se cambia por otro ataque del mismo
// Pokémon en Random Battle. Solo desde el 14-10-2026, para que los combates guardados y repeticiones anteriores cuadren.
const NO_TERA_BLAST_FROM = '2026-10-14';
function noTeraBlast(set, data, key) {
  const date = key.split(':')[1];
  if (/^\d{4}-\d\d-\d\d$/.test(date) && date < NO_TERA_BLAST_FROM) return;
  const i = set.moves.findIndex(m => toID(m) === 'terablast');
  if (i < 0) return;
  const has = new Set(set.moves.map(toID));
  const other = (data?.sets || []).flatMap(s => s.movepool).find(m => !has.has(toID(m)) && toID(m) !== 'terablast');
  if (other) set.moves[i] = other;
}

// Con Gravedad no se pueden usar los ataques de salto o vuelo (Patada Salto Alta, Vuelo, Bote…): si a tu Pokémon le toca
// uno, se cambia por otro de su set de Random Battle, mejor del mismo tipo y que haga daño (el Hitmonlee de Patada Salto
// Alta pasa a Close Combat). Antes, un día de Gravedad te podía tocar un Pokémon sin su ataque principal.
function noGravityMoves(set, data, dex) {
  const banned = m => dex.moves.get(m).flags.gravity;
  const pool = [...new Set((data?.sets || []).flatMap(s => s.movepool))].filter(m => !banned(m));
  set.moves = set.moves.map(m => {
    if (!banned(m)) return m;
    const old = dex.moves.get(m), free = pool.filter(x => !set.moves.some(y => toID(y) === toID(x)));
    const hits = x => dex.moves.get(x).category !== 'Status';
    return free.find(x => hits(x) && dex.moves.get(x).type === old.type) || free.find(hits) || free[0] || m;
  });
}

// Un 5 % de que a uno de tus Pokémon le toque su megapiedra o su forma Gigamax (según lo que permita el
// combate). Como mucho un Pokémon así por equipo.
export const GIMMICK_CHANCE = 0.05;
// Contra los campeones que comparten mecanismo (shareGimmick), siempre: tu megapiedra o tu cristal Z.
const Z_CRYSTAL = Object.fromEntries(Dex.forGen(9).items.all().filter(i => i.zMoveType && !i.zMoveFrom).map(i => [i.zMoveType, i.name]));
function luckyGimmick(team, key, gimmicks, dex, sure) {
  const r = rng(`gimmick:${key}`);
  if (r() >= (sure ? 1 : GIMMICK_CHANCE)) return;
  // El cristal Z del tipo de su ataque con STAB que más pega (o del que más pega, si no tiene).
  const zOf = set => {
    const hits = set.moves.map(m => dex.moves.get(m)).filter(m => m.category !== 'Status' && m.basePower > 1);
    const stab = hits.filter(m => dex.species.get(set.species).types.includes(m.type));
    const best = (stab.length ? stab : hits).sort((a, b) => b.basePower - a.basePower)[0];
    return best && Z_CRYSTAL[best.type];
  };
  const megaOf = set => dex.species.get(set.species).otherFormes?.map(f => dex.species.get(f)).find(f => f.isMega && f.requiredItem && (!sure || f.isNonstandard !== 'Future'));
  const gmaxOf = set => dex.species.get(`${set.species}-Gmax`).exists;
  const options = [
    ...(gimmicks.includes('mega') ? team.filter(megaOf).map(set => () => { set.item = megaOf(set).requiredItem; }) : []),
    ...(gimmicks.includes('dynamax') ? team.filter(gmaxOf).map(set => () => { set.gigantamax = true; }) : []),
    ...(gimmicks.includes('zmove') ? team.filter(zOf).map(set => () => { set.item = zOf(set); }) : []),
  ];
  if (options.length) options[Math.floor(r() * options.length)]();
}

// Entrenado al máximo (la Liga, desde el 6-11): 252 EVs en su estadística de ataque y en Velocidad, 4 en PS, y naturaleza
// a juego, como los equipos de los rivales.
function tailored(set) {
  const count = cat => set.moves.filter(m => dex.moves.get(m).category === cat).length, phys = count('Physical') >= count('Special');
  return {evs: {hp: 4, atk: phys ? 252 : 0, def: 0, spa: phys ? 0 : 252, spd: 0, spe: 252}, nature: phys ? 'Adamant' : 'Modest'};
}

// Modo Normal del reto: entrenado como lo haría un jugador de competitivo, según el papel de su set de Random Battle.
// 508 EVs (252 + 252 + 4) donde le sirven y naturaleza a juego: los atacantes rápidos, a Ataque (o Ataque Especial) y
// Velocidad; los rompemuros, igual pero con naturaleza de Ataque; los atacantes lentos, a PS y Ataque; los de apoyo y
// los defensivos, a PS y a su defensa más floja. IVs perfectos salvo los que Random Battle ya deja a 0: el Ataque de los
// especiales (por Juego Sucio y la confusión) y la Velocidad de los de Espacio Raro. Con Espacio Raro como regla del día,
// todos van lo más lentos posible: así es como se juega.
const ROLE_SPREAD = {'Bulky Support': 'wall', 'Bulky Setup': 'wall', 'Bulky Attacker': 'tank', 'AV Pivot': 'tank', 'Fast Support': 'support', Wallbreaker: 'breaker'};
function competitive(set, rule) {
  const count = cat => set.moves.filter(m => dex.moves.get(m).category === cat).length, phys = count('Physical') >= count('Special');
  const base = dex.species.get(set.species).baseStats, atk = phys ? 'atk' : 'spa', guard = base.def <= base.spd ? 'def' : 'spd';
  const slow = rule === 'trickroom' || set.ivs?.spe === 0, kind = ROLE_SPREAD[set.role] || 'fast';
  const [a, b, c, plus] = kind === 'wall' ? ['hp', guard, guard === 'def' ? 'spd' : 'def', guard]
    : kind === 'tank' || slow ? ['hp', atk, 'spd', atk]
    : kind === 'support' ? ['hp', 'spe', 'def', 'spe']
    : [atk, 'spe', 'hp', kind === 'breaker' ? atk : 'spe'];
  const minus = slow ? 'spe' : phys ? 'spa' : 'atk';
  return {evs: ev(a, b, c), ivs: {...IV31, atk: phys || set.ivs?.atk !== 0 ? 31 : 0, spe: slow ? 0 : 31},
    nature: dex.natures.all().find(n => n.plus === plus && n.minus === minus).name};
}

// Generador pseudoaleatorio pequeño y determinista (mulberry32) a partir de un texto.
function rng(text) {
  let t = seedFor(text).reduce((h, x) => Math.imul(h ^ x, 0x01000193) >>> 0, 0x811c9dc5);
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const NATURES = ['Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax', 'Timid', 'Hasty', 'Serious',
  'Jolly', 'Naive', 'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash', 'Calm', 'Gentle', 'Sassy', 'Careful', 'Quirky'];

// Tus Pokémon van "sin entrenar a conciencia": IVs al azar (0-31), entre 0 y 508 EVs repartidos al azar
// en bloques de 4 (máx. 252 por stat) y naturaleza al azar. Red los tiene perfectos y bien colocados:
// esa es la desventaja, no el nivel. Determinista por día y especie.
// Desde el 18-10-2026 tus IVs son perfectos (31); los EVs y la naturaleza siguen al azar. Los IVs se sortean igual
// para que los EVs y naturalezas de cada día no cambien, y los días anteriores se reproducen tal cual.
const PERFECT_IVS_FROM = '2026-10-18', FULL_EVS_FROM = '2026-10-24', HALF_EVS_FROM = '2026-10-30';
export function wildTraining(set, date, maxEVs = 508, maxIVs = 31) {
  const r = rng(`training:${date}:${set.species}`);
  const day = String(date).match(/\d{4}-\d\d-\d\d/)?.[0];
  const ivs = Object.fromEntries(STATS.map(s => [s, Math.floor(r() * (maxIVs + 1))]));
  if (!day || day >= PERFECT_IVS_FROM) for (const s of STATS) ivs[s] = 31;
  const evs = Object.fromEntries(STATS.map(s => [s, 0]));
  // Desde el 30-10-2026, medio entrenado: 252 EVs repartidos al azar (con los 508 del 24 al 29 se ganaba el 75 %).
  // Del 24 al 29, los 508. Antes, un total al azar entre 0 y el tope de cada rival.
  const full = !day || day >= FULL_EVS_FROM, half = !day || day >= HALF_EVS_FROM;
  for (let left = half ? Math.min(63, Math.floor(maxEVs / 4)) : full ? 127 : Math.floor(r() * (maxEVs / 4 + 1)); left > 0;) {
    const s = STATS[Math.floor(r() * 6)];
    if (evs[s] < 252) { evs[s] += 4; left--; }
  }
  return {ivs, evs, nature: NATURES[Math.floor(r() * NATURES.length)]};
}

const ev = (a, b, c = 'hp') => ({hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, [a]: 252, [b]: 252, [c]: 4});
const IV31 = {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31};
const mon = (species, item, ability, nature, evs, moves) => ({name: species, species, item, ability, nature, evs, ivs: IV31, moves, level: 100, gender: ''});

// Equipos de los rivales tal cual en los juegos (especie, habilidad y ataques: de las decompilaciones
// de pret para Gen 2-4 y de Serebii para Iris y Leon). Para que sean más duros: nivel 100,
// IVs 31, EVs y naturaleza acordes a su set (en el juego llevan IVs 30, sin EVs y a nivel 58-88), y un
// objeto equipado cada uno (en el juego solo Pikachu lleva Bola Luminosa y Garchomp Baya Zidra; se mantienen).
// `weather`: clima fijo del escenario
// (en la cima del Monte Plateado de HGSS graniza siempre: daña a los que no son Hielo y Ventisca no falla).
// Los Pokémon de la revancha de Lance en HGSS (ver BOSSES.lance).
const LR = {
  gyarados: mon('Gyarados', 'Leftovers', 'Intimidate', 'Adamant', ev('atk', 'spe'), ['Thunder Wave', 'Ice Fang', 'Waterfall', 'Dragon Dance']),
  salamence: mon('Salamence', 'Lum Berry', 'Intimidate', 'Naive', ev('atk', 'spe', 'spa'), ['Flamethrower', 'Shadow Claw', 'Dragon Claw', 'Rest']),
  garchomp: mon('Garchomp', 'Life Orb', 'Sand Veil', 'Jolly', ev('atk', 'spe'), ['Swords Dance', 'Outrage', 'Earthquake', 'Roar']),
  altaria: mon('Altaria', 'Leftovers', 'Natural Cure', 'Modest', ev('hp', 'spa', 'def'), ['Perish Song', 'Dragon Breath', 'Double Team', 'Hyper Beam']),
  charizard: mon('Charizard', 'Expert Belt', 'Blaze', 'Naive', ev('spa', 'spe', 'atk'), ['Flamethrower', 'Air Slash', 'Dragon Claw', 'Hyper Beam']),
  dragonite: mon('Dragonite', 'Sitrus Berry', 'Inner Focus', 'Modest', ev('spa', 'spe', 'hp'), ['Fire Blast', 'Safeguard', 'Draco Meteor', 'Hyper Beam']),
};

// rematch: su equipo de revancha de los juegos, para las temporadas en que vuelve con él (ROTATIONS en roster.js).
// Mismas reglas que los equipos de siempre: especie, habilidad y ataques del juego; el objeto del juego si lo llevaba y,
// si no, uno acorde; nivel 100, IVs 31, y EVs y naturaleza a juego.
export const BOSSES = {
  blue: {
    // HGSS, líder de Ciudad Verde (pret/pokeheartgold). Antiguo Campeón de Kanto.
    id: 'blue', name: 'Blue', gens: [1, 1], maxEVs: 252,
    team: [
      mon('Pidgeot', 'Sitrus Berry', 'Keen Eye', 'Naive', ev('atk', 'spe', 'spa'), ['Return', 'Whirlwind', 'Air Slash', 'Mirror Move']),
      mon('Exeggutor', 'Leftovers', 'Chlorophyll', 'Modest', ev('hp', 'spa', 'spd'), ['Leaf Storm', 'Psychic', 'Hypnosis', 'Trick Room']),
      mon('Arcanine', 'Life Orb', 'Intimidate', 'Adamant', ev('atk', 'spe'), ['Roar', 'Dragon Pulse', 'Flare Blitz', 'Extreme Speed']),
      mon('Rhydon', 'Eviolite', 'Rock Head', 'Adamant', ev('hp', 'atk', 'def'), ['Megahorn', 'Stone Edge', 'Thunder Fang', 'Earthquake']),
      mon('Gyarados', 'Leftovers', 'Intimidate', 'Adamant', ev('atk', 'spe'), ['Ice Fang', 'Waterfall', 'Dragon Dance', 'Return']),
      mon('Machamp', 'Choice Band', 'No Guard', 'Adamant', ev('hp', 'atk'), ['Dynamic Punch', 'Earthquake', 'Stone Edge', 'Thunder Punch']),
    ],
  },
  red: {
    // maxEVs / maxIVs: topes de EVs e IVs al azar de tu equipo, las palancas de dificultad por rival.
    id: 'red', name: 'Red', gens: [1, 2], maxEVs: 252, weather: 'hail',
    team: [
      mon('Pikachu', 'Light Ball', 'Static', 'Hasty', ev('atk', 'spe', 'spa'), ['Volt Tackle', 'Iron Tail', 'Quick Attack', 'Thunderbolt']),
      mon('Lapras', 'Leftovers', 'Shell Armor', 'Modest', ev('hp', 'spa', 'spd'), ['Blizzard', 'Brine', 'Psychic', 'Body Slam']),
      mon('Snorlax', 'Leftovers', 'Thick Fat', 'Brave', ev('hp', 'atk', 'spd'), ['Shadow Ball', 'Crunch', 'Blizzard', 'Giga Impact']),
      mon('Venusaur', 'Black Sludge', 'Overgrow', 'Modest', ev('hp', 'spa', 'spd'), ['Sludge Bomb', 'Giga Drain', 'Sleep Powder', 'Frenzy Plant']),
      mon('Charizard', 'Life Orb', 'Blaze', 'Naive', ev('spa', 'spe', 'atk'), ['Flare Blitz', 'Air Slash', 'Blast Burn', 'Dragon Pulse']),
      mon('Blastoise', 'Assault Vest', 'Torrent', 'Modest', ev('hp', 'spa', 'spd'), ['Focus Blast', 'Hydro Cannon', 'Blizzard', 'Flash Cannon']),
    ],
  },
  lance: {
    // HGSS, primer combate contra el Campeón (pret/pokeheartgold): el clásico, con sus tres Dragonite.
    id: 'lance', name: 'Lance', gens: [1, 2], maxEVs: 100, maxIVs: 24,
    team: [
      mon('Gyarados', 'Leftovers', 'Intimidate', 'Adamant', ev('atk', 'spe'), ['Flail', 'Dragon Pulse', 'Waterfall', 'Ice Fang']),
      mon('Dragonite', 'Life Orb', 'Inner Focus', 'Naive', ev('atk', 'spe', 'spa'), ['Thunder Wave', 'Dragon Rush', 'Thunder', 'Hyper Beam']),
      mon('Dragonite', 'Expert Belt', 'Inner Focus', 'Naive', ev('atk', 'spe', 'spa'), ['Thunder Wave', 'Dragon Rush', 'Blizzard', 'Hyper Beam']),
      mon('Aerodactyl', 'Life Orb', 'Pressure', 'Jolly', ev('atk', 'spe'), ['Aerial Ace', 'Crunch', 'Rock Slide', 'Thunder Fang']),
      mon('Charizard', 'Expert Belt', 'Blaze', 'Naive', ev('atk', 'spe', 'spa'), ['Shadow Claw', 'Air Slash', 'Dragon Claw', 'Fire Fang']),
      mon('Dragonite', 'Sitrus Berry', 'Inner Focus', 'Naive', ev('atk', 'spa', 'spe'), ['Fire Blast', 'Safeguard', 'Outrage', 'Hyper Beam']),
    ],
    // Hasta el 14-10-2026 se jugó con su equipo de revancha: se conserva para que los combates guardados y las
    // repeticiones de esos días cuadren.
    oldTeam: {until: '2026-10-15', team: [LR.gyarados, LR.salamence, LR.garchomp, LR.altaria, LR.charizard, LR.dragonite]},
    // Revancha (HGSS, tras ganar a Red; pret/pokeheartgold y Pokémon Wiki), en el orden del juego.
    rematch: {game: 'HGSS', team: [LR.gyarados, LR.salamence, LR.altaria, LR.charizard, LR.garchomp, LR.dragonite]},
  },
  steven: {
    // Rubí y Zafiro, Campeón de Hoenn (pret/pokeruby).
    id: 'steven', name: 'Steven', gens: [1, 3], maxEVs: 0, maxIVs: 15,
    team: [
      mon('Skarmory', 'Leftovers', 'Keen Eye', 'Impish', ev('hp', 'def', 'atk'), ['Toxic', 'Aerial Ace', 'Spikes', 'Steel Wing']),
      mon('Claydol', 'Light Clay', 'Levitate', 'Relaxed', ev('hp', 'def', 'atk'), ['Reflect', 'Light Screen', 'Ancient Power', 'Earthquake']),
      mon('Aggron', 'Expert Belt', 'Sturdy', 'Quiet', ev('hp', 'atk', 'spa'), ['Thunder', 'Earthquake', 'Solar Beam', 'Dragon Claw']),
      mon('Cradily', 'Leftovers', 'Suction Cups', 'Modest', ev('hp', 'spa', 'spd'), ['Giga Drain', 'Ancient Power', 'Sludge Bomb', 'Confuse Ray']),
      mon('Armaldo', 'Life Orb', 'Battle Armor', 'Naive', ev('atk', 'spe', 'spa'), ['Water Pulse', 'Ancient Power', 'Aerial Ace', 'Slash']),
      mon('Metagross', 'Sitrus Berry', 'Clear Body', 'Adamant', ev('hp', 'atk', 'spd'), ['Earthquake', 'Psychic', 'Meteor Mash', 'Hyper Beam']),
    ],
  },
  wallace: {
    // Esmeralda, Campeón de Hoenn (pret/pokeemerald).
    id: 'wallace', name: 'Wallace', gens: [1, 3], maxEVs: 100,
    team: [
      mon('Wailord', 'Leftovers', 'Water Veil', 'Modest', ev('hp', 'spa', 'def'), ['Rain Dance', 'Water Spout', 'Double-Edge', 'Blizzard']),
      mon('Tentacruel', 'Black Sludge', 'Clear Body', 'Timid', ev('spa', 'spe'), ['Toxic', 'Hydro Pump', 'Sludge Bomb', 'Ice Beam']),
      mon('Ludicolo', 'Leftovers', 'Swift Swim', 'Modest', ev('spa', 'spe'), ['Giga Drain', 'Surf', 'Leech Seed', 'Double Team']),
      mon('Whiscash', 'Leftovers', 'Oblivious', 'Rash', ev('hp', 'atk', 'spa'), ['Earthquake', 'Surf', 'Amnesia', 'Hyper Beam']),
      mon('Gyarados', 'Life Orb', 'Intimidate', 'Adamant', ev('atk', 'spe'), ['Dragon Dance', 'Earthquake', 'Hyper Beam', 'Surf']),
      mon('Milotic', 'Sitrus Berry', 'Marvel Scale', 'Bold', ev('hp', 'def', 'spa'), ['Recover', 'Surf', 'Ice Beam', 'Toxic']),
    ],
  },
  cynthia: {
    id: 'cynthia', name: 'Cynthia', gens: [1, 4], maxEVs: 508,
    team: [
      mon('Spiritomb', 'Leftovers', 'Pressure', 'Modest', ev('hp', 'spa', 'spd'), ['Dark Pulse', 'Psychic', 'Silver Wind', 'Shadow Ball']),
      mon('Roserade', 'Life Orb', 'Natural Cure', 'Timid', ev('spa', 'spe'), ['Energy Ball', 'Sludge Bomb', 'Toxic', 'Extrasensory']),
      mon('Togekiss', 'Expert Belt', 'Hustle', 'Modest', ev('hp', 'spa', 'spe'), ['Air Slash', 'Aura Sphere', 'Water Pulse', 'Shock Wave']),
      mon('Lucario', 'Life Orb', 'Steadfast', 'Naive', ev('spa', 'spe', 'atk'), ['Aura Sphere', 'Extreme Speed', 'Shadow Ball', 'Stone Edge']),
      mon('Milotic', 'Leftovers', 'Marvel Scale', 'Modest', ev('hp', 'spa', 'spd'), ['Surf', 'Ice Beam', 'Mirror Coat', 'Dragon Pulse']),
      mon('Garchomp', 'Sitrus Berry', 'Sand Veil', 'Jolly', ev('atk', 'spe'), ['Dragon Rush', 'Earthquake', 'Flamethrower', 'Giga Impact']),
    ],
    // Diamante Brillante y Perla Reluciente, segunda revancha (Pokémon Wiki): la famosa, con Porygon-Z y todos con objeto.
    rematch: {game: 'BDSP', team: [
      mon('Spiritomb', 'Sitrus Berry', 'Pressure', 'Modest', ev('hp', 'spa', 'spd'), ['Shadow Ball', 'Dark Pulse', 'Will-O-Wisp', 'Sucker Punch']),
      mon('Porygon-Z', 'Expert Belt', 'Adaptability', 'Modest', ev('spa', 'spe'), ['Hyper Beam', 'Shadow Ball', 'Ice Beam', 'Thunderbolt']),
      mon('Togekiss', 'Leftovers', 'Serene Grace', 'Timid', ev('spa', 'spe'), ['Air Slash', 'Dazzling Gleam', 'Aura Sphere', 'Thunder Wave']),
      mon('Lucario', 'Focus Sash', 'Inner Focus', 'Adamant', ev('atk', 'spe'), ['Close Combat', 'Meteor Mash', 'Earthquake', 'Extreme Speed']),
      mon('Milotic', 'Flame Orb', 'Marvel Scale', 'Bold', ev('hp', 'def', 'spa'), ['Recover', 'Mirror Coat', 'Ice Beam', 'Scald']),
      mon('Garchomp', 'Yache Berry', 'Rough Skin', 'Jolly', ev('atk', 'spe'), ['Dragon Claw', 'Earthquake', 'Swords Dance', 'Poison Jab']),
    ]},
  },
  iris: {
    // Negro 2 y Blanco 2, Campeona de Teselia (Serebii; habilidades y objetos del juego).
    id: 'iris', name: 'Iris', gens: [1, 5], maxEVs: 200,
    team: [
      mon('Hydreigon', 'Expert Belt', 'Levitate', 'Modest', ev('spa', 'spe'), ['Flamethrower', 'Charge Beam', 'Dragon Pulse', 'Surf']),
      mon('Druddigon', 'Life Orb', 'Sheer Force', 'Brave', ev('hp', 'atk', 'spa'), ['Rock Slide', 'Flamethrower', 'Dragon Tail', 'Focus Blast']),
      // Sin objeto a propósito: Acróbata dobla su potencia si no lleva nada.
      mon('Archeops', '', 'Defeatist', 'Jolly', ev('atk', 'spe'), ['Acrobatics', 'Rock Slide', 'Dragon Claw', 'Endeavor']),
      mon('Aggron', 'Leftovers', 'Rock Head', 'Adamant', ev('hp', 'atk', 'spd'), ['Earthquake', 'Double-Edge', 'Rock Slide', 'Autotomize']),
      mon('Lapras', 'Leftovers', 'Water Absorb', 'Modest', ev('hp', 'spa', 'spd'), ['Surf', 'Ice Beam', 'Thunderbolt', 'Sing']),
      mon('Haxorus', 'Focus Sash', 'Mold Breaker', 'Jolly', ev('atk', 'spe'), ['Earthquake', 'X-Scissor', 'Dual Chop', 'Dragon Dance']),
    ],
    // Negro 2 y Blanco 2, revancha en Modo Desafío (Pokémon Wiki): Salamence en lugar de Druddigon y objetos del juego.
    rematch: {game: 'B2W2', team: [
      mon('Hydreigon', 'Wise Glasses', 'Levitate', 'Modest', ev('spa', 'spe'), ['Fire Blast', 'Focus Blast', 'Dragon Pulse', 'Surf']),
      mon('Salamence', 'Life Orb', 'Intimidate', 'Naive', ev('spa', 'spe', 'atk'), ['Fire Blast', 'Earthquake', 'Draco Meteor', 'Crunch']),
      mon('Aggron', 'Muscle Band', 'Rock Head', 'Adamant', ev('hp', 'atk', 'spd'), ['Earthquake', 'Double-Edge', 'Head Smash', 'Autotomize']),
      // Gema Voladora + Acróbata: la gema se gasta antes del golpe y Acróbata pega el doble, como en el juego.
      mon('Archeops', 'Flying Gem', 'Defeatist', 'Jolly', ev('atk', 'spe'), ['Acrobatics', 'Stone Edge', 'Dragon Claw', 'Endeavor']),
      mon('Lapras', 'Zoom Lens', 'Water Absorb', 'Modest', ev('hp', 'spa', 'spd'), ['Hydro Pump', 'Blizzard', 'Thunder', 'Sing']),
      mon('Haxorus', 'Focus Sash', 'Mold Breaker', 'Jolly', ev('atk', 'spe'), ['Earthquake', 'Guillotine', 'Outrage', 'Dragon Dance']),
    ]},
  },
  ghetsis: {
    // Blanco y Negro, combate final en el Castillo de N (Pokémon Wiki): especies, habilidades y ataques del juego.
    // En el juego no llevan objeto; aquí, como los demás, uno acorde a su set. Llega el 30-11-2026 (`from`): antes no
    // existe para la Liga, las pestañas ni la rotación del reto, para que todo lo anterior se reproduzca igual.
    id: 'ghetsis', name: 'Ghetsis', gens: [1, 5], maxEVs: 200, from: '2026-11-30',
    team: [
      mon('Cofagrigus', 'Leftovers', 'Mummy', 'Bold', ev('hp', 'def', 'spa'), ['Toxic', 'Protect', 'Psychic', 'Shadow Ball']),
      mon('Bouffalant', 'Assault Vest', 'Sap Sipper', 'Adamant', ev('hp', 'atk', 'spd'), ['Head Charge', 'Wild Charge', 'Poison Jab', 'Earthquake']),
      mon('Seismitoad', 'Damp Rock', 'Swift Swim', 'Modest', ev('hp', 'spa', 'spe'), ['Rain Dance', 'Sludge Wave', 'Muddy Water', 'Earthquake']),
      // Banda Focus + Represión Metal: aguanta el golpe y lo devuelve multiplicado.
      mon('Bisharp', 'Focus Sash', 'Defiant', 'Adamant', ev('atk', 'spe'), ['Stone Edge', 'Night Slash', 'Metal Burst', 'X-Scissor']),
      // Sin objeto a propósito: Acróbata dobla su potencia si no lleva nada.
      mon('Eelektross', '', 'Levitate', 'Brave', ev('hp', 'atk', 'spa'), ['Wild Charge', 'Crunch', 'Flamethrower', 'Acrobatics']),
      mon('Hydreigon', 'Life Orb', 'Levitate', 'Modest', ev('spa', 'spe'), ['Fire Blast', 'Surf', 'Focus Blast', 'Dragon Pulse']),
    ],
    // Negro 2 y Blanco 2, combate final en el Barco Plasma (Pokémon Wiki).
    rematch: {game: 'B2W2', team: [
      mon('Cofagrigus', 'Leftovers', 'Mummy', 'Bold', ev('hp', 'def', 'spa'), ['Protect', 'Shadow Ball', 'Toxic', 'Psychic']),
      // Sin objeto a propósito: Acróbata dobla su potencia si no lleva nada.
      mon('Eelektross', '', 'Levitate', 'Brave', ev('atk', 'spa', 'hp'), ['Thunderbolt', 'Crunch', 'Flamethrower', 'Acrobatics']),
      mon('Drapion', 'Scope Lens', 'Sniper', 'Jolly', ev('atk', 'spe'), ['Night Slash', 'Earthquake', 'Poison Fang', 'X-Scissor']),
      mon('Toxicroak', 'Black Sludge', 'Anticipation', 'Adamant', ev('atk', 'spe'), ['Poison Jab', 'Sucker Punch', 'Shadow Ball', 'Brick Break']),
      mon('Seismitoad', 'Sitrus Berry', 'Poison Touch', 'Lonely', ev('hp', 'atk', 'spa'), ['Muddy Water', 'Sludge Wave', 'Earthquake', 'Drain Punch']),
      // Frustración pega más cuanto menos te quiere: sus Pokémon no le tienen ningún cariño (amistad 0, potencia 102).
      {...mon('Hydreigon', 'Life Orb', 'Levitate', 'Adamant', ev('atk', 'spe'), ['Dragon Rush', 'Crunch', 'Rock Slide', 'Frustration']), happiness: 0},
    ]},
  },
  leon: {
    // Espada y Escudo, Campeón de Galar (Serebii; variante con Seismitoad y Cinderace).
    // format: reglas del combate (Gen 8 = con Dinamax). gimmicks: lo que se puede usar en sus combates.
    id: 'leon', name: 'Leon', gens: [1, 8], maxEVs: 508, format: 8, gimmicks: ['dynamax'],
    team: [
      mon('Aegislash', 'Leftovers', 'Stance Change', 'Quiet', ev('hp', 'spa', 'atk'), ["King's Shield", 'Shadow Ball', 'Sacred Sword', 'Flash Cannon']),
      mon('Dragapult', 'Choice Specs', 'Clear Body', 'Timid', ev('spa', 'spe'), ['Shadow Ball', 'Flamethrower', 'Thunderbolt', 'Dragon Breath']),
      mon('Haxorus', 'Life Orb', 'Mold Breaker', 'Jolly', ev('atk', 'spe'), ['Poison Jab', 'Iron Tail', 'Outrage', 'Earthquake']),
      mon('Seismitoad', 'Leftovers', 'Swift Swim', 'Adamant', ev('hp', 'atk', 'spd'), ['Toxic', 'Drain Punch', 'Liquidation', 'Earthquake']),
      mon('Cinderace', 'Life Orb', 'Blaze', 'Jolly', ev('atk', 'spe'), ['Pyro Ball', 'Feint', 'Acrobatics', 'Quick Attack']),
      mon('Charizard', 'Power Herb', 'Blaze', 'Timid', ev('spa', 'spe'), ['Fire Blast', 'Air Slash', 'Solar Beam', 'Ancient Power']),
    ],
  },
  // ---------- Llegan el 7-12-2026, con la rotación de campeones (Pokémon Wiki: especies, habilidades y ataques del juego;
  // objeto del juego si lo llevaban y, si no, uno acorde) ----------
  // `gimmicks`: lo que se puede usar en sus combates; `shareGimmick`: tu equipo también lo trae (tu megapiedra o tu cristal Z).
  alder: {
    // Negro y Blanco, Campeón de Teselia.
    id: 'alder', name: 'Alder', gens: [1, 5], maxEVs: 252, from: '2026-12-07',
    team: [
      mon('Accelgor', 'Life Orb', 'Hydration', 'Timid', ev('spa', 'spe'), ['Focus Blast', 'Bug Buzz', 'Me First', 'Energy Ball']),
      // Piel Tosca y Casco Dentado: tocarle sale caro.
      mon('Druddigon', 'Rocky Helmet', 'Rough Skin', 'Adamant', ev('hp', 'atk', 'spd'), ['Outrage', 'Superpower', 'Night Slash', 'Payback']),
      mon('Escavalier', 'Expert Belt', 'Swarm', 'Adamant', ev('hp', 'atk', 'spd'), ['X-Scissor', 'Iron Head', 'Aerial Ace', 'Giga Impact']),
      mon('Bouffalant', 'Assault Vest', 'Sap Sipper', 'Adamant', ev('hp', 'atk', 'spd'), ['Head Charge', 'Megahorn', 'Earthquake', 'Stone Edge']),
      mon('Vanilluxe', 'Leftovers', 'Ice Body', 'Modest', ev('hp', 'spa', 'spd'), ['Blizzard', 'Flash Cannon', 'Light Screen', 'Acid Armor']),
      mon('Volcarona', 'Sitrus Berry', 'Flame Body', 'Timid', ev('spa', 'spe'), ['Overheat', 'Quiver Dance', 'Bug Buzz', 'Hyper Beam']),
    ],
  },
  diantha: {
    // X e Y, Campeona de Kalos: su Gardevoir megaevoluciona (lleva Gardevoirita en el juego).
    id: 'diantha', name: 'Diantha', gens: [1, 6], maxEVs: 252, from: '2026-12-07', gimmicks: ['mega'], shareGimmick: true,
    team: [
      mon('Hawlucha', 'Life Orb', 'Limber', 'Jolly', ev('atk', 'spe'), ['Swords Dance', 'Flying Press', 'Poison Jab', 'X-Scissor']),
      mon('Tyrantrum', 'Expert Belt', 'Strong Jaw', 'Adamant', ev('atk', 'spe'), ['Head Smash', 'Dragon Claw', 'Earthquake', 'Crunch']),
      mon('Aurorus', 'Light Clay', 'Refrigerate', 'Modest', ev('hp', 'spa', 'spd'), ['Reflect', 'Light Screen', 'Blizzard', 'Thunder']),
      mon('Gourgeist', 'Leftovers', 'Pickup', 'Impish', ev('hp', 'def', 'atk'), ['Trick-or-Treat', 'Phantom Force', 'Seed Bomb', 'Shadow Sneak']),
      mon('Goodra', 'Assault Vest', 'Sap Sipper', 'Modest', ev('hp', 'spa', 'spd'), ['Dragon Pulse', 'Fire Blast', 'Muddy Water', 'Focus Blast']),
      mon('Gardevoir', 'Gardevoirite', 'Trace', 'Timid', ev('spa', 'spe'), ['Psychic', 'Moonblast', 'Thunderbolt', 'Shadow Ball']),
    ],
  },
  kukui: {
    // Sol y Luna, el Profesor Kukui en la Liga de Alola (variante con Incineroar): su movimiento Z, con Pirostal Z.
    id: 'kukui', name: 'Kukui', gens: [1, 7], maxEVs: 252, from: '2026-12-07', gimmicks: ['zmove'], shareGimmick: true,
    team: [
      mon('Lycanroc', 'Focus Sash', 'Keen Eye', 'Jolly', ev('atk', 'spe'), ['Stone Edge', 'Accelerock', 'Crunch', 'Stealth Rock']),
      mon('Ninetales-Alola', 'Expert Belt', 'Snow Cloak', 'Timid', ev('spa', 'spe'), ['Dazzling Gleam', 'Blizzard', 'Ice Shard', 'Safeguard']),
      mon('Braviary', 'Sitrus Berry', 'Keen Eye', 'Jolly', ev('atk', 'spe'), ['Crush Claw', 'Brave Bird', 'Whirlwind', 'Tailwind']),
      mon('Magnezone', 'Leftovers', 'Sturdy', 'Modest', ev('hp', 'spa', 'spd'), ['Thunderbolt', 'Flash Cannon', 'Thunder Wave', 'Mirror Coat']),
      mon('Snorlax', 'Assault Vest', 'Thick Fat', 'Adamant', ev('hp', 'atk', 'spd'), ['Body Slam', 'Crunch', 'Heavy Slam', 'High Horsepower']),
      mon('Incineroar', 'Firium Z', 'Blaze', 'Adamant', ev('hp', 'atk', 'spd'), ['Flare Blitz', 'Darkest Lariat', 'Outrage', 'Cross Chop']),
    ],
  },
  silver: {
    // Oro HeartGold y Plata SoulSilver, el último combate contra tu rival (Meseta Añil, variante con Feraligatr).
    id: 'silver', name: 'Silver', gens: [1, 2], maxEVs: 252, from: '2026-12-07',
    team: [
      // Sin evolucionar, como en el juego: con Mineral Evolutivo.
      mon('Sneasel', 'Eviolite', 'Inner Focus', 'Jolly', ev('atk', 'spe'), ['Icy Wind', 'Metal Claw', 'Shadow Claw', 'Feint Attack']),
      mon('Magneton', 'Eviolite', 'Magnet Pull', 'Modest', ev('hp', 'spa', 'spd'), ['Thunder Wave', 'Mirror Shot', 'Discharge', 'Magnet Bomb']),
      mon('Alakazam', 'Light Clay', 'Synchronize', 'Timid', ev('spa', 'spe'), ['Reflect', 'Psychic', 'Focus Blast', 'Recover']),
      mon('Gengar', 'Focus Sash', 'Levitate', 'Timid', ev('spa', 'spe'), ['Sludge Bomb', 'Shadow Ball', 'Confuse Ray', 'Dark Pulse']),
      mon('Crobat', 'Black Sludge', 'Inner Focus', 'Naive', ev('atk', 'spe', 'spa'), ['Air Cutter', 'Confuse Ray', 'Toxic', 'Fly']),
      mon('Feraligatr', 'Life Orb', 'Torrent', 'Adamant', ev('atk', 'spe'), ['Aqua Tail', 'Slash', 'Ice Fang', 'Crunch']),
    ],
  },
  geeta: {
    // Escarlata y Púrpura, la Campeona Superior en la evaluación de Campeón: teracristaliza a Glimmora al tipo Roca.
    id: 'geeta', name: 'Geeta', gens: [1, 9], maxEVs: 252, from: '2026-12-07', gimmicks: ['tera'],
    team: [
      mon('Espathra', 'Life Orb', 'Opportunist', 'Timid', ev('spa', 'spe'), ['Lumina Crash', 'Dazzling Gleam', 'Quick Attack', 'Reflect']),
      mon('Gogoat', 'Leftovers', 'Sap Sipper', 'Adamant', ev('hp', 'atk', 'def'), ['Horn Leech', 'Zen Headbutt', 'Play Rough', 'Bulk Up']),
      mon('Veluza', 'Expert Belt', 'Mold Breaker', 'Adamant', ev('atk', 'spe'), ['Aqua Jet', 'Liquidation', 'Psycho Cut', 'Ice Fang']),
      mon('Avalugg', 'Rocky Helmet', 'Own Tempo', 'Impish', ev('hp', 'def', 'atk'), ['Avalanche', 'Crunch', 'Earthquake', 'Body Press']),
      mon('Kingambit', 'Assault Vest', 'Supreme Overlord', 'Adamant', ev('hp', 'atk', 'spd'), ['Iron Head', 'Kowtow Cleave', 'Zen Headbutt', 'Stone Edge']),
      {...mon('Glimmora', 'Focus Sash', 'Toxic Debris', 'Modest', ev('spa', 'spe'), ['Tera Blast', 'Sludge Wave', 'Earth Power', 'Dazzling Gleam']), teraType: 'Rock'},
    ],
  },
  nemona: {
    // Escarlata y Púrpura, el combate de Campeona al final de la Senda Victoriosa (variante con Meowscarada, que
    // teracristaliza al tipo Planta).
    id: 'nemona', name: 'Nemona', gens: [1, 9], maxEVs: 252, from: '2026-12-07', gimmicks: ['tera'],
    team: [
      mon('Lycanroc', 'Focus Sash', 'Sand Rush', 'Jolly', ev('atk', 'spe'), ['Accelerock', 'Drill Run', 'Stone Edge', 'Stealth Rock']),
      mon('Goodra', 'Assault Vest', 'Sap Sipper', 'Modest', ev('hp', 'spa', 'spd'), ['Dragon Pulse', 'Muddy Water', 'Ice Beam', 'Sludge Bomb']),
      mon('Dudunsparce', 'Leftovers', 'Serene Grace', 'Adamant', ev('hp', 'atk', 'spd'), ['Hyper Drill', 'Drill Run', 'Dragon Rush', 'Coil']),
      mon('Orthworm', 'Rocky Helmet', 'Earth Eater', 'Impish', ev('hp', 'def', 'atk'), ['Iron Tail', 'Body Press', 'Earthquake', 'Rock Blast']),
      mon('Pawmot', 'Expert Belt', 'Volt Absorb', 'Jolly', ev('atk', 'spe'), ['Double Shock', 'Close Combat', 'Ice Punch', 'Quick Attack']),
      {...mon('Meowscarada', 'Life Orb', 'Overgrow', 'Jolly', ev('atk', 'spe'), ['Flower Trick', 'Thunder Punch', 'Shadow Claw', 'Play Rough']), teraType: 'Grass'},
    ],
  },
  giovanni: {
    // Negro 2 y Blanco 2, Torneo Mundial Pokémon (Líderes de Kanto): el jefe del Team Rocket con sus bayas del juego.
    id: 'giovanni', name: 'Giovanni', gens: [1, 1], maxEVs: 252, from: '2026-12-07',
    // Desde el 12-12-2026, tres objetos que castigan a lo que le ganaba (su primera semana se ganó el 94 % en Difícil): Seguro
    // Debilidad en Rhyperior (el Agua y la Planta que lo tumbaban ahora lo enfurecen), el Hueso Grueso de Marowak y Vidasfera
    // en Nidoking. El equipo de su primera semana se conserva para que esos combates se reproduzcan igual.
    team: [
      mon('Rhyperior', 'Weakness Policy', 'Solid Rock', 'Adamant', ev('hp', 'atk', 'spd'), ['Drill Run', 'Stone Edge', 'Megahorn', 'Hammer Arm']),
      mon('Golem', 'Rindo Berry', 'Sturdy', 'Adamant', ev('hp', 'atk', 'def'), ['Earthquake', 'Stealth Rock', 'Rock Blast', 'Roar']),
      mon('Marowak', 'Thick Club', 'Lightning Rod', 'Adamant', ev('hp', 'atk', 'spd'), ['Bonemerang', 'Stone Edge', 'Outrage', 'Thunder Punch']),
      mon('Sandslash', 'Salac Berry', 'Sand Veil', 'Jolly', ev('atk', 'spe'), ['Earthquake', 'Rock Slide', 'Brick Break', 'Sandstorm']),
      mon('Nidoking', 'Life Orb', 'Poison Point', 'Naive', ev('spa', 'spe', 'atk'), ['Earth Power', 'Sludge Wave', 'Megahorn', 'Blizzard']),
      mon('Nidoqueen', 'Passho Berry', 'Poison Point', 'Quiet', ev('hp', 'spa', 'atk'), ['Earth Power', 'Poison Jab', 'Superpower', 'Thunder']),
    ],
    oldTeam: {until: '2026-12-12', team: [
      mon('Rhyperior', 'Liechi Berry', 'Solid Rock', 'Adamant', ev('hp', 'atk', 'spd'), ['Drill Run', 'Stone Edge', 'Megahorn', 'Hammer Arm']),
      mon('Golem', 'Rindo Berry', 'Sturdy', 'Adamant', ev('hp', 'atk', 'def'), ['Earthquake', 'Stealth Rock', 'Rock Blast', 'Roar']),
      mon('Marowak', 'Yache Berry', 'Lightning Rod', 'Adamant', ev('hp', 'atk', 'spd'), ['Bonemerang', 'Stone Edge', 'Outrage', 'Thunder Punch']),
      mon('Sandslash', 'Salac Berry', 'Sand Veil', 'Jolly', ev('atk', 'spe'), ['Earthquake', 'Rock Slide', 'Brick Break', 'Sandstorm']),
      mon('Nidoking', 'Shuca Berry', 'Poison Point', 'Naive', ev('spa', 'spe', 'atk'), ['Earth Power', 'Sludge Wave', 'Megahorn', 'Blizzard']),
      mon('Nidoqueen', 'Passho Berry', 'Poison Point', 'Quiet', ev('hp', 'spa', 'atk'), ['Earth Power', 'Poison Jab', 'Superpower', 'Thunder']),
    ]},
  },
};
export const RED_TEAM = BOSSES.red.team;
// Rivales que ya existían ese día (los que llegan después llevan `from`).
export const bossOpen = (id, date) => !!BOSSES[id] && !(BOSSES[id].from > date);
export const bossIds = date => Object.keys(BOSSES).filter(id => bossOpen(id, date));
// Los que están en activo ese día (rotación de campeones, ver roster.js): pestaña, Liga y reto. Antes de la rotación, todos.
export const activeIds = date => rotationAt(date)?.order.filter(id => bossOpen(id, date)) ?? bossIds(date);
export const bossActive = (id, date) => !!BOSSES[id] && activeIds(date).includes(id);
// ¿Viene ese día con su equipo de revancha?
export const rematchOn = (id, date) => !!BOSSES[id]?.rematch && !!rotationAt(date)?.rematch.includes(id);
// ¿Se estrena ese día? (no ha estado en activo ningún día antes: para decir que "llega" y no que "vuelve").
export function debutOn(id, date) {
  for (let d = BOSSES[id]?.from || '2026-10-12'; d < date; d = addDays(d, 1)) if (bossActive(id, d)) return false;
  return true;
}
// El próximo día en activo de un campeón que descansa (o que aún no ha llegado), mirando hasta un año adelante.
export function nextActive(id, date) {
  for (let i = 1; i <= 366; i++) { const d = addDays(date, i); if (bossActive(id, d)) return d; }
  return null;
}

// ---------- Domingo de dobles ----------
// Cada domingo, dos rivales hacen equipo: 3 Pokémon de cada uno, con sets pensados para dobles y una idea común
// (sol, lluvia, Espacio Raro, Viento Afín…). 6 contra 6, dos en el campo a la vez, como en el VGC. A diferencia de los
// equipos de arriba, aquí los ataques NO son los de los juegos: son las versiones de dobles de sus Pokémon de siempre.
// No se repiten especies dentro de una dupla (el marcador y la lista de debilitados van por nombre).
export const DOUBLES = {id: 'dobles', gens: [1, 9], maxEVs: 252, doubles: true, from: '2026-11-01'};
const DS = {
  red: {
    Pikachu: mon('Pikachu', 'Light Ball', 'Lightning Rod', 'Jolly', ev('atk', 'spe'), ['Fake Out', 'Volt Tackle', 'Iron Tail', 'Protect']),
    Venusaur: mon('Venusaur', 'Sitrus Berry', 'Chlorophyll', 'Modest', ev('spa', 'spe'), ['Sleep Powder', 'Giga Drain', 'Sludge Bomb', 'Protect']),
    Charizard: mon('Charizard', 'Life Orb', 'Solar Power', 'Timid', ev('spa', 'spe'), ['Heat Wave', 'Air Slash', 'Solar Beam', 'Protect']),
    Blastoise: mon('Blastoise', 'Sitrus Berry', 'Torrent', 'Modest', ev('hp', 'spa'), ['Muddy Water', 'Ice Beam', 'Flash Cannon', 'Protect']),
    Lapras: mon('Lapras', 'Leftovers', 'Water Absorb', 'Modest', ev('hp', 'spa'), ['Blizzard', 'Hydro Pump', 'Ice Shard', 'Protect']),
    Snorlax: mon('Snorlax', 'Sitrus Berry', 'Thick Fat', 'Brave', ev('hp', 'atk'), ['Body Slam', 'Crunch', 'Earthquake', 'Protect']),
  },
  blue: {
    Arcanine: mon('Arcanine', 'Sitrus Berry', 'Intimidate', 'Adamant', ev('hp', 'atk'), ['Flare Blitz', 'Extreme Speed', 'Sunny Day', 'Protect']),
    Exeggutor: mon('Exeggutor', 'Life Orb', 'Chlorophyll', 'Modest', ev('spa', 'spe'), ['Leaf Storm', 'Psychic', 'Sleep Powder', 'Protect']),
    Pidgeot: mon('Pidgeot', 'Sharp Beak', 'Keen Eye', 'Timid', ev('spa', 'spe'), ['Tailwind', 'Hurricane', 'Heat Wave', 'Protect']),
    Gyarados: mon('Gyarados', 'Sitrus Berry', 'Intimidate', 'Adamant', ev('atk', 'spe'), ['Dragon Dance', 'Waterfall', 'Ice Fang', 'Protect']),
    Machamp: mon('Machamp', 'Assault Vest', 'No Guard', 'Adamant', ev('hp', 'atk'), ['Dynamic Punch', 'Stone Edge', 'Knock Off', 'Bullet Punch']),
    Rhydon: mon('Rhydon', 'Eviolite', 'Lightning Rod', 'Adamant', ev('hp', 'atk'), ['Rock Slide', 'Earthquake', 'Megahorn', 'Protect']),
  },
  lance: {
    Dragonite: mon('Dragonite', 'Lum Berry', 'Inner Focus', 'Adamant', ev('atk', 'spe'), ['Extreme Speed', 'Dragon Claw', 'Fire Punch', 'Protect']),
    Aerodactyl: mon('Aerodactyl', 'Focus Sash', 'Pressure', 'Jolly', ev('atk', 'spe'), ['Tailwind', 'Rock Slide', 'Taunt', 'Protect']),
    Gyarados: mon('Gyarados', 'Leftovers', 'Intimidate', 'Jolly', ev('atk', 'spe'), ['Waterfall', 'Crunch', 'Thunder Wave', 'Protect']),
    Charizard: mon('Charizard', 'Charcoal', 'Blaze', 'Timid', ev('spa', 'spe'), ['Heat Wave', 'Air Slash', 'Dragon Pulse', 'Protect']),
  },
  steven: {
    Metagross: mon('Metagross', 'Sitrus Berry', 'Clear Body', 'Adamant', ev('hp', 'atk'), ['Meteor Mash', 'Zen Headbutt', 'Bullet Punch', 'Protect']),
    Claydol: mon('Claydol', 'Mental Herb', 'Levitate', 'Quiet', ev('hp', 'spa'), ['Trick Room', 'Earth Power', 'Psychic', 'Protect']),
    Aggron: mon('Aggron', 'Life Orb', 'Rock Head', 'Brave', ev('hp', 'atk'), ['Head Smash', 'Heavy Slam', 'Rock Slide', 'Protect']),
    Skarmory: mon('Skarmory', 'Rocky Helmet', 'Sturdy', 'Jolly', ev('hp', 'spe'), ['Tailwind', 'Brave Bird', 'Iron Head', 'Protect']),
    Armaldo: mon('Armaldo', 'Life Orb', 'Swift Swim', 'Adamant', ev('atk', 'spe'), ['Liquidation', 'Rock Slide', 'X-Scissor', 'Protect']),
  },
  wallace: {
    Milotic: mon('Milotic', 'Sitrus Berry', 'Competitive', 'Modest', ev('hp', 'spa'), ['Muddy Water', 'Ice Beam', 'Recover', 'Protect']),
    Ludicolo: mon('Ludicolo', 'Life Orb', 'Swift Swim', 'Modest', ev('spa', 'spe'), ['Fake Out', 'Hydro Pump', 'Giga Drain', 'Rain Dance']),
    Wailord: mon('Wailord', 'Sitrus Berry', 'Pressure', 'Modest', ev('hp', 'spa'), ['Water Spout', 'Ice Beam', 'Rain Dance', 'Protect']),
    Tentacruel: mon('Tentacruel', 'Black Sludge', 'Liquid Ooze', 'Timid', ev('spa', 'spe'), ['Muddy Water', 'Sludge Bomb', 'Icy Wind', 'Protect']),
  },
  cynthia: {
    Garchomp: mon('Garchomp', 'Life Orb', 'Rough Skin', 'Jolly', ev('atk', 'spe'), ['Earthquake', 'Dragon Claw', 'Rock Slide', 'Protect']),
    Togekiss: mon('Togekiss', 'Sitrus Berry', 'Serene Grace', 'Timid', ev('hp', 'spa'), ['Follow Me', 'Air Slash', 'Tailwind', 'Protect']),
    Lucario: mon('Lucario', 'Focus Sash', 'Inner Focus', 'Adamant', ev('atk', 'spe'), ['Close Combat', 'Extreme Speed', 'Meteor Mash', 'Protect']),
    Spiritomb: mon('Spiritomb', 'Leftovers', 'Pressure', 'Quiet', ev('hp', 'spa'), ['Trick Room', 'Dark Pulse', 'Shadow Ball', 'Will-O-Wisp']),
    Milotic: mon('Milotic', 'Leftovers', 'Marvel Scale', 'Quiet', ev('hp', 'spa'), ['Scald', 'Ice Beam', 'Recover', 'Protect']),
    Roserade: mon('Roserade', 'Focus Sash', 'Natural Cure', 'Timid', ev('spa', 'spe'), ['Sleep Powder', 'Energy Ball', 'Sludge Bomb', 'Protect']),
  },
  iris: {
    Hydreigon: mon('Hydreigon', 'Life Orb', 'Levitate', 'Timid', ev('spa', 'spe'), ['Dark Pulse', 'Draco Meteor', 'Flamethrower', 'Protect']),
    Haxorus: mon('Haxorus', 'Focus Sash', 'Mold Breaker', 'Jolly', ev('atk', 'spe'), ['Dragon Dance', 'Dual Chop', 'Earthquake', 'Protect']),
    Archeops: mon('Archeops', '', 'Defeatist', 'Jolly', ev('atk', 'spe'), ['Acrobatics', 'Rock Slide', 'Tailwind', 'Protect']),
    Druddigon: mon('Druddigon', 'Rocky Helmet', 'Rough Skin', 'Adamant', ev('hp', 'atk'), ['Dragon Claw', 'Fire Punch', 'Sucker Punch', 'Protect']),
    Lapras: mon('Lapras', 'Leftovers', 'Water Absorb', 'Modest', ev('hp', 'spa'), ['Ice Beam', 'Surf', 'Sing', 'Protect']),
  },
  leon: {
    Charizard: mon('Charizard', 'Life Orb', 'Blaze', 'Timid', ev('spa', 'spe'), ['Heat Wave', 'Air Slash', 'Focus Blast', 'Protect']),
    Aegislash: mon('Aegislash', 'Leftovers', 'Stance Change', 'Quiet', ev('hp', 'spa'), ["King's Shield", 'Shadow Ball', 'Flash Cannon', 'Wide Guard']),
    Dragapult: mon('Dragapult', 'Focus Sash', 'Clear Body', 'Jolly', ev('atk', 'spe'), ['Dragon Darts', 'Phantom Force', 'Thunder Wave', 'Protect']),
    Cinderace: mon('Cinderace', 'Life Orb', 'Libero', 'Jolly', ev('atk', 'spe'), ['Pyro Ball', 'Sucker Punch', 'Gunk Shot', 'Protect']),
    Seismitoad: mon('Seismitoad', 'Sitrus Berry', 'Water Absorb', 'Modest', ev('hp', 'spa'), ['Muddy Water', 'Earth Power', 'Sludge Wave', 'Protect']),
    Haxorus: mon('Haxorus', 'Life Orb', 'Mold Breaker', 'Jolly', ev('atk', 'spe'), ['Dragon Claw', 'Close Combat', 'Earthquake', 'Protect']),
  },
};
// Las duplas, en el orden en que salen los domingos. Los dos primeros de cada lista empiezan el combate.
const DUO_LIST = [
  ['kanto', 'red', 'blue', ['Venusaur', 'Charizard', 'Pikachu'], ['Arcanine', 'Exeggutor', 'Pidgeot']], // sol
  ['hoenn', 'wallace', 'steven', ['Ludicolo', 'Milotic', 'Tentacruel'], ['Metagross', 'Armaldo', 'Skarmory']], // lluvia y acero
  ['storm', 'cynthia', 'iris', ['Garchomp', 'Togekiss', 'Milotic'], ['Hydreigon', 'Archeops', 'Haxorus']], // Terremoto sin tocar al aliado
  ['tailwind', 'lance', 'leon', ['Aerodactyl', 'Dragonite', 'Gyarados'], ['Charizard', 'Dragapult', 'Cinderace']], // Viento Afín
  ['twisted', 'steven', 'cynthia', ['Claydol', 'Aggron', 'Metagross'], ['Spiritomb', 'Milotic', 'Lucario']], // Espacio Raro
  ['peak', 'red', 'leon', ['Pikachu', 'Snorlax', 'Blastoise'], ['Aegislash', 'Dragapult', 'Charizard']],
  ['intimidate', 'lance', 'blue', ['Gyarados', 'Dragonite', 'Aerodactyl'], ['Arcanine', 'Machamp', 'Rhydon']], // Intimidación
  ['beauty', 'wallace', 'cynthia', ['Ludicolo', 'Milotic', 'Wailord'], ['Togekiss', 'Lucario', 'Roserade']],
  ['tamers', 'iris', 'leon', ['Hydreigon', 'Druddigon', 'Archeops'], ['Seismitoad', 'Aegislash', 'Haxorus']],
  ['frozen', 'wallace', 'red', ['Ludicolo', 'Tentacruel', 'Wailord'], ['Lapras', 'Blastoise', 'Snorlax']], // lluvia
  ['fortress', 'steven', 'blue', ['Claydol', 'Aggron', 'Metagross'], ['Machamp', 'Rhydon', 'Exeggutor']], // Espacio Raro
  ['dragons', 'lance', 'iris', ['Aerodactyl', 'Dragonite', 'Charizard'], ['Haxorus', 'Hydreigon', 'Lapras']],
];
export const DUOS = DUO_LIST.map(([id, a, b, as, bs]) => ({id, trainers: [a, b], name: `${BOSSES[a].name} & ${BOSSES[b].name}`,
  team: as.flatMap((sp, i) => [{...DS[a][sp], trainer: a}, {...DS[b][bs[i]], trainer: b}])}));
export const isSunday = date => new Date(date + 'T12:00:00Z').getUTCDay() === 0;
// ¿Se juega hoy? Cualquier otro día se enseña quién viene el domingo.
export const doublesOpen = date => date >= DOUBLES.from && isSunday(date);
// El domingo de esa fecha o el siguiente.
export function nextSunday(date) {
  const t = Date.parse(date + 'T12:00:00Z');
  return new Date(t + (7 - new Date(t).getUTCDay()) % 7 * 864e5).toISOString().slice(0, 10);
}
export function duoOf(key) {
  const d = dateOf(key), sunday = nextSunday(d && d > DOUBLES.from ? d : DOUBLES.from);
  return DUOS[Math.round((Date.parse(sunday) - Date.parse(DOUBLES.from)) / (7 * 864e5)) % DUOS.length];
}
// Datos de un modo: un rival o los dobles.
const configOf = boss => (boss === DOUBLES.id ? DOUBLES : BOSSES[boss]);

// Equipo del rival para un combate o día (`key` lleva la fecha): el antiguo si el rival lo cambió después.
const dateOf = key => String(key).match(/\d{4}-\d\d-\d\d/)?.[0];
// Dobles desde el 8-11-2026: algo más de VGC en tres sets (Electrotela, Alarido y Deslumbrar en vez de Cola Férrea,
// Bola Sombra y Puño Fuego). Antes, los sets de siempre para que el primer domingo se reproduzca igual.
const DS_VGC = {Pikachu: ['Iron Tail', 'Electroweb'], Spiritomb: ['Shadow Ball', 'Snarl'], Druddigon: ['Fire Punch', 'Glare']};
export function teamOf(boss, key) {
  const b = BOSSES[boss], d = dateOf(key);
  if (boss === DOUBLES.id) return uniqueNames(duoOf(key).team.map(s => (d >= DOUBLES_HARD_FROM && DS_VGC[s.species]
    ? {...s, moves: s.moves.map(m => (m === DS_VGC[s.species][0] ? DS_VGC[s.species][1] : m))} : s)));
  if (d && rematchOn(boss, d)) return uniqueNames(b.rematch.team);
  return uniqueNames(b.oldTeam && d && d < b.oldTeam.until ? b.oldTeam.team : b.team);
}
// Lance lleva tres Dragonite: en el registro del combate todos se llamaban igual y la interfaz mezclaba lo visto de
// cada uno (los ataques del primero salían en la ficha del segundo) y cuál había caído. Los repetidos llevan un mote
// que se ve igual (el nombre más espacios de anchura cero), y así cada uno es distinto. No cambia nada del combate.
function uniqueNames(team) {
  if (new Set(team.map(s => s.species)).size === team.length) return team;
  return team.map((s, i) => {
    const n = team.slice(0, i).filter(t => t.species === s.species).length;
    return n ? {...s, name: s.species + '​'.repeat(n)} : s;
  });
}

// `key` identifica el combate (fecha, práctica o ronda de Liga) y da la semilla; `rule` es la regla del día.
// Plan de mecanismo del rival: un solo mecanismo por combate.
// - Leon siempre gigamaxiza a su as, Charizard (como en Espada/Escudo), también en la Liga.
// - En la Liga, el resto tiene un 10 % de usar uno: Mega (si alguno de su equipo puede), Dinamax o Tera.
//   Mega y Dinamax van reservados a un Pokémon concreto; si cae antes de usarlo, puede teracristalizar a otro.
export const BOSS_GIMMICK_CHANCE = 0.1;
// Los de siempre de cada uno: Leon gigamaxiza a Charizard; Geeta y Nemona teracristalizan a su as (Diantha megaevoluciona
// y Kukui usa su movimiento Z solos: van con la megapiedra y el cristal Z en el equipo).
const PLANS = {leon: {kind: 'dynamax', species: 'Charizard'}, geeta: {kind: 'tera', species: 'Glimmora'}, nemona: {kind: 'tera', species: 'Meowscarada'}};
export function bossPlan(key, boss) {
  if (PLANS[boss]) return PLANS[boss];
  if (BOSSES[boss]?.gimmicks?.length) return null;
  if (!String(key).startsWith('liga')) return null;
  const r = rng(`plan:${boss}:${key}`);
  if (r() >= BOSS_GIMMICK_CHANCE) return null;
  const team = teamOf(boss, key);
  const megas = team.flatMap(s => (dex.species.get(s.species).otherFormes || []).map(f => dex.species.get(f))
    .filter(f => f.isMega && f.requiredItem).map(f => ({kind: 'mega', species: s.species, item: f.requiredItem})));
  const kinds = [...(megas.length ? ['mega'] : []), 'dynamax', 'tera'];
  const kind = kinds[Math.floor(r() * kinds.length)];
  if (kind === 'mega') return megas[Math.floor(r() * megas.length)];
  if (kind === 'dynamax') return {kind, species: team[Math.floor(r() * team.length)].species};
  return {kind};
}
// El equipo del rival con lo que necesita su plan: la megapiedra o la marca de Dinamax (y Gigamax si existe).
function bossTeam(boss, plan, key) {
  return teamOf(boss, key).map(s => {
    if (!plan || s.species !== plan.species || plan.kind === 'tera') return s;
    if (plan.kind === 'mega') return {...s, item: plan.item};
    return {...s, dynamax: true, gigantamax: dex.species.get(`${s.species}-Gmax`).exists};
  });
}

// Mecanismos por combate: en la Liga, todos (Tera, Mega y Dinamax); contra un rival, los de su generación.
// Las rondas de la Liga se reconocen porque su clave empieza por "liga".
export function battleGimmicks(key, boss) {
  return String(key).startsWith('liga') ? LEAGUE.gimmicks : configOf(boss).gimmicks || [];
}
// Suerte por turno (desde el 13-11; antes, una sola semilla para todo el combate, y así se siguen reproduciendo).
// La suerte es la de siempre (críticos, tiradas de daño, fallos, efectos secundarios…), pero cada turno la saca de su
// propia semilla: cambiar una decisión ya no baraja los dados de todo lo que viene después, así que se puede aprender
// de un intento al siguiente. Antes, cambiar el primer turno lo cambiaba todo y parecía imposible encontrar una línea.
export const TURN_LUCK_FROM = '2026-11-13';
// La práctica (sin fecha en la clave) usa siempre las reglas de ahora.
export const turnLuck = key => (String(key).match(/\d{4}-\d\d-\d\d/)?.[0] || '9') >= TURN_LUCK_FROM;
function seedEachTurn(battle, seedKey) {
  const endTurn = battle.endTurn;
  battle.endTurn = function () {
    this.prng.setSeed(seedFor(`${seedKey}:turn:${this.turn + 1}`).join(','));
    return endTurn.call(this);
  };
}
// `luck`: los dados de este combate (desde el 28-11-2026, una semilla al azar que pone la web al empezar y se guarda con
// las elecciones). Sin ella, la semilla sale solo de la fecha, como antes: el mismo combate para todo el mundo, que ya no
// se usa para combates nuevos pero mantiene las partidas y repeticiones anteriores.
export function newBattle(key, team, boss = 'red', rule = ruleFor(key, boss), luck) {
  const gimmicks = battleGimmicks(key, boss), league = String(key).startsWith('liga');
  const config = configOf(boss), format = league ? 9 : config.format || 9;
  const formatid = `gen${format}${config.doubles ? 'doubles' : ''}customgame${format === 9 && !gimmicks.includes('tera') ? '@@@Terastal Clause' : ''}`;
  const seedKey = `battle:${boss}:${key}${luck ? ':' + luck : ''}`;
  const battle = new Battle({formatid, seed: seedFor(seedKey)});
  battle.setPlayer('p1', {name: 'Tú', team});
  battle.bossPlan = bossPlan(key, boss);
  // Versión de la IA según el día, para que cada combate se reproduzca con la IA que tuvo:
  // 1 = hasta el 14-10 (aiLegacy), 2 = desde el 15-10 (habilidades, clima, frenar mejoras), 3 = desde el 24-10 (Sustituto y Drenadoras).
  const day = String(key).match(/\d{4}-\d\d-\d\d/)?.[0] || '9';
  // 4 = dobles de VGC (iba a estrenarse el 8-11), 5 = individuales más listos desde el 6-11 (incluye la 4) y 6 = sin regalar
  // turnos con Hiperrayo y compañía, desde el 7-11; 7 = Ilusión de Zoroark: la IA ve el disfraz, no al de verdad,
  // desde el 22-11; 8 = habilidades que cambian el tipo de los ataques (Galvanizado y compañía, ver moveType), desde el
  // 29-11. Cada versión incluye las anteriores.
  battle.aiV = day < '2026-10-15' ? 1 : day < '2026-10-24' ? 2 : day < '2026-11-06' ? 3 : day < '2026-11-07' ? 5 : day < '2026-11-22' ? 6 : day < '2026-11-29' ? 7 : 8;
  battle.aiLegacy = battle.aiV === 1; // IA anterior (ver abilityBlocks)
  if (turnLuck(key)) seedEachTurn(battle, seedKey);
  battle.setPlayer('p2', {name: config.doubles ? duoOf(key).name : config.name, team: bossTeam(boss, battle.bossPlan, key)});
  // Dinamax en un combate de Gen 9 (solo la Liga): Showdown lo da por gastado desde el inicio fuera de Gen 8.
  if (format !== 8 && gimmicks.includes('dynamax')) {
    for (const side of battle.sides) { side.dynamaxUsed = false; side.canDynamaxNow = function () { return !this.dynamaxUsed; }; }
  }
  const weather = config.weather;
  if (weather) {
    battle.field.setWeather(weather, battle.p2.pokemon[0]);
    battle.field.weatherState.duration = 0; // 0 = no se acaba
  }
  applyRule(battle, rule);
  return battle;
}

// ---------- IA del rival ----------

const IMMUNE_ABILITY = {Levitate: 'Ground', 'Earth Eater': 'Ground', 'Flash Fire': 'Fire', 'Well-Baked Body': 'Fire', 'Water Absorb': 'Water', 'Storm Drain': 'Water',
  'Dry Skin': 'Water', 'Volt Absorb': 'Electric', 'Lightning Rod': 'Electric', 'Motor Drive': 'Electric', 'Sap Sipper': 'Grass'};
// Habilidades que anulan ataques por su forma, no por su tipo: Surcavientos (viento: Ventisca, Vendaval…),
// Insonorizar (sonido), Antibalas (bombas y balas), Funda (polvos), Cuerpo Áureo (estado) y las que paran la prioridad.
const FLAG_BLOCK = {windrider: 'wind', soundproof: 'sound', bulletproof: 'bullet', overcoat: 'powder'};
const MOLD_BREAKER = ['moldbreaker', 'teravolt', 'turboblaze'];
// ¿La habilidad del objetivo anula este ataque? (Rompemoldes y similares las ignoran.)
// Las anulaciones por forma se tienen en cuenta desde el 15-10-2026: antes la IA no las veía y así se reproducen
// igual los combates guardados de esos días.
function abilityBlocks(user, target, move) {
  const ab = target.ability;
  if (!ab) return false;
  if (target.battle.aiLegacy) return IMMUNE_ABILITY[dex.abilities.get(ab).name] === move.type && move.category !== 'Status';
  if (MOLD_BREAKER.includes(user.ability)) return false;
  if (IMMUNE_ABILITY[dex.abilities.get(ab).name] === move.type && move.category !== 'Status') return true;
  if (move.flags?.[FLAG_BLOCK[ab]]) return true;
  if (ab === 'goodasgold' && move.category === 'Status' && move.target !== 'self' && !move.sideCondition) return true;
  return ['dazzling', 'queenlymajesty', 'armortail'].includes(ab) && move.priority > 0;
}

// Daño esperado aproximado (fracción de la vida del objetivo). No consume PRNG.
export function estimate(user, target, moveId) {
  const move = dex.moves.get(moveId);
  if (move.category === 'Status' || !target || target.fainted) return 0;
  const type = move.type;
  const grav = !target.battle.aiLegacy && type === 'Ground' && target.battle.field.pseudoWeather.gravity;
  if (!grav && (!inverse(target) && !dex.getImmunity(type, target.getTypes()) || abilityBlocks(user, target, move))) return 0;
  const eff = typeEff(type, target);
  if (target.ability === 'wonderguard' && eff <= 1) return 0;
  const v5 = target.battle.aiV >= 5;
  // IA 5: Esfuerzo deja al rival con la vida del usuario; Contraataque y Manto Espejo dependen del golpe recibido (ver scoreMove).
  if (v5 && move.id === 'endeavor') return Math.max(0, target.hp - user.hp) / target.maxhp;
  if (v5 && ['counter', 'mirrorcoat', 'metalburst'].includes(move.id)) return 0;
  const physical = move.category === 'Physical';
  // Stats con mejoras de combate (sin disparar eventos) y los modificadores más comunes a mano.
  let atk = user.getStat(physical ? 'atk' : 'spa', false, true);
  let def = target.getStat(physical || move.overrideDefensiveStat === 'def' ? 'def' : 'spd', false, true);
  if (user.item === 'lightball' && user.species.name === 'Pikachu') atk *= 2;
  if (physical && ['hugepower', 'purepower'].includes(user.ability)) atk *= 2;
  if (user.item === (physical ? 'choiceband' : 'choicespecs')) atk *= 1.5;
  if (physical && user.status === 'brn' && user.ability !== 'guts') atk /= 2;
  if (target.item === 'eviolite' || !physical && target.item === 'assaultvest') def *= 1.5;
  if (physical && target.ability === 'furcoat') def *= 2;
  let bp = move.basePower || 60;
  if (v5 && ['flail', 'reversal'].includes(move.id)) { // IA 5: Azote e Inversión, más fuertes cuanta menos vida le queda
    const r = Math.max(Math.floor(user.hp * 48 / user.maxhp), 1);
    bp = r < 2 ? 200 : r < 5 ? 150 : r < 10 ? 100 : r < 17 ? 80 : r < 33 ? 40 : 20;
  }
  if (user.ability === 'technician' && bp <= 60) bp *= 1.5;
  let mod = user.hasType(type) ? (user.ability === 'adaptability' ? 2 : 1.5) : 1;
  if (user.item === 'lifeorb') mod *= 1.3;
  if (user.item === 'expertbelt' && eff > 1) mod *= 1.2;
  if (target.ability === 'thickfat' && (type === 'Fire' || type === 'Ice')) mod /= 2;
  if (['multiscale', 'shadowshield'].includes(target.ability) && target.hp === target.maxhp) mod /= 2;
  if (move.multihit) bp *= Array.isArray(move.multihit) ? 3 : move.multihit;
  let acc = move.accuracy === true ? 100 : move.accuracy;
  if (!target.battle.aiLegacy) ({mod, acc, def} = fieldMods(user, target, move, mod, acc, def, physical));
  const dmg = ((42 * bp * atk / def) / 50 + 2) * mod * eff * 0.92 * (Math.min(100, acc) / 100);
  return dmg / target.maxhp;
}

// Clima y campos en el daño esperado (desde el 15-10-2026, ver aiLegacy). effectiveWeather ya tiene en cuenta
// Aclimatación y Bucle Aire.
function fieldMods(user, target, move, mod, acc, def, physical) {
  const field = target.battle.field, weather = field.effectiveWeather(), terrain = field.terrain, type = move.type;
  if (weather === 'sunnyday') { if (type === 'Fire') mod *= 1.5; if (type === 'Water') mod *= 0.5; }
  if (weather === 'raindance') { if (type === 'Water') mod *= 1.5; if (type === 'Fire') mod *= 0.5; }
  if (weather === 'sandstorm' && !physical && target.hasType('Rock')) def *= 1.5;
  if ((weather === 'snow' || weather === 'snowscape') && physical && target.hasType('Ice')) def *= 1.5;
  // Precisión según el clima: Trueno y Vendaval no fallan con lluvia (50 % con sol); Ventisca no falla con granizo/nieve.
  if (['thunder', 'hurricane'].includes(move.id)) acc = weather === 'raindance' ? 100 : weather === 'sunnyday' ? 50 : acc;
  if (move.id === 'blizzard' && ['hail', 'snow', 'snowscape'].includes(weather)) acc = 100;
  // Rayo Solar / Cuchilla Solar tardan dos turnos sin sol (y pegan la mitad con lluvia, arena o nieve).
  if (['solarbeam', 'solarblade'].includes(move.id) && weather !== 'sunnyday') mod *= weather ? 0.25 : 0.5;
  if (move.id === 'weatherball' && weather) mod *= 2;
  // Campos: solo afectan a quien toca el suelo.
  const userGround = user.isGrounded(), targetGround = target.isGrounded();
  if (userGround && (terrain === 'electricterrain' && type === 'Electric' || terrain === 'grassyterrain' && type === 'Grass' || terrain === 'psychicterrain' && type === 'Psychic')) mod *= 1.3;
  if (targetGround && terrain === 'mistyterrain' && type === 'Dragon') mod *= 0.5;
  if (targetGround && terrain === 'grassyterrain' && ['earthquake', 'bulldoze', 'magnitude'].includes(move.id)) mod *= 0.5;
  if (targetGround && terrain === 'psychicterrain' && move.priority > 0) mod = 0; // el Campo Psíquico para la prioridad
  return {mod, acc, def};
}

const inverse = target => !!target.battle.field.pseudoWeather.inversebattle;
// Multiplicador por tipos, teniendo en cuenta el combate inverso (inmunes pasan a recibir el doble).
function typeEff(type, target) {
  const types = target.getTypes();
  if (!inverse(target)) return dex.getImmunity(type, types) ? 2 ** dex.getEffectiveness(type, types) : 0;
  return types.reduce((m, t) => m * (dex.getImmunity(type, [t]) ? 2 ** -dex.getEffectiveness(type, t) : 2), 1);
}

// Multiplicador de tipo para las pistas de la interfaz (null = movimiento de estado). Cuenta las habilidades que anulan
// el ataque (Levitación, Absorbe Agua…; en Redle se ven antes del combate), Rompemoldes y la Gravedad, que deja a
// todos en el suelo: si no, la pista decía "eficaz" con Terremoto contra un Pokémon con Levitación.
export function typeMultiplier(user, target, moveId) {
  const base = dex.moves.get(moveId);
  if (base.category === 'Status' || !target) return null;
  const type = moveType(user, base), move = type === base.type ? base : {...base, type};
  const grounded = move.type === 'Ground' && !!target.battle.field.pseudoWeather.gravity;
  if (grounded && !inverse(target)) return 2 ** dex.getEffectiveness(move.type, target.getTypes());
  if (!grounded && abilityBlocks(user, target, move)) return 0;
  return typeEff(move.type, target);
}

// El tipo con el que sale de verdad un ataque (desde la IA 8, el 29-11): Galvanizado, Piel Celeste, Piel Feérica y Piel
// Helada vuelven Eléctricos, Voladores, Hada o Hielo los ataques Normales; Normalidad, todos Normales; Voz Fluida, los
// de sonido, de Agua. Igual que en el simulador. Antes, el botón decía Puño Supremo y salía Rayo Máximo (Golem de Alola).
const ATE = {aerilate: 'Flying', galvanize: 'Electric', pixilate: 'Fairy', refrigerate: 'Ice'};
const NO_RETYPE = new Set(['judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball']);
export function moveType(user, moveId) {
  const move = dex.moves.get(moveId);
  if (!user || (user.battle?.aiV || 0) < 8 || NO_RETYPE.has(move.id) || move.name === 'Tera Blast' && user.terastallized) return move.type;
  const ability = toID(user.ability);
  if (ATE[ability] && move.type === 'Normal') return ATE[ability];
  if (ability === 'normalize') return 'Normal';
  if (ability === 'liquidvoice' && move.flags?.sound) return 'Water';
  return move.type;
}

// Bajo Espacio Raro el más lento mueve primero: para la IA, "más rápido" es al revés.
// IA 4 en dobles y 5 en todo: con la Velocidad de verdad (Viento Afín, parálisis, Pañuelo Elegido, Nado Rápido y compañía).
const speed = p => (p.battle.aiV >= 5 || p.battle.aiV >= 4 && p.battle.gameType === 'doubles' ? realSpeed(p) : p.getStat('spe', false, true)) * (p.battle.field.pseudoWeather.trickroom ? -1 : 1);
export const WEATHER_SPEED = {swiftswim: ['raindance'], chlorophyll: ['sunnyday'], sandrush: ['sandstorm'], slushrush: ['hail', 'snow', 'snowscape']};
// La Velocidad de verdad ahora mismo (también para la pestaña de velocidades del combate).
export function realSpeed(p) {
  let s = p.getStat('spe', false, true);
  if (p.side.sideConditions.tailwind) s *= 2;
  if (p.status === 'par' && p.ability !== 'quickfeet') s /= 2;
  if (p.item === 'choicescarf') s *= 1.5;
  if (WEATHER_SPEED[p.ability]?.includes(p.battle.field.effectiveWeather())) s *= 2;
  return s;
}
// Lo máximo que `user` puede quitarle a `target` (fracción de su vida máxima).
const bestDamage = (user, target) => Math.max(0, ...user.moveSlots.map(m => estimate(user, target, m.id)));

// Frenar al que se mejora (desde el 15-10-2026): la IA ve los ataques del rival, como en la vista previa de equipos.
// Con +2 o más: Rugido / Remolino / Cola Dragón / Llave Giro para echarlo, Niebla o Niebla Clara para borrar las
// mejoras, Canto Mortal si va muy subido. Antes de que se mejore: Mofa. Si acaba de usar un movimiento de estado: Otra Vez.
const SELF_BOOSTS = ['atk', 'def', 'spa', 'spd', 'spe'];
function setsUp(slot) {
  const m = dex.moves.get(slot.id), b = m.target === 'self' ? m.boosts : m.self?.boosts;
  return m.category === 'Status' && !!b && Object.values(b).some(v => v > 0);
}
function counterSetup(target, move, dmg) {
  const boosted = SELF_BOOSTS.reduce((a, k) => a + Math.max(0, target.boosts[k] || 0), 0);
  const bench = target.side.pokemon.some(p => !p.fainted && !p.isActive);
  const damaging = move.category !== 'Status';
  if (damaging && dmg === 0) return null; // no le afecta (inmune)
  if (move.forceSwitch && boosted >= 2 && bench && !target.volatiles.ingrain && target.ability !== 'suctioncups' && !target.volatiles.dynamax) return 1.6 + dmg * 0.1;
  if (move.id === 'haze') return boosted >= 2 ? 1.6 : 0;
  if (move.id === 'clearsmog' && boosted >= 2) return 1.5 + dmg;
  if (move.id === 'perishsong') return boosted >= 3 && !target.volatiles.perishsong ? 1.1 : 0;
  if (move.id === 'taunt') return target.volatiles.taunt || !target.moveSlots.some(setsUp) ? 0 : boosted >= 2 ? 0.5 : 0.8;
  if (move.id === 'encore') {
    const last = target.lastMove && dex.moves.get(target.lastMove.id);
    return last?.category === 'Status' && !target.volatiles.encore ? 1.2 : 0;
  }
  return null;
}

function scoreMove(user, target, slot, threat) {
  const move = dex.moves.get(slot.id);
  const hp = user.hp / user.maxhp, foeHp = target.hp / target.maxhp;
  let dmg = estimate(user, target, slot.id);
  // IA 3 (desde el 24-10): contra un Sustituto, los movimientos de estado al rival no sirven y un golpe normal solo
  // rompe el muñeco (vale como mucho lo que un 25 % de vida); los de sonido o con Allanamiento lo atraviesan.
  if (user.battle.aiV >= 3 && target.volatiles.substitute && !(move.flags?.sound || user.ability === 'infiltrator')) {
    if (move.category === 'Status' && move.target !== 'self' && move.target !== 'allySide' && !move.sideCondition
      && !move.weather && !move.terrain && !move.pseudoWeather && !move.forceSwitch) return 0;
    if (move.category !== 'Status') dmg = Math.min(dmg, move.multihit ? 0.4 : 0.25);
  }
  if (!user.battle.aiLegacy && !(move.category === 'Status' && move.target !== 'self' && abilityBlocks(user, target, move))) {
    const counter = counterSetup(target, move, dmg);
    if (counter !== null) return counter;
  }
  const v5 = user.battle.aiV >= 5;
  // IA 5: Contraataque y Manto Espejo devuelven el doble del golpe recibido: solo si el rival pega de ese tipo, va antes
  // y no la deja K.O. Nunca cuentan como K.O. seguro (el rival podría no atacar así).
  if (v5 && ['counter', 'mirrorcoat'].includes(move.id)) {
    if ((move.id === 'counter') !== hitsPhysical(target) || speed(target) <= speed(user) || threat >= hp) return 0.05;
    const back = 2 * threat * user.maxhp / target.maxhp;
    return back >= foeHp ? 1.5 : back;
  }
  // IA 5: Protección y Escudo Real en individuales. Escudo Real contra quien pega por contacto (le baja el Ataque);
  // si no, solo para que el veneno, la quemadura o las Drenadoras del rival hagan su trabajo.
  if (v5 && move.stallingMove) {
    if (user.volatiles.stall) return 0;
    if (move.id === 'kingsshield' && hitsPhysical(target)) return 0.8;
    return ['psn', 'tox', 'brn'].includes(target.status) || target.volatiles.leechseed ? 0.6 : 0.05;
  }
  if (move.category !== 'Status') {
    // Los que obligan a recargar (Anillo Ígneo, Gigaimpacto…) solo compensan si rematan.
    if (dmg < foeHp) return move.self?.volatileStatus === 'mustrecharge' ? dmg * 0.6 : dmg;
    // IA 5: con la vida llena, Banda Focus y Robustez aguantan un golpe que les dejaría K.O. (no los de varios golpes).
    if (v5 && target.hp === target.maxhp && !move.multihit && (target.item === 'focussash' || target.ability === 'sturdy' && !MOLD_BREAKER.includes(user.ability))) {
      return move.self?.volatileStatus === 'mustrecharge' ? 0.5 : 0.95;
    }
    // Puede dejarle K.O.: prioridad si el rival es más rápido y también nos deja K.O.
    const outsped = speed(target) >= speed(user) && threat >= hp;
    // IA 6: rematar con Hiperrayo, Gigaimpacto o Anillo Ígneo regala un turno al siguiente Pokémon del rival para mejorarse.
    // Si otro ataque también remata, ese; si no, solo merece la pena con su último Pokémon o si de todos modos va a caer, y
    // casi nunca si en su banquillo hay alguien que se aprovecharía (Danza Espada, Paz Mental…).
    if (user.battle.aiV >= 6 && move.self?.volatileStatus === 'mustrecharge' && target.side.pokemon.some(p => !p.fainted && p !== target) && !outsped) {
      return target.side.pokemon.some(p => !p.fainted && !p.isActive && p.moveSlots.some(setsUp)) ? 0.5 : 1.2;
    }
    return 2 + (move.priority > 0 && outsped ? 2 : 0) + dmg * 0.01;
  }
  // Movimientos de estado.
  if (move.target !== 'self' && abilityBlocks(user, target, move)) return 0;
  const types = target.getTypes();
  if (move.status) {
    if (target.status || !dex.getImmunity(move.type, types)) return 0;
    if (!user.battle.aiLegacy && target.isGrounded() && (user.battle.field.terrain === 'mistyterrain'
      || move.status === 'slp' && user.battle.field.terrain === 'electricterrain')) return 0;
    if (move.status === 'par' && (target.hasType('Electric') || target.hasType('Ground') && move.id === 'thunderwave')) return 0;
    if ((move.status === 'tox' || move.status === 'psn') && (target.hasType('Poison') || target.hasType('Steel'))) return 0;
    if (move.flags?.powder && target.hasType('Grass')) return 0;
    // IA 5: inmunidades por habilidad u objeto, quemar al que pega físico, paralizar al que te adelanta (nunca con Espacio
    // Raro) y Tóxico al que aguanta mucho (contra el que pega fuerte, mejor atacar).
    if (v5) {
      if (STATUS_IMMUNE[move.status]?.includes(target.ability) || ['comatose', 'purifyingsalt'].includes(target.ability) || target.side.sideConditions.safeguard
        || move.status === 'brn' && target.hasType('Fire') || move.flags?.powder && target.item === 'safetygoggles') return 0;
      if (move.status === 'brn') return hitsPhysical(target) && !['guts', 'flareboost', 'magicguard'].includes(target.ability) ? 0.6 + 0.4 * Math.min(1, threat) : 0.15;
      if (move.status === 'par') return user.battle.field.pseudoWeather.trickroom ? 0.05 : speed(target) > speed(user) && speed(target) / 2 < speed(user) ? 0.75 : 0.25;
      if (move.status === 'tox' || move.status === 'psn') return bestDamage(user, target) < 0.3 ? 0.7 : 0.35;
    }
    return move.status === 'slp' ? 0.75 : move.status === 'par' && speed(target) > speed(user) ? 0.5 : 0.3;
  }
  if (move.id === 'rest') return hp < 0.4 && user.status !== 'slp' ? 0.85 : 0;
  if (move.heal || ['morningsun', 'synthesis', 'moonlight', 'roost', 'recover', 'slackoff'].includes(move.id)) return hp < 0.5 ? 0.9 : 0;
  const boosts = move.boosts || move.self?.boosts;
  if (boosts && move.target === 'self') {
    const raised = Object.keys(boosts).filter(k => boosts[k] > 0);
    const already = Math.max(...raised.map(k => user.boosts[k] || 0));
    // Mejorar solo si el rival no nos puede hacer mucho daño este turno.
    return already < 2 && hp > 0.6 && threat < 0.45 ? 0.9 : 0;
  }
  // Pantallas y trampas (Reflejo, Pantalla Luz, Púas, Trampa Rocas…): si no están puestas y hay tiempo.
  if (move.sideCondition) {
    const side = move.target === 'foeSide' ? target.side : user.side;
    if (side.sideConditions[toID(move.sideCondition)]) return 0;
    const physicalFoe = target.getStat('atk', true, true) >= target.getStat('spa', true, true);
    if (move.id === 'reflect' && !physicalFoe || move.id === 'lightscreen' && physicalFoe) return 0.1;
    return threat < 0.6 && hp > 0.5 ? 0.55 : 0.05;
  }
  if (!user.battle.aiLegacy) {
    const field = user.battle.field;
    if (move.weather) return field.weather === toID(move.weather) ? 0 : 0.4; // poner su clima si no está
    if (move.terrain) return field.terrain === toID(move.terrain) ? 0 : 0.4;
    if (move.pseudoWeather) return field.pseudoWeather[toID(move.pseudoWeather)] ? 0 : 0.35;
  }
  // Confusión, Tóxico ya cubierto por `status`: confundir al rival si aún no lo está.
  if (move.volatileStatus === 'confusion') return target.volatiles.confusion ? 0 : 0.3;
  return 0.05;
}

// Elección del jugador `side` dada la petición actual. Determinista.
// Ilusión (desde la IA 7): mientras decide, el Zoroark disfrazado del otro lado tiene los tipos de su disfraz, como lo
// vería un jugador (antes la IA lo "veía" y le tiraba ataques eficaces contra el Zoroark de verdad). Se deshace al acabar.
export function aiChoice(battle, sideId = 'p2') {
  const fooled = battle.aiV >= 7 ? battle.sides.filter(s => s.id !== sideId).flatMap(s => s.active).filter(p => p?.illusion && !p.fainted) : [];
  for (const p of fooled) {
    const fake = p.illusion;
    p.getTypes = (...args) => fake.getTypes(...args);
    p.hasType = type => fake.hasType(type);
  }
  try { return decide(battle, sideId); } finally {
    for (const p of fooled) { delete p.getTypes; delete p.hasType; }
  }
}
function decide(battle, sideId) {
  const side = battle[sideId];
  const req = side.activeRequest;
  if (!req || req.wait) return null;
  if (req.teamPreview) return 'default'; // el orden ya viene dado: el primero sale a combatir
  if (battle.gameType === 'doubles') return doublesChoice(battle, side);
  const foe = side.foe.active[0];
  if (req.forceSwitch && side.slotConditions[0]?.revivalblessing) {
    const dead = side.pokemon.map((p, i) => [p, i]).filter(([p]) => p.fainted).sort((a, b) => b[0].maxhp - a[0].maxhp)[0];
    return dead ? 'switch ' + (dead[1] + 1) : 'default';
  }
  if (req.forceSwitch) return 'switch ' + bestSwitch(side, foe);
  const me = side.active[0];
  const threat = bestDamage(foe, me);
  const moves = req.active[0].moves;
  let best = -1, bestScore = -1;
  moves.forEach((m, i) => {
    if (m.disabled || m.pp === 0) return;
    const s = scoreMove(me, foe, m, threat);
    if (s > bestScore) [best, bestScore] = [i, s];
  });
  // Cambiar si: está bloqueado (objeto Elección) en algo inútil, o apenas hace daño y el rival le pega fuerte,
  // o va a caer antes de actuar sin poder dejar K.O. — siempre que haya alguien que aguante mejor.
  const hp = me.hp / me.maxhp, foeFaster = speed(foe) >= speed(me), v5 = battle.aiV >= 5;
  const lockedUseless = moves.filter(m => !m.disabled).length === 1 && bestScore < 0.15;
  // IA 5: con la vida llena, Banda Focus o Robustez aguantan el golpe: no está perdida.
  const holds = v5 && me.hp === me.maxhp && (me.item === 'focussash' || me.ability === 'sturdy');
  const doomed = threat >= hp && foeFaster && bestScore < 2 && !holds;
  // IA 3: con Drenadoras encima, cambiar se las quita (si no va a dejar K.O. este turno y aún tiene vida que salvar).
  // (No si acaba de entrar: si no, el rival le vuelve a sembrar y se pasa el combate cambiando.)
  const seeded = battle.aiV >= 3 && me.volatiles.leechseed && me.activeTurns >= 2 && hp > 0.25 && hp < 0.7 && bestScore < 2;
  // IA 5: también sale si va a dormirse (Bostezo), con Canto Mortal a punto, con lo que usa para pegar bajado dos niveles
  // (Intimidación…) o con el Tóxico ya avanzado; entonces basta con que el que entra no caiga de un golpe.
  const stat = hitsPhysical(me) ? 'atk' : 'spa';
  const wants = v5 && bestScore < 2 && (me.volatiles.yawn && !me.status || me.volatiles.perishsong?.duration === 1
    || me.boosts[stat] <= -2 || me.status === 'tox' && (me.statusState.stage || 0) >= 3 && hp > 0.3);
  if (!req.active[0].trapped && (lockedUseless || bestScore < 0.3 && threat >= 0.5 || doomed && hp > 0.3 || seeded || wants)) {
    const i = bestSwitch(side, foe) - 1, p = side.pokemon[i];
    const safe = p && bestDamage(foe, p) <= (wants ? 0.5 * p.hp / p.maxhp : Math.min(threat * 0.6, 0.5 * p.hp / p.maxhp));
    if (p && !p.isActive && !p.fainted && safe && bestDamage(p, foe) >= 0.25) return 'switch ' + (i + 1);
  }
  if (best < 0) return 'default';
  const r = req.active[0];
  const gimmick = r.canMegaEvo ? ' mega' : r.canDynamax && me.set.dynamax ? ' dynamax'
    : r.canZMove?.[best] && zNow(side, me, foe, me.moveSlots[best].id) ? ' zmove'
    : r.canTerastallize && sideId === 'p2' && teraNow(battle, side, me, foe) ? ' terastallize' : '';
  return 'move ' + (best + 1) + gimmick;
}

// ---------- IA en dobles ----------
// Misma estimación que en individuales, más lo propio del formato: Sorpresa el primer turno, Viento Afín y Espacio Raro
// de entrada, clima solo si el equipo le saca partido, redirigir, Protección cuando hay peligro, ataques a los dos rivales
// (al 75 %) sin dañar al compañero, y no gastar dos ataques en quien ya va a caer.
const WEATHER_FANS = {sunnyday: ['chlorophyll', 'solarpower'], raindance: ['swiftswim', 'raindish']};
const alive = list => list.filter(p => p && !p.fainted);
const meanSpeed = list => list.reduce((a, p) => a + speed(p), 0) / (list.length || 1);
// Lo que vale una jugada a un objetivo, contando lo que ya le ha reservado el compañero este turno.
function aimedScore(user, target, slot, threat, planned) {
  const left = target.hp / target.maxhp - (planned.get(target) || 0);
  const dmg = estimate(user, target, slot.id), score = scoreMove(user, target, slot, threat);
  if (planned.has(target) && left <= 0) return score * 0.2; // ya cae con el golpe del compañero
  if (dmg >= left && dmg < target.hp / target.maxhp) return Math.max(score, 1.5); // entre los dos, K.O.
  // IA 4: si no hay K.O., al rival que más daño les hace (como haría un jugador de VGC), no al que más fácil se lo pone,
  // y mejor al que se acaba de proteger (repetir Protección suele fallar).
  if (user.battle.aiV >= 4 && score < 2 && dmg > 0) return score + 0.25 * Math.min(1, threatOf(target, user.side)) + (target.volatiles.stall ? 0.15 : 0);
  return score;
}

// ---------- IA 4 en dobles: como un jugador de VGC (desde el 8-11-2026) ----------
// Quema a los atacantes físicos, paraliza al que la adelanta (nunca con Espacio Raro), Mofa a quien prepara la jugada,
// valora bajar características (Viento Hielo, Electrotela, Alarido…) sin regalarle nada a Competitivo o Despechado,
// aguanta con Protección el último turno del Viento Afín o el Espacio Raro del rival, usa Vastaguardia solo contra
// ataques en área y cambia como un jugador: si le han bajado lo que usa para pegar, si va a dormirse, con Canto Mortal
// o si está perdida y alguien del banquillo aguanta mejor. Al sacar a alguien cuenta la Intimidación.
const threatOf = (f, side) => Math.max(0, ...alive(side.active).map(p => bestDamage(f, p)));
const hitsPhysical = p => p.getStat('atk', true, true) >= p.getStat('spa', true, true) && p.moveSlots.some(m => dex.moves.get(m.id).category === 'Physical');
const isSupport = m => ['trickroom', 'tailwind', 'followme', 'ragepowder', 'spore', 'sleeppowder'].includes(m.id) || setsUp(m);
const STATUS_IMMUNE = {slp: ['insomnia', 'vitalspirit', 'sweetveil'], par: ['limber'], brn: ['waterveil', 'waterbubble', 'thermalexchange', 'flashfire', 'wellbakedbody'],
  tox: ['immunity', 'pastelveil'], psn: ['immunity', 'pastelveil']};
// Movimientos de estado contra `f` (null = como siempre). `base` es lo que da scoreMove: 0 si no le afecta.
function vgcStatus(me, f, move, base) {
  const status = move.status;
  if (status) {
    if (!base || STATUS_IMMUNE[status]?.includes(f.ability) || ['comatose', 'purifyingsalt'].includes(f.ability) || f.side.sideConditions.safeguard
      || status === 'brn' && f.hasType('Fire') || move.flags?.powder && f.item === 'safetygoggles') return 0;
    if (status === 'brn') return hitsPhysical(f) && !['guts', 'flareboost', 'magicguard'].includes(f.ability) ? 1.3 + 0.3 * Math.min(1, threatOf(f, me.side)) : 0.15;
    if (status === 'par') return f.battle.field.pseudoWeather.trickroom ? 0.05 : alive(me.side.active).some(p => speed(f) > speed(p) && speed(f) / 2 < speed(p)) ? 1.3 : 0.3;
    return null;
  }
  if (move.id === 'taunt' && !f.volatiles.taunt && f.ability !== 'oblivious') {
    const support = f.moveSlots.filter(m => dex.moves.get(m.id).category === 'Status' && !dex.moves.get(m.id).stallingMove);
    if (support.some(m => m.id === 'trickroom') && !f.battle.field.pseudoWeather.trickroom) return 1.5;
    if (support.length) return Math.max(base, 0.9);
  }
  return null;
}
// Lo que vale bajarle características con un ataque que siempre lo hace.
function dropValue(me, f, move) {
  const drops = move.secondary?.chance === 100 && move.secondary.boosts;
  if (!drops || ['clearbody', 'whitesmoke', 'fullmetalbody', 'shielddust'].includes(f.ability) || ['clearamulet', 'covertcloak'].includes(f.item)) return 0;
  if (['defiant', 'competitive', 'mirrorarmor'].includes(f.ability)) return -0.6;
  let v = 0;
  if (drops.spe) v += f.battle.field.pseudoWeather.trickroom ? -0.3 : alive(me.side.active).some(p => speed(f) > speed(p) && speed(f) * 2 / 3 < speed(p)) ? 0.45 : 0.1;
  if (drops.atk && hitsPhysical(f) || drops.spa && !hitsPhysical(f)) v += 0.3;
  return v;
}
const NO_INTIMIDATE = ['clearbody', 'hypercutter', 'innerfocus', 'oblivious', 'owntempo', 'scrappy', 'whitesmoke', 'fullmetalbody', 'guarddog', 'mirrorarmor'];
const intimidates = (p, foes) => p.ability === 'intimidate' && !foes.some(f => ['defiant', 'competitive'].includes(f.ability))
  && foes.some(f => hitsPhysical(f) && !NO_INTIMIDATE.includes(f.ability) && f.item !== 'clearamulet');
// ¿Mejor salir? Devuelve cuánto mejor tiene que estar el del banquillo (null = se queda).
function wantsOut(me, best, foes) {
  if (best.score >= 2) return null; // deja K.O. a alguien: se queda
  if (me.volatiles.yawn && !me.status || me.volatiles.perishsong?.duration === 1) return -Infinity;
  const stat = hitsPhysical(me) ? 'atk' : me.moveSlots.some(m => dex.moves.get(m.id).category === 'Special') ? 'spa' : null;
  if (stat && (me.boosts[stat] <= -2 || me.boosts[stat] === -1 && best.score < 0.6)) return 0.3;
  const hp = me.hp / me.maxhp, pressure = foes.reduce((a, f) => a + bestDamage(f, me), 0);
  return hp > 0.35 && best.score < 1 && pressure >= hp && foes.every(f => speed(f) > speed(me)) ? 0.5 : null;
}
function doublesScore(me, ally, foes, slot, threat, plan) {
  const move = dex.moves.get(slot.id), battle = me.battle, side = me.side, field = battle.field;
  const hp = me.hp / me.maxhp, team = alive(side.pokemon), allyIn = ally && !ally.fainted;
  if (move.stallingMove) {
    if (me.volatiles.stall) return 0;
    const pressure = foes.reduce((a, f) => a + bestDamage(f, me), 0);
    // IA 4: también se protege si uno solo la deja K.O. siendo más rápido, mientras el compañero ataca.
    const outsped = battle.aiV >= 4 && foes.some(f => bestDamage(f, me) >= hp && speed(f) > speed(me));
    // IA 4: el último turno del Viento Afín o el Espacio Raro que les deja mover antes, se aguanta con Protección.
    const ending = battle.aiV >= 4 && foes.some(f => speed(f) > speed(me))
      && (side.foe.sideConditions.tailwind?.duration === 1 || field.pseudoWeather.trickroom?.duration === 1);
    if (ending && pressure >= hp * 0.5) return 1.1;
    return pressure >= hp || outsped ? (allyIn ? 1.05 : 0.5) : 0.1;
  }
  if (battle.aiV >= 4 && move.id === 'wideguard') {
    if (side.sideConditions.wideguard) return 0;
    const spread = foes.reduce((a, f) => a + Math.max(0, ...f.moveSlots.map(s => dex.moves.get(s.id)).filter(x => ['allAdjacentFoes', 'allAdjacent'].includes(x.target))
      .map(x => alive(side.active).reduce((b, p) => b + estimate(f, p, x.id) * 0.75, 0))), 0);
    return spread >= 0.6 ? 1.1 : 0.05;
  }
  if (move.id === 'fakeout') return me.activeMoveActions ? 0 : null;
  if (['followme', 'ragepowder'].includes(move.id)) {
    if (!allyIn) return 0;
    const needsCover = ally.moveSlots.some(m => ['tailwind', 'trickroom', 'dragondance', 'swordsdance'].includes(m.id));
    return needsCover && !ally.activeMoveActions ? 1.9 : foes.some(f => bestDamage(f, ally) >= ally.hp / ally.maxhp) ? 1.2 : 0.2;
  }
  if (move.id === 'helpinghand') return allyIn && foes.some(f => bestDamage(ally, f) >= 0.3) ? 0.7 : 0;
  if (move.id === 'tailwind') return side.sideConditions.tailwind ? 0 : meanSpeed(alive(side.active)) < meanSpeed(foes) ? 1.95 : 1.1;
  if (move.id === 'trickroom') return field.pseudoWeather.trickroom || plan.room ? 0 : meanSpeed(alive(side.active)) < meanSpeed(foes) ? 1.95 : 0.1;
  if (WEATHER_FANS[move.id]) {
    if (field.effectiveWeather() === move.id) return 0;
    return team.some(p => WEATHER_FANS[move.id].includes(p.ability)) ? 1.95 : 0.1;
  }
  return null; // sin regla propia: se puntúa contra cada objetivo
}
// La mejor jugada del Pokémon del hueco `i`: {score, text, target}.
function slotPlan(side, i, plan) {
  const me = side.active[i], ally = side.active[1 - i], foes = alive(side.foe.active), r = side.activeRequest.active[i];
  const threat = Math.max(0, ...foes.map(f => bestDamage(f, me))), v4 = side.battle.aiV >= 4;
  let best = {score: -1, text: 'default'};
  const take = (score, text, target) => { if (score > best.score) best = {score, text, target}; };
  r.moves.forEach((m, j) => {
    if (m.disabled || m.pp === 0) return;
    const move = dex.moves.get(m.id), base = `move ${j + 1}`, kind = m.target;
    if (!kind) return take(1, base); // atado a un ataque (segundo turno de Rayo Meteórico, Enfado…): sin objetivo que elegir
    const own = doublesScore(me, ally, foes, m, threat, plan), aimsFoe = ['normal', 'any', 'adjacentFoe'].includes(kind);
    if (own !== null) {
      if (aimsFoe) return foes[0] && take(own, `${base} ${side.foe.active.indexOf(foes[0]) + 1}`); // Sorpresa ya gastada
      return take(own, ['adjacentAlly', 'adjacentAllyOrSelf'].includes(kind) ? `${base} ${-(1 - i + 1)}` : base);
    }
    if (aimsFoe) {
      for (const f of foes) {
        let score = aimedScore(me, f, m, threat, plan.aimed);
        // IA 4: Sorpresa al que más daño hace o al que prepara la jugada (Espacio Raro, Viento Afín, Danza Dragón…).
        if (move.id === 'fakeout') score = (v4 ? !estimate(me, f, m.id) || f.item === 'covertcloak' : f.hasType('Ghost')) || f.ability === 'innerfocus' || plan.flinched === f ? 0
          : 1.8 + (v4 ? 0.4 * Math.min(1, threatOf(f, side)) + (f.moveSlots.some(isSupport) ? 0.3 : 0) : estimate(me, f, m.id));
        else if (v4 && move.category === 'Status') score = vgcStatus(me, f, move, score) ?? score;
        else if (v4 && score < 2 && estimate(me, f, m.id) > 0) score += dropValue(me, f, move);
        if (move.status === 'slp' && score > 0) score = plan.slept === f ? 0.1 : 1.3;
        if (v4 && move.status && plan.slept === f) score = 0.1; // su compañero ya le pone un estado
        take(score, `${base} ${side.foe.active.indexOf(f) + 1}`, f);
      }
    } else if (kind === 'allAdjacentFoes' || kind === 'allAdjacent') {
      let score = foes.reduce((a, f) => {
        const e = estimate(me, f, m.id) * 0.75, left = f.hp / f.maxhp;
        return a + Math.min(1.5, e >= left ? 1.5 : e) + (v4 && e > 0 && e < left ? dropValue(me, f, move) : 0);
      }, 0);
      if (kind === 'allAdjacent' && ally && !ally.fainted) {
        const hurt = estimate(me, ally, m.id) * 0.75;
        score -= hurt >= ally.hp / ally.maxhp ? 2 : hurt * 1.5;
      }
      take(score, base);
    } else if (['adjacentAlly', 'adjacentAllyOrSelf'].includes(kind)) take(0.05, `${base} ${-(1 - i + 1)}`);
    else take(foes.length ? scoreMove(me, foes[0], m, threat) : 0.05, base);
  });
  return best;
}
// A quién sacar: el del banquillo que mejor aguante a los rivales que hay en el campo y más les haga.
// IA 4: según la vida que le queda, si cae antes de mover y con la Intimidación de bonus.
function switchValue(p, foes) {
  if (p.battle.aiV < 4) return foes.reduce((a, f) => a + bestDamage(p, f) - bestDamage(f, p), 0);
  const hp = p.hp / p.maxhp;
  return foes.reduce((a, f) => {
    const off = Math.min(1, bestDamage(p, f) / (f.hp / f.maxhp)), def = Math.min(1, bestDamage(f, p) / hp);
    return a + off - def - (def >= 1 && speed(f) > speed(p) ? 0.5 : 0);
  }, intimidates(p, foes) ? 0.4 : 0);
}
function doublesSwitch(side, used) {
  const foes = alive(side.foe.active);
  let best = 0, bestValue = -Infinity;
  side.pokemon.forEach((p, i) => {
    if (p.fainted || p.isActive || used.has(i)) return;
    const v = switchValue(p, foes);
    if (v > bestValue) [best, bestValue] = [i + 1, v];
  });
  return best;
}
function doublesChoice(battle, side) {
  const req = side.activeRequest, used = new Set();
  if (req.forceSwitch) {
    return req.forceSwitch.map((forced, i) => {
      if (!forced) return 'pass';
      if (side.slotConditions[i]?.revivalblessing) {
        const dead = side.pokemon.map((p, n) => [p, n]).filter(([p]) => p.fainted).sort((a, b) => b[0].maxhp - a[0].maxhp)[0];
        return dead ? `switch ${dead[1] + 1}` : 'pass';
      }
      const n = doublesSwitch(side, used);
      if (!n) return 'pass';
      used.add(n - 1);
      return `switch ${n}`;
    }).join(', ');
  }
  const plan = {aimed: new Map(), room: false, flinched: null, slept: null};
  return side.active.map((me, i) => {
    if (me.fainted || me.volatiles.commanding) return 'pass';
    const best = slotPlan(side, i, plan), r = req.active[i];
    // Sin nada útil y con alguien mejor en el banquillo: cambia. IA 4: también si le conviene salir (ver wantsOut).
    const margin = best.score < 0.15 ? -Infinity : battle.aiV >= 4 ? wantsOut(me, best, alive(side.foe.active)) : null;
    if (margin !== null && !r.trapped) {
      const n = doublesSwitch(side, used), foes = alive(side.foe.active);
      if (n && (margin === -Infinity || switchValue(side.pokemon[n - 1], foes) > switchValue(me, foes) + margin)) { used.add(n - 1); return `switch ${n}`; }
    }
    const moveId = /^move (\d)/.test(best.text) ? r.moves[+best.text[5] - 1].id : '';
    if (best.target) plan.aimed.set(best.target, (plan.aimed.get(best.target) || 0) + estimate(me, best.target, moveId));
    if (moveId === 'trickroom') plan.room = true;
    if (moveId === 'fakeout') plan.flinched = best.target;
    const status = dex.moves.get(moveId).status; // IA 4: cualquier estado, no solo dormir, para no repetirlo
    if (best.target && (status === 'slp' || battle.aiV >= 4 && status)) plan.slept = best.target;
    return best.text;
  }).join(', ');
}

// Movimiento Z (uno por combate): lo guarda para cuando remata, cuando le quedan pocos PS o con su último Pokémon.
function zNow(side, me, foe, moveId) {
  const move = dex.moves.get(moveId), z = move.zMove?.basePower;
  if (!z || move.category === 'Status') return false;
  return estimate(me, foe, moveId) * z / (move.basePower || 60) >= foe.hp / foe.maxhp || me.hp / me.maxhp <= 0.5
    || side.pokemon.filter(p => !p.fainted).length === 1;
}

// ¿Teracristaliza ahora el rival? Solo si su plan es Tera, o si el Pokémon reservado para Mega/Dinamax
// cayó sin llegar a usarlo. Lo hace cuando el tipo Tera le protege del mejor ataque del rival o si es el último.
function teraNow(battle, side, me, foe) {
  const plan = battle.bossPlan;
  if (!plan) return false;
  if (plan.kind === 'tera' && plan.species) return me.set.species === plan.species;
  if (plan.kind !== 'tera') {
    const ace = side.pokemon.find(p => p.set.species === plan.species);
    const used = battle.log.some(l => l.startsWith('|-mega|p2a') || /^\|-start\|p2a: [^|]+\|Dynamax/.test(l));
    if (!ace?.fainted || used) return false;
  }
  const last = side.pokemon.filter(p => !p.fainted).length === 1;
  const worst = foe.moveSlots.map(m => dex.moves.get(m.id)).filter(m => m.category !== 'Status')
    .sort((a, b) => estimate(foe, me, b.id) - estimate(foe, me, a.id))[0];
  if (!worst) return last;
  const types = me.getTypes(), tera = [me.teraType];
  const eff = t => dex.getImmunity(worst.type, t) ? 2 ** dex.getEffectiveness(worst.type, t) : 0;
  return last || eff(tera) < eff(types);
}

function bestSwitch(side, foe) {
  let best = 0, bestScore = -Infinity;
  side.pokemon.forEach((p, i) => {
    if (p.fainted || p.isActive) return;
    let s = p.hp / p.maxhp * 0.2;
    if (foe && !foe.fainted) { // si caen los dos a la vez, el rival aún no ha salido: elegir solo por vida
      // Quién gana el intercambio: daño hecho y recibido, y quién deja K.O. primero según la Velocidad.
      const hp = p.hp / p.maxhp, foeHp = foe.hp / foe.maxhp, off = bestDamage(p, foe), def = bestDamage(foe, p);
      const faster = speed(p) > speed(foe);
      s += Math.min(off, foeHp) / foeHp - Math.min(def, hp) / hp;
      if (off >= foeHp && (faster || def < hp)) s += 1.5;
      if (def >= hp && !faster) s -= 1.5;
    }
    if (s > bestScore) [best, bestScore] = [i, s];
  });
  return best + 1;
}

// Aplica una elección del jugador y deja que Red responda hasta que vuelva a tocarle al jugador.
export function play(battle, choice) {
  if (!choice && battle.p1.activeRequest?.teamPreview) battle.choose('p1', 'default');
  // Rendirse: el combate acaba como derrota (queda en las elecciones, así que también se reproduce).
  if (choice === 'forfeit') { if (!battle.ended) battle.lose('p1'); return true; }
  if (choice && !battle.choose('p1', choice)) return false;
  for (let guard = 0; guard < 10 && !battle.ended; guard++) {
    const c = aiChoice(battle, 'p2');
    if (!c || battle.p2.isChoiceDone()) break;
    // Red de seguridad: si la IA eligiera algo inválido, el combate no puede quedarse parado.
    if (!battle.choose('p2', c)) battle.choose('p2', 'default');
  }
  return true;
}

// Reconstruye el combate de hoy a partir de las elecciones guardadas.
export function replay(key, team, choices, boss = 'red', rule, luck) {
  const battle = newBattle(key, team, boss, rule, luck);
  play(battle, null);
  for (const c of choices) play(battle, c);
  return battle;
}
