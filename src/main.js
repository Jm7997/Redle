// Interfaz: rivales diarios, Liga, vista previa de equipos, combate animado a partir del log de Showdown,
// resultado, repeticiones compartibles y ajustes.
import {Dex} from '@pkmn/sim';
import {Sprites, Icons} from '@pkmn/img';
import {today, msToNext, dayNumber, dailyPool, leaguePool, leagueLineup, ruleFor, battleGimmicks, teamOf, BOSSES, LEAGUE, DOUBLES, duoOf, nextSunday, doublesOpen, poolOf, pokedexList, play, replay, typeMultiplier, RETO, NORMAL, isReto, retoOpen, retoBoss, retoPool, bossPool, PICK, turnLuck, moveType, bossOpen, bossActive, nextActive, rematchOn, rotationAt, debutOn, champNormal, champOf, isChampNormal, realSpeed, WEATHER_SPEED} from './game.js';
import {SEASONS, seasonOf, seasonDaysLeft} from './seasons.js';
import {T, LANG, setLang, setBoss, bossWhere, ruleHtml, typeName, moveName, itemName, abilityName, moveDesc, abilityDesc, itemDesc, loadDescs, itemIcon, FIELD_ICON, FIELD_INFO, RULE_TEXT, RULE_ICON} from './i18n.js';
import {audio, setMusic, setSfx, playMusic, jingle, sfx, cry, lowHpAlarm, setTension} from './audio.js';
import {NEWS} from './news.js';
import {qrSvg} from './qr.js';
import {PUSH_HOURS, pushSupported, pushIsOn, pushHour, pushOn, pushOff, pushRefresh} from './push.js';
import {sendResult, dailyStats, dailyRank, dailyTop, dailyWins, sendFeedback, myLetters, currentPoll, pollVote, weeklyReto, saveProgress, loadProgress, setNickname, deleteMyData, playerId, UUID_RE} from './stats.js';
import {setupFx, setSpeed, animateMove, floatText, statFx, popup, flash, sparkle, center, throwBall} from './fx.js';

const dex = Dex.forGen(9);
const $ = s => document.querySelector(s);
const el = (tag, cls, html) => Object.assign(document.createElement(tag), cls ? {className: cls} : {}, html != null ? {innerHTML: html} : {});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ls = {get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }};
const toID = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// ---------- ambientación de cada rival ----------
// era: carpeta de sprites de Showdown. Desde el 29-11-2026 todos animados: los de píxel de Blanco y Negro (gen5ani; los
// pocos Pokémon de Gen 9 sin animación salen quietos) y los 3D (ani) para Leon, la Liga y los dobles. colors: cabecera, cabecera oscura, y degradado/borde de las fichas de su equipo.
const SD = 'https://play.pokemonshowdown.com/', G6 = SD + 'sprites/gen6bgs/';
// Los dobles toman el escenario del primer entrenador y la música de los dos, con el color del evento.
const duoStage = ({trainers: [a, b]}) => ({...STAGES[a], era: 'ani', emoji: STAGES[a].emoji + STAGES[b].emoji,
  music: [...new Set([...STAGES[a].music, ...STAGES[b].music])], colors: ['#6b3fc4', '#2a1763', '#d9c2fb', '#5c36a8', '#241353']});
const STAGES = {
  blue: {era: 'gen5ani', sprite: 'blue', emoji: '🌿', bg: G6 + 'bg-city.jpg', music: ['bw2-kanto-gym-leader', 'hgss-kanto-trainer', 'xy-rival'], colors: ['#2f7de1', '#163f80', '#7fb4f0', '#2a64b8', '#123a73']},
  red: {era: 'gen5ani', sprite: 'red', emoji: '⛰️', bg: SD + 'fx/bg-icecave.png', music: ['hgss-kanto-trainer', 'bw2-kanto-gym-leader', 'hgss-johto-trainer']},
  lance: {era: 'gen5ani', sprite: 'lance', emoji: '🐉', bg: G6 + 'bg-skypillar.jpg', music: ['hgss-johto-trainer', 'spl-elite4', 'hgss-kanto-trainer'], colors: ['#c43a22', '#6e1a0e', '#f09a7f', '#b23a24', '#5e140c']},
  steven: {era: 'gen5ani', sprite: 'steven', emoji: '💎', bg: G6 + 'bg-earthycave.jpg', music: ['oras-rival', 'spl-elite4', 'oras-trainer'], colors: ['#5d6f8f', '#2b3550', '#a9b8d4', '#56688c', '#27324a']},
  wallace: {era: 'gen5ani', sprite: 'wallace', emoji: '🌊', bg: G6 + 'bg-leaderwallace.jpg', music: ['oras-trainer', 'oras-rival', 'spl-elite4'], colors: ['#1d9fcb', '#0b5a78', '#86dcf2', '#1c88b2', '#0a4a63']},
  cynthia: {era: 'gen5ani', sprite: 'cynthia', emoji: '👑', bg: G6 + 'bg-elite4drake.jpg', music: ['dpp-rival', 'spl-elite4', 'dpp-trainer']},
  iris: {era: 'gen5ani', sprite: 'iris', emoji: '🐲', bg: G6 + 'bg-forest.jpg', music: ['bw2-rival', 'bw-rival', 'bw2-homika-dogars', 'bw-subway-trainer'], colors: ['#9046cf', '#4d1d7c', '#d4a8f3', '#8140b6', '#43186b']},
  // Ghetsis: el Castillo de N (la biblioteca de Showdown es lo más parecido a sus salas), con los colores del Equipo Plasma.
  ghetsis: {era: 'gen5ani', sprite: 'ghetsis', emoji: '🛡️', bg: G6 + 'bg-library.jpg', music: ['bw-trainer', 'bw-subway-trainer', 'bw2-homika-dogars'], colors: ['#3b4d8c', '#19224f', '#a7b4ec', '#34468a', '#151c45']},
  leon: {era: 'ani', sprite: 'leon', emoji: '🔥', bg: G6 + 'bg-darkcity.jpg', music: ['sm-rival', 'xy-rival', 'sm-trainer', 'xy-trainer'], colors: ['#b5142f', '#560715', '#f2c54a', '#a8122b', '#4a0612']},
  // Desde el 7-12-2026. Cada uno en lo más parecido a su sitio que tiene Showdown, con su música y sus colores.
  alder: {era: 'gen5ani', sprite: 'alder', emoji: '🦋', bg: G6 + 'bg-darkmeadow.jpg', music: ['bw-rival', 'bw-trainer', 'bw2-rival'], colors: ['#c8641e', '#6b3410', '#f2b27a', '#b45a1c', '#5c2c0d']},
  diantha: {era: 'ani', sprite: 'diantha', emoji: '🎬', bg: G6 + 'bg-aquacordetown.jpg', music: ['xy-rival', 'xy-trainer', 'spl-elite4'], colors: ['#d14f8c', '#6e2349', '#f5b3d2', '#bb4880', '#5c1d3d']},
  kukui: {era: 'ani', sprite: 'kukui', emoji: '🌺', bg: G6 + 'bg-beach.jpg', music: ['sm-rival', 'sm-trainer', 'spl-elite4'], colors: ['#1f9e8a', '#0d5248', '#8fe0d2', '#1b8c7a', '#0b443c']},
  silver: {era: 'gen5ani', sprite: 'silver', emoji: '⚔️', bg: G6 + 'bg-dampcave.jpg', music: ['hgss-johto-trainer', 'spl-elite4', 'hgss-kanto-trainer'], colors: ['#7d8796', '#3a414c', '#c9d1dc', '#6f7987', '#2f353f']},
  geeta: {era: 'ani', sprite: 'geeta', emoji: '☀️', bg: G6 + 'bg-desert.jpg', music: ['spl-elite4', 'sm-trainer', 'xy-trainer'], colors: ['#b8901c', '#5c4609', '#f0d27a', '#a5801a', '#4d3a07']},
  nemona: {era: 'ani', sprite: 'nemona-v', emoji: '⚡', bg: G6 + 'bg-meadow.jpg', music: ['sm-rival', 'xy-rival', 'bw2-rival'], colors: ['#e0782a', '#783a0c', '#f8bf8a', '#c96a24', '#64300a']},
  giovanni: {era: 'gen5ani', sprite: 'giovanni', emoji: '🚀', bg: G6 + 'bg-orasdesert.jpg', music: ['bw2-kanto-gym-leader', 'hgss-kanto-trainer', 'spl-elite4'], colors: ['#a3192a', '#3b070d', '#e8939c', '#8f1624', '#320509']},
};
const SHE = new Set(['cynthia', 'iris', 'diantha', 'geeta', 'nemona']); // campeonas: "her" en inglés
const keyOf = mode => `redle:v11:${mode}`;
const TODAY = today();
const DAY = dayNumber(TODAY);
const YESTERDAY = new Date(Date.parse(TODAY + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
const params = new URLSearchParams(location.search);

// ---------- repeticiones compartibles ----------
// El combate es determinista: basta con el modo, la fecha, la ronda, el orden del equipo y las elecciones.
// Se codifican en el #hash del enlace. Todo lo que llega por el enlace se valida antes de usarlo.
const GIMMICK_TOKEN = {terastallize: 't', mega: 'm', dynamax: 'x', zmove: 'z'};
// Una elección por Pokémon en el campo (en dobles van dos, separadas por "+"): m1, m1t, m12, m1-2 (ataque a un objetivo), s3, p.
const packOne = c => c === 'default' ? 'd' : c === 'forfeit' ? 'f' : c === 'pass' ? 'p' : c[0] + c.split(' ')[1] + (GIMMICK_TOKEN[c.split(' ')[2]] || c.split(' ')[2] || '');
const packChoices = cs => cs.map(c => c.split(', ').map(packOne).join('+')).join('.');
function encodeReplay(data) {
  const json = JSON.stringify({...data, c: packChoices(data.c)});
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function parseReplay(hash) {
  const m = hash.match(/^#r=([\w-]{1,20000})$/);
  if (!m) return null;
  try {
    const raw = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
    const mode = String(raw.m), date = String(raw.d), round = raw.r | 0, picks = raw.p, tokens = String(raw.c).split('.');
    if (mode !== 'liga' && mode !== DOUBLES.id && !isReto(mode) && !bossActive(champOf(mode), String(raw.d))) return null;
    if (isReto(mode) && !retoOpen(date)) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > TODAY) return null; // nunca combates de días futuros
    if (round < 0 || round >= LEAGUE.rounds || (mode !== 'liga' && round)) return null;
    if (!Array.isArray(picks)) return null;
    // Si ese día tocaban 8 para elegir: 6 de ellos, sin repetir; si no, el orden de los 6.
    const size = poolOf(mode, date).length;
    const okPicks = size > PICK.pick ? picks.length === PICK.pick && new Set(picks).size === PICK.pick && picks.every(p => Number.isInteger(p) && p >= 0 && p < size)
      : [...picks].sort().join() === '0,1,2,3,4,5';
    if (!okPicks) return null;
    if (tokens.length > 1000 || !tokens.every(t => /^(m[1-4][tmxz]?|m[1-4]-?[12]|s[1-6]|p|d|f)(\+(m[1-4]-?[12]?|s[1-6]|p))?$/.test(t))) return null;
    const fromToken = Object.fromEntries(Object.entries(GIMMICK_TOKEN).map(([k, v]) => [v, ' ' + k]));
    const unpack = t => t === 'd' ? 'default' : t === 'f' ? 'forfeit' : t === 'p' ? 'pass' : (t[0] === 'm' ? 'move ' : 'switch ') + t[1] + (fromToken[t[2]] || (t.length > 2 ? ' ' + t.slice(2) : ''));
    const choices = tokens.map(t => t.split('+').map(unpack).join(', '));
    const attempt = raw.a | 0 || 1;
    if (attempt < 1 || attempt > 3 || mode === 'liga' && attempt > 1) return null;
    const luck = raw.l === undefined ? undefined : /^[a-z0-9]{1,16}$/.test(raw.l) ? raw.l : null;
    if (luck === null) return null;
    return {mode, date, round, attempt, picks: picks.map(Number), choices, luck};
  } catch { return null; }
}
const REPLAY = parseReplay(location.hash);

// ---------- modo, almacenamiento y práctica ----------
// Datos guardados dañados no deben dejar la página en blanco: se ignoran.
const readJSON = k => { try { return JSON.parse(ls.get(k) || '{}') || {}; } catch { return {}; } };
// Reto del día (desde el 5-11-2026): sin modo en el enlace se juega el reto, y hasta terminarlo (ganar o gastar los
// intentos) los demás rivales esperan. Su rival protagonista no tiene pestaña propia ese día: es el reto.
const RETO_ON = retoOpen(TODAY), RETO_BOSS = RETO_ON ? retoBoss(TODAY) : null;
// Basta con haber terminado un intento (ganado o perdido) en cualquiera de sus dos modos: obligar a gastar los 3 con un
// equipo difícil echaba a la gente.
const retoDone = () => [RETO.id, NORMAL.id].some(m => { const d = readJSON(keyOf(m)).days?.[TODAY]; return !!(d?.closed || d?.result || (d?.attempt || 1) > 1); });
// Con qué modo se abre el reto: el último que elegiste. Si nunca has elegido, Difícil si ya jugabas (es el de siempre)
// y Normal si eres nuevo. En los enlaces, ?vs=reto es Difícil y ?vs=normal, Normal; sin ?vs=, el tuyo.
const retoPref = () => { const m = ls.get('redle:retomodo'); return isReto(m) ? m : Object.keys(readJSON(keyOf(RETO.id)).days || {}).length ? RETO.id : NORMAL.id; };
const vs = params.get('vs');
const asked = REPLAY ? REPLAY.mode : vs === 'liga' || vs === DOUBLES.id || bossActive(champOf(vs), TODAY) || isReto(vs) && RETO_ON ? vs : RETO_ON ? retoPref() : 'red';
const GATED = RETO_ON && !REPLAY && !isReto(asked) && (champOf(asked) === RETO_BOSS || !retoDone() && !params.has('practica'));
const MODE = GATED ? retoPref() : asked;
if (GATED && vs) history.replaceState(null, '', `${location.pathname}?vs=${MODE}`);
const LIGA = MODE === 'liga', DOUBLE = MODE === DOUBLES.id, IS_RETO = isReto(MODE);
if (IS_RETO && !REPLAY) ls.set('redle:retomodo', MODE);
// Contra el resto de campeones, también Normal o Difícil (desde el 8-12-2026): CHAMP es el campeón del modo.
const CHAMP = champOf(MODE), CHAMP_NORMAL = isChampNormal(MODE);
// El modo que se abre en las pestañas: el último que elegiste contra un campeón; si no, el mismo que en el reto.
const champPref = () => { const m = ls.get('redle:campeonmodo'); return m ? m === 'normal' : retoPref() === NORMAL.id; };
const champLink = id => (champPref() ? champNormal(id) : id);
if (CHAMP && !REPLAY && !params.has('practica')) ls.set('redle:campeonmodo', CHAMP_NORMAL ? 'normal' : 'dificil');
// Un campeón que esta temporada descansa (rotación de campeones): se cuenta cuándo vuelve.
const RESTING = !REPLAY && champOf(vs) && bossOpen(champOf(vs), TODAY) && !bossActive(champOf(vs), TODAY) ? champOf(vs) : null;
// Los dobles solo se juegan los domingos: el resto de la semana su pestaña enseña quién viene y ofrece la revancha
// del domingo pasado (?vs=dobles&revancha=semilla): su dupla, su equipo y su regla, como práctica que no cuenta.
const LAST_SUNDAY = new Date(Date.parse(nextSunday(TODAY) + 'T12:00:00Z') - 7 * 864e5).toISOString().slice(0, 10);
const REMATCH = DOUBLE && !REPLAY && !doublesOpen(TODAY) && doublesOpen(LAST_SUNDAY) && /^[a-z0-9]{1,12}$/.test(params.get('revancha') || '') ? params.get('revancha') : null;
const LOCKED = DOUBLE && !REPLAY && !REMATCH && !doublesOpen(TODAY);
// Retos anteriores (?vs=reto&archivo=AAAA-MM-DD): un reto pasado, como práctica que no cuenta (tras jugar el de hoy).
// Duelo (&duelo=suerte-intento-ganó-turnos-ko): el mismo combate que jugó un amigo, con su equipo y sus dados.
const ARCH_RAW = params.get('archivo'), DUEL_RAW = params.get('duelo');
const ARCHIVE = IS_RETO && !REPLAY && /^\d{4}-\d\d-\d\d$/.test(ARCH_RAW || '') && retoOpen(ARCH_RAW) && ARCH_RAW <= TODAY && retoDone() ? ARCH_RAW : null;
const DUEL_M = ARCHIVE && /^([a-z0-9]{10})-([1-3])-([01])-(\d{1,3})-([0-6])$/.exec(DUEL_RAW || '');
const DUEL = DUEL_M ? {luck: DUEL_M[1], attempt: +DUEL_M[2], won: DUEL_M[3] === '1', turns: +DUEL_M[4], kos: +DUEL_M[5],
  key: `${MODE}-${ARCHIVE}${+DUEL_M[2] > 1 ? '~' + DUEL_M[2] : ''}`} : null;
// Un duelo antes de jugar el reto de hoy: se guarda para aceptarlo al terminar el primer intento.
if (DUEL_RAW && IS_RETO && !REPLAY && !retoDone()) ls.set('redle:duelo', location.search);
const KEY = keyOf(MODE);
const store = Object.assign({stats: {played: 0, wins: 0, streak: 0, best: 0, bestRound: 0, last: null}, days: {}}, readJSON(KEY));

// Modo práctica (?practica=semilla&equipo=hoy|semilla): no se guarda ni cuenta para las estadísticas.
// Solo tras jugar el reto: si perdiste, con el mismo equipo del día; si ganaste, también con equipos aleatorios.
const dailyResult = store.days[TODAY]?.closed ? store.days[TODAY].result : null; // hecho = ganado o sin intentos
const PRACTICE = REMATCH || (ARCHIVE ? 'archivo' + Math.random().toString(36).slice(2, 8) : null) || (!REPLAY && dailyResult ? params.get('practica') : null);
const TEAM = PRACTICE && dailyResult === 'win' ? params.get('equipo') || 'hoy' : 'hoy';
const POOL_DATE = REPLAY ? REPLAY.date : REMATCH ? LAST_SUNDAY : ARCHIVE || (TEAM === 'hoy' ? TODAY : 'equipo-' + TEAM);
const RULE_DATE = REPLAY ? REPLAY.date : REMATCH ? LAST_SUNDAY : ARCHIVE || TODAY; // la práctica conserva la regla del día
// La clave de práctica lleva la fecha: de ella salen la dupla del domingo y el equipo del rival (el de revancha, si
// esa temporada viene con él). Antes del 2-12-2026 solo la llevaban los dobles.
const DATE = REPLAY ? REPLAY.date : PRACTICE ? `practica-${PRACTICE}-${RULE_DATE}` : TODAY;
// Práctica de la Liga desde una ronda (?ronda=N): para reintentar solo el combate en el que caíste.
const START_ROUND = LIGA && PRACTICE ? Math.min(Math.max(parseInt(params.get('ronda'), 10) || 0, 0), LEAGUE.rounds - 1) : 0;
// En el reto, el rival sale de la fecha del reto (no de la clave de práctica) y el equipo son 8 para elegir 6.
const LINEUP = LIGA ? leagueLineup(REPLAY ? REPLAY.date : TODAY) : IS_RETO ? [retoBoss(RULE_DATE)] : [CHAMP || MODE];
const POOL = LIGA ? leaguePool(POOL_DATE) : IS_RETO ? retoPool(POOL_DATE, LINEUP[0], MODE) : DOUBLE ? dailyPool(POOL_DATE, MODE) : bossPool(POOL_DATE, CHAMP, CHAMP_NORMAL);
// Te tocan 8 y eliges 6 (contra cada campeón desde el 6-11; el reto, solo el día del estreno): se eligen a mano y en orden.
const PICKING = POOL.length > PICK.pick;
const rand = () => Math.random().toString(36).slice(2, 8);
// Los dados de un combate: al azar, nuevos cada vez que empieza uno (desde el 28-11-2026). Se guardan con la partida y
// van en las repeticiones, así que todo se sigue reproduciendo igual. Sin ellos (partidas de antes), la semilla del día.
const newLuck = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), n => (n % 36).toString(36)).join('');
const goPractice = (team, ronda) => { location.search = `?vs=${MODE}&practica=${rand()}&equipo=${team}${ronda ? `&ronda=${ronda}` : ''}`; };
const goRematch = () => { location.search = `?vs=${DOUBLES.id}&revancha=${rand()}`; };
const goArchive = (d, duel) => { location.search = `?vs=${MODE}&archivo=${d}${duel ? `&duelo=${duel}` : ''}`; };
const goToday = () => { location.href = `${location.pathname}?vs=${MODE}`; };
if ((params.has('practica') || params.has('revancha') || params.has('archivo')) && !PRACTICE && !REPLAY) history.replaceState(null, '', `${location.pathname}?vs=${MODE}`);
let speed = +(ls.get('redle:speed') || 2); // rápido por defecto: quien repite quiere ir al grano
setSpeed(speed);

if (PRACTICE || REPLAY) delete store.days[DATE];
const save = () => { if (!PRACTICE && !REPLAY) ls.set(KEY, JSON.stringify(store)); };
const defaultPicks = () => (PICKING ? [] : POOL.map((_, i) => i));
// El día guarda una partida (rival) o varias rondas (Liga); `rec()` es siempre el combate en curso.
const day = () => store.days[DATE] ||= LIGA ? {round: START_ROUND, rounds: []} : {picks: defaultPicks(), choices: []};
const round = () => LIGA ? day().round : 0;
const rec = () => LIGA ? (day().rounds[day().round] ||= {picks: defaultPicks(), choices: []}) : day();
if (REPLAY) Object.assign(LIGA ? (day().round = REPLAY.round, rec()) : day(), {picks: REPLAY.picks, choices: [], started: true, luck: REPLAY.luck});
if (DUEL) rec().luck = DUEL.luck; // el duelo se juega con los dados de tu amigo
// Intentos por día contra un rival (desde el 24-10-2026): 3, como en Wordle; gana el intento en que ganes. La Liga,
// uno (ya son 5 combates seguidos). Cada intento tiene su propia semilla, para que no se repita todo igual.
const TRIES_FROM = '2026-10-24';
const maxTries = () => REPLAY || PRACTICE || LIGA || DATE < TRIES_FROM ? 1 : 3;
const attempt = () => REPLAY ? REPLAY.attempt : LIGA ? 1 : day().attempt || 1;
const battleKey = () => DUEL ? DUEL.key : LIGA ? `liga${round()}:${DATE}` : (IS_RETO ? MODE + '-' : CHAMP_NORMAL ? 'normal-' : '') + (attempt() > 1 ? `${DATE}~${attempt()}` : DATE);

// ---------- rival actual ----------
let OPP, B, STAGE, RULE, GIMMICKS = [];
// Fondo del combate: esqueleto mientras carga, la imagen al llegar y un escenario dibujado si falla.
// El mismo escenario, desenfocado, es el fondo de toda la página (el "mundo" del rival); si falla, Pokéballs.
function loadArenaBg(url) {
  const bg = $('.arena-bg'), world = $('#world');
  world.classList.remove('ready');
  world.style.setProperty('--world', `url("${url}")`);
  bg.className = 'arena-bg';
  bg.dataset.src = url;
  bg.style.setProperty('--arena-bg', `url("${url}")`);
  const im = new Image(), mine = () => bg.dataset.src === url; // que una carga vieja no pise a la nueva
  im.onload = () => mine() && (bg.classList.add('ready'), world.classList.add('ready'));
  im.onerror = () => mine() && bg.classList.add('fail');
  im.src = url;
}
// Las imágenes con esqueleto de carga lo pierden al llegar (o al fallar, para no brillar para siempre).
for (const ev of ['load', 'error']) document.addEventListener(ev, e => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);
function setOpponent(id) {
  // B.team: el equipo que tenía el rival ese día (Lance cambió de equipo el 15-10-2026).
  const day = PRACTICE ? DATE : RULE_DATE, duo = id === DOUBLES.id ? duoOf(day) : null;
  OPP = id; B = {...(duo ? {...DOUBLES, ...duo, duo: duo.id} : BOSSES[id]), team: teamOf(id, day)};
  STAGE = duo ? duoStage(duo) : STAGES[id]; RULE = ruleFor(RULE_DATE, id); GIMMICKS = battleGimmicks(LIGA ? 'liga' : '', id);
  setBoss(id, B.name, B.team.map(s => s.species).join(', '), LIGA ? LEAGUE.gens : B.gens, maxTries(), B.duo, B.team.filter(s => !s.item).map(s => s.species));
  const body = document.body;
  body.className = body.className.replace(/\bboss-\w+/g, '').trim();
  body.classList.add('boss-' + id);
  body.classList.toggle('stage-g6', STAGE.bg.includes('gen6bgs'));
  for (const [i, v] of ['--dex', '--dex-dark', '--slot-a', '--slot-b', '--slot-edge'].entries()) {
    if (STAGE.colors) body.style.setProperty(v, STAGE.colors[i]); else body.style.removeProperty(v);
  }
  // En dobles salen los dos entrenadores; en el resto, el segundo sprite se queda oculto.
  const faces = (B.trainers || [id]).map(t => (STAGES[t] || STAGE).sprite);
  document.querySelectorAll('.boss-sprite').forEach(im => {
    const face = faces[im.classList.contains('second') ? 1 : 0];
    im.hidden = !face;
    if (face) { im.src = `${SD}sprites/trainers/${face}.png`; im.alt = B.name; }
  });
  // Con su equipo de revancha (rotación de campeones), se ve ya en la pantalla de equipo.
  const rematch = !duo && rematchOn(id, day);
  document.querySelectorAll('.boss-name').forEach(e => (e.innerHTML = B.name + (rematch ? ` <small class="rm-tag">${T.rematchBadge}</small>` : '')));
  loadArenaBg(STAGE.bg);
  document.querySelectorAll('[data-i18n]').forEach(e => (e.innerHTML = T[e.dataset.i18n]));
  // Con el reto del día, su explicación ya cuenta lo del equipo diario: fuera la primera línea, que repetía lo mismo.
  $('#how').innerHTML = [RETO_ON && T.retoHow, ...(RETO_ON && !B.duo ? T.how.slice(1) : T.how)].filter(Boolean).map(h => `<li>${h}</li>`).join('');
}
setOpponent(LINEUP[round()]);
document.documentElement.lang = LANG;
if (LIGA) document.body.classList.add('mode-liga');
if (DOUBLE) $('.arena').classList.add('doubles');

const SEASON = seasonOf(TODAY);

// Selector de modo: los 8 rivales y la Liga, con el estado del reto de hoy de cada uno.
const markOf = id => {
  const d = readJSON(keyOf(id)).days?.[TODAY];
  return id === 'liga' && d?.result ? (d.result === 'win' ? itemIcon('Poke Ball') : `${d.reached}/5`) : d?.result === 'win' ? itemIcon('Poke Ball') : d?.result === 'loss' ? (d.closed ? '✗' : `${d.attempt || 1}/3`) : '';
};
const SUNDAY = doublesOpen(TODAY), NEXT_DUO = duoOf(TODAY);
const duoTab = {id: DOUBLES.id, name: T.doublesTab, sprites: NEXT_DUO.trainers.map(t => `${SD}sprites/trainers/${STAGES[t].sprite}.png`)};
// Solo los campeones en activo (rotación de campeones); los que vienen con su equipo de revancha lo dicen debajo.
const tabs = [...Object.values(BOSSES).filter(b => b.id !== RETO_BOSS && bossActive(b.id, TODAY)).map(b => ({id: b.id === CHAMP ? MODE : champLink(b.id), cls: b.id, name: b.name, img: `${SD}sprites/trainers/${STAGES[b.id].sprite}.png`, sub: rematchOn(b.id, TODAY) ? T.rematchBadge : ''})), {id: 'liga', name: T.league, img: ''}];
tabs.splice(SUNDAY ? 0 : tabs.length, 0, duoTab); // el domingo, la primera
// El reto del día va el primero, con su rival; hasta terminarlo, el resto tiene candado (y un toque explica por qué).
if (RETO_ON) tabs.unshift({id: IS_RETO ? MODE : retoPref(), name: T.retoTab, img: `${SD}sprites/trainers/${STAGES[RETO_BOSS].sprite}.png`, sub: BOSSES[RETO_BOSS].name});
const TABS_LOCKED = RETO_ON && !REPLAY && !retoDone();
const lockedTab = id => TABS_LOCKED && !isReto(id);
$('#bosses').innerHTML = tabs.map(b =>
  `<a href="?vs=${b.id}" class="boss-tab ${b.cls || b.id}${b.id === MODE ? ' on' : ''}${b.sprites && SUNDAY ? ' live' : ''}${lockedTab(b.id) ? ' locked' : ''}">${b.sprites ? `<span class="duo-faces">${b.sprites.map(u => `<img src="${u}" alt="" width="40" height="40">`).join('')}</span>` : b.img ? `<img src="${b.img}" alt="" width="40" height="40">` : `<span class="liga-icon">${itemIcon('Master Ball')}</span>`}
    <span><b>${b.name}</b><small>${b.sub || (b.sprites ? (SUNDAY ? T.doublesToday : T.doublesSoon) : b.id === MODE ? (LIGA ? T.leagueWhere : T.where) : '')}</small></span><i>${lockedTab(b.id) ? '🔒' : markOf(b.id)}</i></a>`).join('')
  // Al final, la lista de todos los campeones: quién está, quién descansa y cuándo vuelve.
  + `<button type="button" class="boss-tab champs-tab" id="btn-champs-tab"><span class="liga-icon">${itemIcon('Premier Ball')}</span><span><b>${T.champsTab}</b><small></small></span><i></i></button>`;
// Con candado no se va a ningún sitio: se recuerda que primero va el reto del día (también en el aviso del domingo).
document.addEventListener('click', e => { if (e.target.closest('.boss-tab.locked, #sunday-banner.locked, .champ.locked')) { e.preventDefault(); sfx('click'); toast(T.retoFirst); } });
// Aviso del domingo en las demás pestañas (solo en la pantalla de equipo, no a mitad de combate).
function showBanner() { return !DOUBLE && !REPLAY && !PRACTICE; }
{
  const banner = $('#sunday-banner'), name = NEXT_DUO.name;
  banner.hidden = !showBanner();
  banner.href = `?vs=${DOUBLES.id}`;
  banner.innerHTML = `<span class="duo-faces">${duoTab.sprites.map(u => `<img src="${u}" alt="" width="40" height="40">`).join('')}</span><span>${SUNDAY ? T.sundayToday(name) : T.sundayNext(name)}</span>`;
  banner.classList.toggle('live', SUNDAY);
  banner.classList.toggle('locked', TABS_LOCKED);
}
{ // centrar la pestaña activa sin mover la página
  const nav = $('#bosses'), on = $('.boss-tab.on');
  if (on) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.clientWidth) / 2;
}

// ---------- utilidades visuales ----------
const typeBadge = t => `<span class="type t-${t.toLowerCase()}">${typeName(t)}</span>`;
// Sprites del juego de cada rival (HGSS, RSE, Platino, NB2…); la Liga mezcla generaciones y usa los animados.
// Los Pokémon posteriores a esa generación salen con el sprite más antiguo que exista.
const spriteOf = (species, back) => Sprites.getPokemon(species, {gen: LIGA ? 'ani' : STAGE.era, side: back ? 'p1' : 'p2'});
const icon = (species, extra = '') => `<span class="icon-mon ${extra}" style="${Icons.getPokemon(species).style}" title="${species}"></span>`;

// Habilidades y objetos con su descripción de los juegos: al tocarlos (o pasar el ratón) sale un bocadillo.
// Es un popover para que se vea también encima de los diálogos abiertos.
const abilityTip = ab => `<span class="tip" tabindex="0" data-tip="a:${toID(ab)}">${abilityName(ab)}</span>`;
const itemTip = it => `<span class="tip" tabindex="0" data-tip="i:${toID(it)}">${itemIcon(it)}${itemName(it)}</span>`;
const tipBox = el('div', 'tip-box');
tipBox.setAttribute('popover', 'manual');
tipBox.setAttribute('role', 'tooltip');
tipBox.hidden = true;
document.body.append(tipBox);
let tipFor = null, tipPinned = false;
function showTip(t, pinned) {
  const [kind, id] = t.dataset.tip.split(':'), desc = kind === 'a' ? abilityDesc(id) : itemDesc(id);
  tipBox.innerHTML = `<div class="tip-head">${kind === 'i' ? itemIcon(id) : ''}<b>${kind === 'a' ? abilityName(id) : itemName(id)}</b><small>${kind === 'a' ? T.tipAbility : T.tipItem}</small></div>${desc ? `<p>${desc}</p>` : ''}`;
  tipBox.hidden = false;
  if (!tipBox.matches(':popover-open')) tipBox.showPopover?.();
  tipFor = t; tipPinned = pinned;
  placeTip();
}
// Encima del nombre (o debajo si no cabe), sin salirse de la pantalla; la flecha apunta al nombre. Al hacer scroll
// lo acompaña, y si el nombre sale de la pantalla, se quita.
function placeTip() {
  if (!tipFor) return;
  const r = tipFor.getBoundingClientRect(), w = tipBox.offsetWidth, h = tipBox.offsetHeight, below = r.top < h + 16;
  if (r.bottom < 0 || r.top > innerHeight || !r.width) return hideTip();
  const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  Object.assign(tipBox.style, {left: `${left}px`, top: `${below ? r.bottom + 10 : r.top - h - 10}px`});
  tipBox.style.setProperty('--x', `${r.left + r.width / 2 - left}px`);
  tipBox.classList.toggle('below', below);
}
function hideTip() {
  if (!tipFor) return;
  tipBox.hidePopover?.();
  tipBox.hidden = true;
  tipFor = null; tipPinned = false;
}
document.addEventListener('pointerover', e => { const t = e.target.closest?.('.tip'); if (t && e.pointerType === 'mouse' && !tipPinned) showTip(t, false); });
document.addEventListener('pointerout', e => { if (tipFor && !tipPinned && e.target.closest?.('.tip') === tipFor && !tipFor.contains(e.relatedTarget)) hideTip(); });
// Tocar: fija el bocadillo (y no elige al Pokémon de debajo); tocar otra vez o fuera, lo quita.
document.addEventListener('click', e => {
  const t = e.target.closest?.('.tip');
  if (!t) return hideTip();
  e.stopPropagation();
  e.preventDefault();
  if (tipFor === t && tipPinned) return hideTip();
  sfx('click');
  showTip(t, true);
}, true);
document.addEventListener('focusin', e => { if (e.target.classList?.contains('tip') && !tipPinned) showTip(e.target, false); });
document.addEventListener('focusout', e => { if (e.target === tipFor && !tipPinned) hideTip(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') hideTip();
  else if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('tip')) { e.preventDefault(); showTip(e.target, true); }
});
addEventListener('scroll', placeTip, true);
addEventListener('resize', hideTip);

// Aviso corto abajo, con la caja de texto de los juegos (p. ej., "primero, el reto del día").
let toastTimer;
function toast(html) {
  let t = $('#toast');
  if (!t) { t = document.body.appendChild(el('div', 'toast')); t.id = 'toast'; t.setAttribute('role', 'status'); }
  t.innerHTML = html;
  t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
}

const cryId = species => toID(dex.species.get(species).baseSpecies);
const trainerImg = id => `${SD}sprites/trainers/${(STAGES[id] || STAGES[B.trainers[0]]).sprite}.png`;

// ---------- fondo con Pokémon ----------
function backgroundMons() {
  const box = $('#bg-mons');
  const pick = SEASON ? SEASON.mons : [...POOL.map(s => s.species), ...B.team.map(s => s.species)];
  const cols = innerWidth < 600 ? 3 : 5, rows = 4;
  for (let i = 0; i < cols * rows; i++) {
    const im = el('img');
    im.src = Sprites.getPokemon(pick[i % pick.length], {gen: 'gen5'}).url;
    im.alt = '';
    const x = (i % cols + 0.15 + Math.random() * 0.7) / cols * 100, y = (Math.floor(i / cols) + 0.1 + Math.random() * 0.8) / rows * 100;
    im.style.cssText = `left:${x}%;top:${y}%;--d:${(Math.random() * -8).toFixed(1)}s;--s:${(0.9 + Math.random() * 0.9).toFixed(2)};--f:${Math.random() < 0.5 ? -1 : 1}`;
    box.append(im);
  }
}

// ---------- vista previa de equipos (pantalla de equipo estilo juego) ----------
// Estadísticas finales (nivel, IVs, EVs y naturaleza ya aplicados), sin enseñar IVs ni EVs.
const STAT_IDS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
function finalStats(set) {
  const base = dex.species.get(set.species).baseStats, nat = dex.natures.get(set.nature || 'Serious'), L = set.level || 100;
  return Object.fromEntries(STAT_IDS.map(s => {
    const raw = Math.floor((2 * base[s] + (set.ivs?.[s] ?? 31) + Math.floor((set.evs?.[s] ?? 0) / 4)) * L / 100);
    if (s === 'hp') return [s, set.species === 'Shedinja' ? 1 : raw + L + 10];
    return [s, Math.floor((raw + 5) * (nat.plus === s ? 1.1 : nat.minus === s ? 0.9 : 1))];
  }));
}
// Como en la pantalla de datos de los juegos: la estadística que la naturaleza sube va en rojo (▲)
// y la que baja en azul (▼). No se muestra el nombre de la naturaleza ni IVs/EVs.
// En combate, el Pokémon activo muestra la estadística ya multiplicada por sus cambios (Danza Espada +2: Ataque ×2),
// con el valor base tachado al lado y el +2 / −1.
const boostMult = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
const statsRow = (stats, nature, boosts = {}) => {
  const n = dex.natures.get(nature || 'Serious');
  return `<div class="stats6">${STAT_IDS.map(s => {
    const mod = n.plus === s && n.minus !== s ? 'up' : n.minus === s && n.plus !== s ? 'down' : '';
    const k = boosts[s] || 0;
    const value = k ? `<b class="${k > 0 ? 'bup' : 'bdown'}">${Math.floor(stats[s] * boostMult(k))}</b><s>${stats[s]}</s><em class="${k > 0 ? 'bup' : 'bdown'}">${k > 0 ? '+' : '−'}${Math.abs(k)}</em>` : stats[s];
    return `<span class="${mod}"><small>${s === 'hp' ? T.hpShort : T.statShort[s]}${mod === 'up' ? '▲' : mod === 'down' ? '▼' : ''}</small>${value}</span>`;
  }).join('')}</div>`;
};

function slot(set, tag) {
  const sp = dex.species.get(set.species);
  const s = el(tag, 'slot');
  s.innerHTML = `
    <img class="sp" src="${spriteOf(set.species).url}" alt="">
    ${set.trainer ? `<img class="set-trainer" src="${trainerImg(set.trainer)}" alt="${BOSSES[set.trainer].name}" title="${BOSSES[set.trainer].name}">` : ''}
    <div class="top">${sp.name}<small>${T.level}${set.level}</small></div>
    <div class="types">${sp.types.map(typeBadge).join('')}</div>
    <div class="mini-hp"><i></i></div>
    <div class="sub">${set.item ? itemTip(set.item) : ''}<span class="ab">${set.item ? ' · ' : ''}${abilityTip(set.ability)}</span>${set.teraType && GIMMICKS.includes('tera') ? ` · ${T.teraLabel} ${typeBadge(set.teraType)}` : ''}${set.gigantamax ? ` <span class="gmax-tag">${T.gmaxTag}</span>` : ''}</div>
    ${statsRow(finalStats(set), set.nature)}
    <div class="moves4">${set.moves.map(m => `<span class="t-${dex.moves.get(m).type.toLowerCase()}">${moveName(m)}</span>`).join('')}</div>`;
  return s;
}

// Fila de los 5 rivales de la Liga: vencidos, el actual y los que faltan.
function drawLineup() {
  const box = $('#lineup');
  box.hidden = !LIGA;
  if (!LIGA) return;
  const d = day();
  box.innerHTML = LINEUP.map((id, i) => {
    const r = d.rounds[i]?.result, cls = r === 'win' || i < START_ROUND ? 'beaten' : r === 'loss' ? 'lost' : i === d.round ? 'current' : '';
    return `<figure class="${cls}"><img src="${trainerImg(id)}" alt="" width="56" height="56"><figcaption><b>${BOSSES[id].name}</b><small>${i === 4 ? T.champion : T.eliteN(i + 1)}</small></figcaption></figure>`;
  }).join('');
}

// Durante el combate de la Liga: el camino a la cima (vencidos, el actual y los que quedan).
function drawLeagueBar() {
  const bar = $('#league-bar');
  bar.hidden = !LIGA;
  if (!LIGA) return;
  const d = day(), n = round();
  // En una repetición solo existe la ronda que se ve: las anteriores se ganaron por fuerza.
  const state = i => d.rounds[i]?.result === 'win' || (REPLAY && i < n) || i < START_ROUND ? 'beaten' : d.rounds[i]?.result === 'loss' ? 'lost' : i === n ? 'current' : '';
  bar.innerHTML = `<div class="steps">${LINEUP.map((id, i) => `<span class="${state(i)}${i === 4 ? ' champ' : ''}"><img src="${trainerImg(id)}" alt="${BOSSES[id].name}" width="36" height="36"></span>`).join('<i></i>')}</div>
    <small>${T.leagueProgress(n + 1, LEAGUE.rounds - 1 - n)}</small>`;
}

// Los días que no son domingo: quién viene y qué se traen entre manos.
function renderTeaser() {
  $('#draft').hidden = true;
  $('#battle').hidden = true;
  const days = Math.round((Date.parse(nextSunday(TODAY)) - Date.parse(TODAY)) / 864e5);
  const box = $('#sunday');
  box.hidden = false;
  box.innerHTML = `<h2>${T.sundayTitle}</h2>
    <div class="duo-vs">${B.trainers.map((t, i) => `<figure style="--i:${i}"><img src="${trainerImg(t)}" alt="" width="128" height="128"><figcaption>${BOSSES[t].name}</figcaption></figure>`).join('<span class="vs">&amp;</span>')}</div>
    <p class="duo-name">${T.duoName[B.duo]}</p><p>${T.duoIdea[B.duo]}</p>
    <p class="duo-when">${T.sundayIn(days)}</p>
    <ul class="duo-rules">${T.sundayRules.map(r => `<li>${r}</li>`).join('')}</ul>
    ${rematchCard()}
    <a class="primary duo-back" href="?vs=red">${T.sundayBack}</a>`;
  $('#btn-rematch')?.addEventListener('click', () => { sfx('click'); goRematch(); });
}
// Mientras llega el domingo: la dupla del domingo pasado, para entrenar dobles (y lo que te pasó aquel día).
function rematchCard() {
  if (!doublesOpen(LAST_SUNDAY)) return '';
  const duo = duoOf(LAST_SUNDAY), then = store.days[LAST_SUNDAY]?.result;
  return `<div class="rematch">
    <h3>${itemIcon('Muscle Band')} ${T.rematchTitle}</h3>
    <div class="rematch-faces">${duo.trainers.map(t => `<img src="${trainerImg(t)}" alt="" width="72" height="72">`).join('')}</div>
    <p>${T.rematchText(duo.name)}${then ? ` <b>${then === 'win' ? T.rematchWon : T.rematchLost}</b>` : ''}</p>
    <button class="ballbtn" id="btn-rematch" type="button"><span class="ball" aria-hidden="true"></span><span class="txt">${T.rematchBtn}</span></button>
  </div>`;
}

// Los dos modos del reto, como las llaves de Modo Fácil y Modo Desafío de Negro 2 y Blanco 2: los mismos 6 Pokémon y
// el mismo rival, entrenados o sin EVs. Cada uno con sus intentos y su marca de hoy. En un duelo no se cambia: es el
// combate que jugó tu amigo.
function drawRetoModes() {
  const box = $('#reto-modes');
  box.hidden = !(IS_RETO || CHAMP) || !!REPLAY || !!DUEL || !IS_RETO && !!PRACTICE;
  if (box.hidden) return;
  // [modo del enlace, normal o difícil]
  const opts = IS_RETO ? [[NORMAL.id, NORMAL.id], [RETO.id, RETO.id]] : [[champNormal(CHAMP), NORMAL.id], [CHAMP, RETO.id]];
  box.innerHTML = opts.map(([m, k]) => `<a class="rm ${k}${m === MODE ? ' on' : ''}" href="?vs=${m}${ARCHIVE ? `&archivo=${ARCHIVE}` : ''}"${m === MODE ? ' aria-current="page"' : ''}>
    ${itemIcon(k === NORMAL.id ? 'Power Weight' : 'Gold Bottle Cap')}<span><b>${T.retoMode[k]}</b><small>${T.retoModeSub[k]}</small></span>${ARCHIVE ? '' : `<i>${markOf(m)}</i>`}</a>`).join('');
}

function renderDraft() {
  const r = rec();
  $('#sunday-banner').hidden = !showBanner();
  $('#season').hidden = !SEASON || !!REPLAY;
  $('#draft').hidden = false;
  $('#battle').hidden = true;
  drawLineup();
  drawRetoModes();
  const archLine = ARCHIVE ? `<span class="arch-line">${DUEL ? T.duelLead(duelText(DUEL.won, DUEL.turns, DUEL.kos)) : T.archiveLead(dayNumber(ARCHIVE), fmtDay(ARCHIVE))}</span>` : '';
  $('.intro-text').innerHTML = archLine + (LIGA ? T.leagueLead(round() + 1, B.name) : IS_RETO ? (PICKING ? T.retoLead8(B.name, SHE.has(OPP)) : T.retoLead(B.name, SHE.has(OPP))) : PICKING ? T.lead8 : T.lead);
  $('.party.mine h3').innerHTML = PICKING ? `${T.yourTeam} <small class="pick-count${r.picks.length === PICK.pick ? ' full' : ''}">${r.picks.length}/${PICK.pick}</small>` : T.yourTeam;
  $('#pool').replaceChildren(...POOL.map((set, i) => {
    const s = slot(set, 'button');
    // 8 para elegir: se eligen 6 en orden, como los de alquiler de la Torre Batalla; el primero empieza.
    if (PICKING) {
      const n = r.picks.indexOf(i);
      if (n >= 0) s.append(el('span', 'pick-num', String(n + 1)));
      s.classList.toggle('picked', n >= 0);
      s.classList.toggle('benched', n < 0 && r.picks.length >= PICK.pick);
      if (n === 0) { s.classList.add('lead'); s.append(el('span', 'ribbon', T.leadTag)); }
      s.onclick = () => {
        if (n < 0 && r.picks.length >= PICK.pick) return toast(T.retoFull);
        sfx('click');
        r.picks = n >= 0 ? r.picks.filter(j => j !== i) : [...r.picks, i];
        save();
        renderDraft();
      };
      return s;
    }
    const leads = r.picks.slice(0, DOUBLE ? 2 : 1);
    if (leads.includes(i)) { s.classList.add('lead'); s.append(el('span', 'ribbon', T.leadTag)); }
    // En dobles salen dos: el nuevo sustituye al que lleva más tiempo elegido.
    s.onclick = () => {
      sfx('click');
      if (leads.includes(i)) return;
      const first = DOUBLE ? [leads[1], i] : [i];
      r.picks = [...first, ...POOL.map((_, j) => j).filter(j => !first.includes(j))];
      renderDraft();
    };
    return s;
  }));
  $('#red-team').replaceChildren(...B.team.map(set => slot(set, 'div')));
  const rematch = !B.duo && rematchOn(OPP, PRACTICE ? DATE : RULE_DATE) && BOSSES[OPP].rematch;
  $('#stage-rules').innerHTML = [rematch && T.rematchRule(B.name, T.gameName[rematch.game]), ruleHtml(RULE), T.stageRules, turnLuck(DATE) && T.turnLuckRule].filter(Boolean).join('<br>');
  $('#rules').hidden = !$('#stage-rules').innerHTML;
  // Aviso de entrenamiento: tu equipo al azar (Brazal Recio) frente al rival entrenado al máximo (Brazal Firme). En la Liga,
  // desde el 6-11, tú también llegas entrenado al máximo.
  const trained = POOL.every(s => Object.values(s.evs).reduce((a, b) => a + b, 0) >= 508);
  const none = POOL_DATE >= '2026-10-30' && POOL.every(s => !Object.values(s.evs).some(Boolean)), comp = MODE === NORMAL.id || CHAMP_NORMAL;
  $('#train-you').innerHTML = `${itemIcon('Power Bracer')}<span><b>${comp ? T.trainYouComp : trained ? T.trainBoss : none ? T.trainYouNone : T.trainYou}</b><small>${comp ? T.trainYouTipComp : trained ? T.trainYouTipMax :none ? T.trainYouTipNone : POOL_DATE >= '2026-10-30' ? T.trainYouTipHalf : POOL_DATE >= '2026-10-24' ? T.trainYouTipFull : POOL_DATE >= '2026-10-18' ? T.trainYouTipIV : T.trainYouTip}</small></span>`;
  $('#train-boss').innerHTML = `${itemIcon('Macho Brace')}<span><b>${T.trainBoss}</b><small>${T.trainBossTip}</small></span>`;
  drawSpeeds(r);
  drawIllusion(r);
  // Fichas desplegadas por defecto (estadísticas, habilidad y ataques): plegadas, mucha gente no veía los ataques hasta
  // perder el primer intento. Quien las pliegue, las sigue viendo compactas (sprite, tipos y objeto).
  const details = ls.get('redle:details') !== '0';
  $('#parties').classList.toggle('compact', !details);
  $('#btn-details').textContent = details ? T.hideDetails : T.showDetails;
  $('#btn-details').onclick = () => { ls.set('redle:details', details ? '0' : '1'); renderDraft(); };
  $('#welcome').hidden = !!ls.get('redle:welcome') || !!PRACTICE;
  $('#btn-welcome').onclick = () => { ls.set('redle:welcome', '1'); $('#welcome').hidden = true; };
  const go = $('#btn-go'), missing = PICKING ? PICK.pick - r.picks.length : 0;
  go.querySelector('.txt').textContent = missing ? T.retoPickMore(missing) : T.go;
  go.disabled = missing > 0;
  go.onclick = () => { if (missing) return; r.started = true; r.luck ||= newLuck(); save(); startBattle(true); };
}

// Orden de velocidad de los 12 (o 14) antes de empezar, como lo calcula cualquier jugador: con el Pañuelo Elegido y las
// habilidades que doblan la Velocidad con el clima del día; con Espacio Raro, de más lento a más rápido.
function drawSpeeds(r) {
  // Habilidades que doblan la Velocidad con un clima, y qué lo trae (ataque o habilidad de alguien del combate).
  const WEATHER_AB = {'Swift Swim': 'rain', Chlorophyll: 'sun', 'Sand Rush': 'sand', 'Slush Rush': 'snow'};
  const BRINGS = {rain: ['raindance', 'drizzle'], sun: ['sunnyday', 'drought'], sand: ['sandstorm', 'sandstream'], snow: ['snowscape', 'hail', 'snowwarning']};
  const all = [...POOL, ...B.team], tr = RULE === 'trickroom';
  const fixed = B.weather === 'hail' ? 'snow' : B.weather || (['sun', 'rain', 'sand', 'snow'].includes(RULE) ? RULE : '');
  // El clima puede darse si es la regla del día (o el granizo de Red) o si alguien del combate lo trae.
  const possible = w => fixed === w || all.some(s => [...s.moves, s.ability].some(m => BRINGS[w].includes(toID(m))));
  const rows = [];
  [...POOL.map((s, i) => ({s, mine: true, bench: PICKING && r.picks.length >= PICK.pick && !r.picks.includes(i)})), ...B.team.map(s => ({s, mine: false}))].forEach(x => {
    let v = finalStats(x.s).spe;
    const notes = [];
    if (x.s.item === 'Choice Scarf') { v = Math.floor(v * 1.5); notes.push(itemName(x.s.item)); }
    rows.push({...x, v, notes});
    // Con su clima, una segunda fila con la Velocidad doblada: el clima puede cambiar o acabarse durante el combate.
    const w = WEATHER_AB[x.s.ability];
    if (w && possible(w)) rows.push({...x, v: v * 2, notes: [...notes, `${abilityName(x.s.ability)} ${T.speedWith[w]}`], cond: true});
  });
  rows.sort((a, b) => (tr ? a.v - b.v : b.v - a.v));
  $('#speeds summary').innerHTML = `⚡ ${T.speedTitle}${tr ? ` <small>${T.speedTR}</small>` : ''}`;
  $('#speed-list').innerHTML = rows.map(x => `<li class="${x.mine ? 'me' : 'foe'}${x.bench ? ' bench' : ''}${x.cond ? ' cond' : ''}">${icon(x.s.species)}<span class="sp-name">${x.s.species}${x.notes.length ? `<small>${x.notes.join(' · ')}</small>` : ''}</span><em>${x.mine ? T.you : B.name}</em><b>${x.v}</b></li>`).join('');
}
// Ilusión (Zoroark): se disfraza del último de tu equipo, así que importa quién va al final. Aquí se ve y se cambia.
function drawIllusion(r) {
  const note = $('#illusion-note'), order = r.picks, zoro = order.find(i => POOL[i]?.ability === 'Illusion');
  note.hidden = zoro === undefined || order.length < PICK.pick;
  if (note.hidden) return;
  const last = order[order.length - 1], keep = DOUBLE ? 2 : 1;
  note.innerHTML = `${icon(POOL[zoro].species)}<span class="ill-text">${last === zoro ? T.illusionSelf(POOL[zoro].species) : T.illusionNote(POOL[zoro].species, POOL[last].species)}</span>
    <span class="ill-pick">${order.slice(keep).filter(i => i !== zoro && i !== last).map(i => `<button type="button" data-i="${i}" title="${POOL[i].species}">${icon(POOL[i].species)}</button>`).join('')}</span>`;
  note.querySelectorAll('button').forEach(b => { b.onclick = () => { sfx('click'); const i = +b.dataset.i; r.picks = [...r.picks.filter(j => j !== i), i]; save(); renderDraft(); }; });
}
function fmtDay(d) { return new Date(d + 'T12:00:00').toLocaleDateString(LANG, {day: 'numeric', month: 'long'}); }
function duelText(won, turns, kos) { return won ? T.duelWon(turns) : T.duelLost(kos); }

// ---------- combate ----------
let battle, logIdx = 0, busy = false;
const fresh = () => ({name: '', species: '', gender: '', level: 100, hp: 0, maxhp: 1, status: '', boosts: {}, dmax: false, gmax: false, types: null, sub: false, vol: {}});
// Posiciones en el campo: en individuales, una por lado (p1, p2); en dobles, dos (p1a, p1b, p2a, p2b).
// `off` recoge lo que le pasa a un Pokémon que no está en el campo (en dobles el log no le da hueco).
const POS = DOUBLE ? ['p1a', 'p1b', 'p2a', 'p2b'] : ['p1', 'p2'];
const posOf = id => !DOUBLE ? id.slice(0, 2) : id[2] === ':' ? 'off' : id.slice(0, 3);
const freshView = () => ({...Object.fromEntries(POS.map(p => [p, fresh()])), off: fresh(), fainted: {p1: [], p2: []}, seen: {}, eff: null, weather: '', field: [], side: {p1: {}, p2: {}}, tera: {p1: {}, p2: {}}, left: {}, turn: 0});
const view = freshView();
const team = () => rec().picks.map(i => POOL[i]);
const slotSel = pos => `.${pos[1] === '1' ? 'me' : 'foe'}${pos[2] === 'b' ? '.b' : ':not(.b)'}`;
const img = pos => $(`.mon${slotSel(pos)}`);
const opposite = pos => POS.find(p => p[1] !== pos[1] && view[p].hp > 0) || POS.find(p => p[1] !== pos[1]);
const wait = ms => sleep(ms / speed);
// Lo visto de cada Pokémon rival, por su nombre en el combate (no por especie: Lance lleva tres Dragonite).
const seenOf = name => (view.seen[name] ||= {moves: new Set()});

// Efectos que se quedan en un Pokémon mientras sigue en el campo (confusión, Drenadoras, Mofa, Canto Mortal…): una
// etiqueta en su marcador hasta que se acaban o se retira. 1 = le viene bien (Arraigo, Acua Aro…), 0 = le perjudica.
const VOLATILE = {confusion: 0, leechseed: 0, taunt: 0, encore: 0, yawn: 0, disable: 0, healblock: 0, attract: 0, saltcure: 0, curse: 0,
  torment: 0, nightmare: 0, embargo: 0, throatchop: 0, partiallytrapped: 0, perish: 0, ingrain: 1, aquaring: 1, focusenergy: 1, magnetrise: 1, charge: 1, stockpile: 1};
const BATON_VOL = new Set(['confusion', 'leechseed', 'focusenergy', 'aquaring', 'ingrain', 'perish', 'curse', 'magnetrise', 'healblock', 'embargo']); // los que pasa Relevo
function trackVol(pos, effect, on) {
  const v = view[pos];
  if (!v?.species) return;
  const name = effect.replace(/^(move|ability|item): /, ''), [, base, n] = toID(name).match(/^(perish|stockpile)(\d)$/) || [, toID(name)];
  if (!(base in VOLATILE)) return;
  if (on && n !== '0') v.vol[base] = (T.volTag[base] || moveName(base === 'perish' ? 'Perish Song' : base === 'stockpile' ? 'Stockpile' : name)) + (n ? ' ' + n : '');
  else delete v.vol[base];
  drawHud(pos);
}
// Turnos que duran las barreras, Viento Afín, Espacio Raro, los campos y el clima que pone un ataque o una habilidad
// (con su objeto, como Refleluz o Roca Lluvia, 8). Lo que pone el escenario o la regla del día no se acaba: sin cuenta.
const LASTS = {reflect: [5, 'Light Clay'], lightscreen: [5, 'Light Clay'], auroraveil: [5, 'Light Clay'], tailwind: [4], safeguard: [5], mist: [5], luckychant: [5],
  trickroom: [5], gravity: [5], magicroom: [5], wonderroom: [5], electricterrain: [5, 'Terrain Extender'], grassyterrain: [5, 'Terrain Extender'],
  mistyterrain: [5, 'Terrain Extender'], psychicterrain: [5, 'Terrain Extender'], raindance: [5, 'Damp Rock'], sunnyday: [5, 'Heat Rock'],
  sandstorm: [5, 'Smooth Rock'], snowscape: [5, 'Icy Rock'], hail: [5, 'Icy Rock']};
const heldBy = pos => { const v = view[pos]; return v?.name ? (pos[1] === '1' ? team() : B.team).find(s => (s.name || s.species) === v.name)?.item || '' : ''; };
// Empieza la cuenta (o no, si es para todo el combate). setter: quién lo ha puesto, por su objeto.
function startCount(key, id, setter, tags) {
  const [n, ext] = LASTS[toID(id)] || [];
  delete view.left[key];
  if (!n || (!view.turn && !tags.includes('[from] ability'))) return;
  view.left[key] = ext && setter && toID(heldBy(setter)) === toID(ext) ? 8 : n;
}
const setterOf = (tags, side) => { const of = tags.match(/\[of\] (p[12][ab]?): /)?.[1]; return of ? posOf(of + ':') : view.lastMove?.side === side ? view.lastMove.pos : null; };
// Lista de pistas del rival: empieza por una distinta cada día (y en cada ronda de la Liga) y al acabar una suena la siguiente.
const playBattleMusic = () => playMusic(STAGE.music, DAY + round());

// Cuando a cualquiera de los dos le queda su último Pokémon (en dobles, los dos últimos), la música se acelera.
function checkTension(animate) {
  const left = side => (side === 'p1' ? team() : B.team).length - view.fainted[side].length, last = DOUBLE ? 2 : 1;
  const on = left('p1') <= last || left('p2') <= last;
  if (setTension(on) && on && animate && !battle?.ended) sfx('danger');
}

// Deja el escenario como nuevo (siguiente ronda de la Liga o repetición).
function resetView() {
  logIdx = 0;
  Object.assign(view, freshView());
  drawWeather(); drawSide('p1'); drawSide('p2');
  for (const pos of POS) { const im = img(pos); im.classList.remove('faint', 'enter', 'acting', 'under'); im.removeAttribute('src'); delete im.dataset.species; }
  if (DOUBLE) document.querySelectorAll('.hud').forEach(h => { h.hidden = true; });
  $('#log').innerHTML = $('#msg').innerHTML = '';
  fullLog = [];
  $('#moves').innerHTML = $('#switches').innerHTML = $('#prompt').textContent = '';
}

async function startBattle(isNew) {
  const r = rec();
  $('#sunday-banner').hidden = $('#season').hidden = true;
  $('#draft').hidden = true;
  $('#battle').hidden = false;
  setupFx($('.arena'));
  battle = replay(battleKey(), team(), REPLAY ? REPLAY.choices : r.choices, OPP, RULE, REPLAY ? REPLAY.luck : r.luck);
  $('#replay-banner').hidden = !REPLAY;
  drawLeagueBar();
  watching = !!REPLAY;
  drawReplayBar();
  if (REPLAY) $('#replay-banner').innerHTML = T.replayBanner(B.name, REPLAY.date);
  if (r.result && !REPLAY) { await consume(false); if (day().result) showResult(); return; } // en la Liga puede quedar el siguiente rival
  playBattleMusic();
  if (isNew || REPLAY) {
    busy = true; // durante la intro, los controles de repetición esperan a `consume`
    // Transición de inicio de combate: destellos, franjas y el rival entrando.
    $('#intro p').textContent = LIGA ? T.leagueChallenge(round() + 1, B.name) : T.challenge;
    const rule = RULE_TEXT[RULE] ? [RULE_ICON[RULE], RULE_TEXT[RULE][0]] : B.weather === 'hail' ? [FIELD_ICON.Hail, FIELD_INFO.Hail[0]] : null;
    $('#intro .intro-rule').hidden = !rule;
    if (rule) $('#intro .intro-rule').innerHTML = `${itemIcon(rule[0])}<span>${T.todayRule}: <b>${rule[1]}</b></span>`;
    const intro = $('#intro');
    intro.hidden = false;
    sfx('encounter');
    await sleep(2600);
    intro.hidden = true;
  }
  await consume(isNew || !!REPLAY);
}

async function choose(choice) {
  if (busy || REPLAY) return;
  sfx('click');
  if (!play(battle, choice)) { if (choice.startsWith('switch')) toast(T.cantEscape); return drawControls(); }
  gimmickOn = '';
  $('.forfeit-btn')?.remove();
  rec().choices.push(choice); // se guarda antes de animar: recargar no da otro intento
  save();
  await consume(true);
}

// Tocar el escenario o la caja de texto salta lo que queda de animación del turno.
let skipping = false;
// Teclado en el ordenador, como en Showdown: 1–4 para atacar y Espacio para saltar la animación del turno.
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || $('#battle').hidden || document.querySelector('dialog[open]') || e.target.closest?.('input, textarea, select')) return;
  if (/^[1-4]$/.test(e.key)) {
    const b = [...document.querySelectorAll('#moves button.move')][+e.key - 1];
    if (b && !b.disabled && !busy) { e.preventDefault(); b.click(); }
  } else if (e.key === ' ' && busy) { e.preventDefault(); skipping = true; }
});
for (const s of ['.arena', '.textbox']) $(s).addEventListener('click', e => { if (busy && !e.target.closest('.hud, .weather-badge, .speed-btn')) skipping = true; });

// Procesa líneas del log. En una repetición se puede pausar entre mensajes o pedir un salto de turno (`seek`):
// entonces corta y devuelve false.
async function runLines(lines, animate) {
  for (let i = 0; i < lines.length; i++) {
    while (paused && seek === null) await sleep(100);
    if (seek !== null) return false;
    let line = lines[i];
    if (line.startsWith('|split|')) { line = lines[i + 1]; i += 2; } // línea privada = PS exactos
    if (line.startsWith('|turn|')) { skipping = false; setReplayTurn(+line.split('|')[2]); } // el toque salta solo ese turno
    // Un fallo al pintar una línea (navegador antiguo, dato raro) no puede dejar el combate bloqueado: se salta.
    try { await step(line.split('|').slice(1), animate && !skipping); } catch (e) { console.error(line, e); }
  }
  return true;
}

async function consume(animate) {
  busy = true;
  skipping = false;
  $('#controls').classList.add('locked');
  $('#prompt').textContent = '';
  document.querySelector('.mon.acting')?.classList.remove('acting');
  const lines = battle.log.slice(logIdx);
  logIdx = battle.log.length;
  if (!await runLines(lines, animate)) { const t = seek; seek = null; busy = false; return seekTo(t); }
  POS.forEach(p => drawHud(p));
  drawTeamPanel();
  busy = false;
  $('#controls').classList.remove('locked');
  if (battle.ended) finish(animate);
  else if (REPLAY) replayEnd();
  else drawControls();
}

// ---------- controles de repetición: pausa, turno anterior/siguiente, ir a un turno o al final ----------
let watching = false, paused = false, seek = null, replayTurn = 0;
function drawReplayBar() {
  const bar = $('#replay-ctl');
  bar.hidden = !watching;
  if (!watching) return;
  const opts = Array.from({length: battle.turn + 1}, (_, t) => `<option value="${t}">${t ? T.rTurnN(t) : T.rStart}</option>`).join('');
  bar.innerHTML = `<button data-a="prev">${T.rPrev}</button><button data-a="pause" class="${paused ? 'on' : ''}">${paused ? T.rPlay : T.rPause}</button>
    <button data-a="next">${T.rNext}</button><select aria-label="${T.rTurn}">${opts}</select><button data-a="end">${T.rEnd}</button>`;
  bar.querySelector('select').value = replayTurn;
  bar.querySelector('select').onchange = e => requestSeek(+e.target.value);
  bar.querySelectorAll('button').forEach(b => (b.onclick = () => {
    sfx('click');
    const a = b.dataset.a;
    if (a === 'pause') { paused = !paused; drawReplayBar(); }
    else requestSeek(a === 'prev' ? Math.max(0, replayTurn - 1) : a === 'next' ? replayTurn + 1 : Infinity);
  }));
}
function setReplayTurn(t) {
  replayTurn = t;
  const sel = $('#replay-ctl select');
  if (sel) sel.value = t;
}
function requestSeek(t) {
  paused = false;
  if (busy) { seek = t; skipping = true; } else seekTo(t);
  drawReplayBar();
}
// Salta al inicio del turno `t` (0 = principio, Infinity = final): rehace el escenario sin animar hasta ahí y sigue.
async function seekTo(t) {
  const all = battle.log, at = t <= 0 ? 0 : all.indexOf(`|turn|${t}`), end = at < 0 ? all.length : at;
  lowHpAlarm(false);
  resetView();
  busy = true;
  replayTurn = 0;
  await runLines(all.slice(0, end), false);
  logIdx = end;
  busy = false;
  await consume(true);
}

// El registro entero del combate, en texto: la caja solo guarda los últimos 150 mensajes, pero «Copiar el registro» copia todo.
let fullLog = [];
const logLine = html => { const t = el('p', '', html).textContent.trim(); if (t) fullLog.push(t); };
// Muestra un mensaje en la caja de texto y espera a que dé tiempo a leerlo.
async function say(text, animate, cls = '') {
  const msg = $('#msg');
  msg.innerHTML = text;
  msg.className = cls;
  msg.style.animation = 'none'; void msg.offsetWidth; msg.style.animation = '';
  const log = $('#log');
  log.append(el('p', cls, text));
  logLine(text);
  while (log.children.length > 150) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
  if (animate) await wait(1050);
}

const parseId = id => ({side: id.slice(0, 2), name: id.slice(id.indexOf(':') + 2)});
const who = id => { const {side, name} = parseId(id); return side === 'p1' ? `<b>${name}</b>` : `<b>${T.foe(name)}</b>`; };
const fromTag = (tags, kind) => tags.match(new RegExp(`\\[from\\] ${kind}: ([^|]+)`))?.[1];
function parseHp(text) {
  const [cur, st = ''] = text.split(' ');
  const [hp, max] = cur.split('/').map(Number);
  return {hp: st === 'fnt' ? 0 : hp, max, status: st === 'fnt' ? '' : st};
}

// Anima la barra y el número de PS hasta el nuevo valor.
function setHp(side, text, animate) {
  const v = view[side], {hp, max, status} = parseHp(text);
  const before = v.hp;
  if (max) v.maxhp = max;
  v.hp = hp;
  v.status = status;
  const delta = hp - before;
  // Velocidad constante, como en los juegos: vaciar la barra entera tarda 1,6 s.
  const dur = animate ? Math.max(250, 1600 * Math.abs(delta) / v.maxhp) / speed : 0;
  drawHud(side, dur, before);
  return {delta, pct: Math.round(100 * Math.abs(delta) / v.maxhp), dur};
}

// Procesa una línea del protocolo de Showdown.
async function step([cmd, a = '', b = '', c = '', ...rest], animate) {
  const tags = [c, ...rest].join('|');
  const side = a.slice(0, 2), pos = posOf(a), cls = side === 'p1' ? 'me' : side === 'p2' ? 'foe' : '';
  // Cartel del objeto o la habilidad que provoca el efecto.
  const item = fromTag(tags, 'item'), ability = fromTag(tags, 'ability');
  if ((item || ability) && cls) {
    if (side === 'p2' && view[pos].species) Object.assign(seenOf(view[pos].name), item ? {item} : {ability});
    if (animate) popup(cls, item ? `${itemIcon(item)}${itemName(item)}` : `<small>${parseId(a).name}</small>${abilityName(ability)}`);
  }
  switch (cmd) {
    case 'switch': case 'drag': {
      const {name} = parseId(a);
      const [species, ...details] = b.split(', ');
      // El que entra empieza de cero (tipos de Líbero o Mutatipo, Sustituto…), salvo el Sustituto que le pasan con
      // Relevo o Shed Tail (el log no lo vuelve a anunciar).
      const passed = ['Baton Pass', 'Shed Tail'].includes(view.lastMove?.move) && view.lastMove.pos === pos && view[pos].sub;
      const baton = view.lastMove?.move === 'Baton Pass' && view.lastMove.pos === pos;
      Object.assign(view[pos], fresh(), {name, species, sub: passed, vol: baton ? Object.fromEntries(Object.entries(view[pos].vol).filter(([k]) => BATON_VOL.has(k))) : {}, gender: details.find(d => d === 'M' || d === 'F') || '', level: +(details.find(d => /^L\d+$/.test(d)) || 'L100').slice(1)});
      if (side === 'p2') seenOf(name);
      const im = img(pos);
      im.classList.remove('faint', 'enter', 'under');
      const owner = B.trainers && side === 'p2' ? BOSSES[B.team.find(t => t.species === species || t.name === name)?.trainer]?.name : null; // en dobles, quién lo saca
      await say(side === 'p1' ? T.go1(`<b>${name}</b>`) : owner ? T.sentBy(owner, `<b>${name}</b>`) : T.redSends(`<b>${name}</b>`), false, cls);
      if (animate) {
        im.style.visibility = 'hidden';
        setHp(pos, c, false);
        sfx('switch');
        await throwBall(im, side === 'p2');
        im.style.visibility = '';
        void im.offsetWidth; im.classList.add('enter');
        im.addEventListener('animationend', () => im.classList.remove('enter'), {once: true});
        await cry(cryId(species));
        await wait(700);
      } else setHp(pos, c, false);
      // Con su último Pokémon, el rival dice algo (una vez por combate; en dobles, cuando ya no le queda banquillo).
      if (side === 'p2' && !view.lastWord && view.fainted.p2.length === B.team.length - POS.length / 2) {
        view.lastWord = true;
        const line = T.lastWord[B.duo ? 'dobles' : OPP];
        if (line) await say(line, animate, 'foe');
      }
      return;
    }
    case 'move': {
      const target = c.startsWith('p') ? posOf(c) : opposite(pos);
      // Ataques a varios a la vez: el log trae todos los objetivos ([spread] p2a,p2b).
      const spread = (tags.match(/\[spread\] ([^|]*)/)?.[1] || '').split(',').filter(p => DOUBLE && POS.includes(p));
      if (side === 'p2') seenOf(view[pos].name).moves.add(b);
      img(pos).classList.remove('under'); // vuelve de Vuelo, Excavar…
      view.lastMove = {side, pos, move: b};
      await say(T.uses(who(a), `<i>${moveName(b)}</i>`), animate, cls);
      if (animate && !tags.includes('[still]') && !tags.includes('[miss]')) {
        sfx('attack', dex.moves.get(b).type);
        await Promise.all((spread.length ? spread : [target]).map(t => animateMove(b, img(pos), img(t))));
      }
      return;
    }
    case '-heal':
      if (tags.includes('Revival Blessing')) {
        const {name} = parseId(a), i = view.fainted[side].indexOf(name);
        if (i >= 0) view.fainted[side].splice(i, 1);
        drawHud(pos);
        if (animate) { sfx('heal'); flash('#fff6c2', 500); }
        return say(T.revived(side === 'p1' ? `<b>${name}</b>` : `<b>${T.foe(name)}</b>`), animate, cls);
      }
      // falls through
    case '-damage': case '-sethp': {
      const {delta, pct, dur} = setHp(pos, b, animate);
      if (!delta || tags.includes('[silent]')) return;
      if (animate) {
        const heal = delta > 0;
        floatText(img(pos), side === 'p1' ? `${heal ? '+' : '−'}${Math.abs(delta)}` : `${heal ? '+' : '−'}${pct}%`, heal);
        if (heal) { sfx('heal'); sparkle(center(img(pos))); }
        else if (!tags.includes('[from]')) {
          sfx(view.eff === 'super' ? 'super' : view.eff === 'weak' ? 'weak' : 'hit');
          const im = img(pos); im.classList.remove('hit'); void im.offsetWidth; im.classList.add('hit');
          im.addEventListener('animationend', () => im.classList.remove('hit'), {once: true});
          if (view.eff === 'super') flash('#fff', 140);
        } else sfx('weak');
        await sleep(dur);
      }
      view.eff = null;
      if (item === 'Leftovers') return say(T.leftovers(who(a)), animate, cls);
      if (/\[from\] (brn|psn|tox)/.test(tags)) return say((tags.includes('brn') ? T.burnDmg : T.poisonDmg)(who(a)), animate, cls);
      if (tags.includes('Recoil')) return say(T.recoil(who(a)), animate, cls);
      if (tags.includes('Hail')) return say(T.hailDmg(who(a)), animate, cls);
      if (/Sandstorm|Snow/.test(tags)) return say(T.weatherDmg(who(a)), animate, cls);
      if (tags.includes('drain')) return say(T.drain(who(a)), animate, cls);
      if (tags.includes('move: Wish')) return say(T.wishCame(tags.match(/\[wisher\] ([^|]+)/)?.[1] || parseId(a).name), animate, cls);
      if (/move: (Healing Wish|Lunar Dance)/.test(tags)) return say(T.healingWish(who(a)), animate, cls);
      return say((delta > 0 ? T.gained : T.lost_)(who(a), pct), animate, cls);
    }
    // El aviso de eficacia llega antes que el daño: se guarda y se muestra con el golpe.
    case '-supereffective': view.eff = 'super'; return say(T.super, animate, 'eff');
    case '-resisted': view.eff = 'weak'; return say(T.resisted, animate);
    case '-immune': {
      if (animate) sfx('miss');
      // Bromista: sus movimientos de estado no afectan a los tipo Siniestro (desde la 7.ª gen). Sin esto parecía un fallo.
      const lm = view.lastMove, mv = lm && dex.moves.get(lm.move);
      const types = view.tera[side][view[pos].name] ? [view.tera[side][view[pos].name]] : view[pos].types || dex.species.get(view[pos].species).types;
      if (mv?.category === 'Status' && lm.side !== side && battle?.[lm.side]?.active.some(p => p?.ability === 'prankster') && types.includes('Dark'))
        return say(T.pranksterDark(who(a)), animate);
      // Decir por qué, como en los juegos nuevos: por su habilidad (Levitación, Absorbe Agua…) o por su tipo.
      const ability = fromTag(tags, 'ability');
      if (ability) return say(T.abilityImmune(who(a), abilityName(ability)), animate);
      const immuneType = mv && lm.side !== side && types.find(t => !dex.getImmunity(mv.type, [t]));
      if (immuneType) return say(T.typeImmune(who(a), typeName(immuneType), typeName(mv.type)), animate);
      return say(T.immune(who(a)), animate);
    }
    case '-crit': if (animate) { sfx('crit'); flash('#fff', 200); } return say(T.crit, animate, 'eff');
    case '-miss': if (animate) sfx('miss'); return say(T.miss(who(b || a)), animate);
    case '-fail': // Cuerpo Puro, Foco Interno ante Intimidación…: decir por qué no bajan sus características
      if (b === 'unboost') return say(ability ? T.noDropBy(who(a), abilityName(ability)) : T.noDrop(who(a)), animate, cls);
      return say(T.fail, animate);
    case '-notarget': return say(T.noTarget, animate); // en dobles: el objetivo ya no estaba
    case '-hitcount': return say(T.hitcount(b), animate);
    case 'faint': {
      view.fainted[side].push(parseId(a).name);
      view[pos].hp = 0;
      if (animate) { cry(cryId(view[pos].species), true); await wait(500); sfx('faint'); }
      img(pos).classList.add('faint');
      drawHud(pos);
      await say(T.faint(who(a)), animate, cls);
      return checkTension(animate);
    }
    case '-status':
      view[pos].status = b;
      drawHud(pos);
      if (animate) { sfx('status'); flash({brn: '#ff7a1a', par: '#ffe03a', frz: '#8ee8ff', slp: '#9aa0c0'}[b] || '#b04fe0', 240); }
      return say((T.st[b] || T.st.psn)(who(a)), animate, cls);
    case '-curestatus':
      view[pos].status = '';
      drawHud(pos);
      if (animate) sfx('heal');
      return say((T.cure[b] || T.cure._)(who(a)), animate, cls);
    case 'cant': return say((T.cant[b.replace(/^(ability|move): /, '')] || T.cant._)(who(a)), animate, cls);
    case '-boost': case '-unboost': {
      const up = cmd === '-boost', n = +c || 0, boosts = view[pos].boosts;
      boosts[b] = Math.max(-6, Math.min(6, (boosts[b] || 0) + (up ? n : -n)));
      drawHud(pos);
      if (!n) return say(T.nothing, animate);
      if (animate) { sfx(up ? 'boost' : 'drop'); statFx(img(pos), up); }
      return say((up ? T.boost : T.unboost)(who(a), T.stat[b] || b, n), animate, cls);
    }
    case '-setboost': { // Tambor y similares fijan la característica de golpe (Tambor: Ataque al +6)
      view[pos].boosts[b] = +c || 0;
      drawHud(pos);
      if (animate) { sfx('boost'); statFx(img(pos), true); }
      return say(+c >= 6 ? T.maxedStat(who(a), T.stat[b] || b) : T.boost(who(a), T.stat[b] || b, +c), animate, cls);
    }
    case '-clearallboost': for (const p of POS) { view[p].boosts = {}; drawHud(p); } return say(T.clearBoosts, animate);
    case '-clearboost': view[pos].boosts = {}; drawHud(pos); return;
    case '-clearnegativeboost': // Hierba Blanca: quita solo las bajadas (el combate ya las quitaba; faltaba en el marcador)
      for (const k in view[pos].boosts) if (view[pos].boosts[k] < 0) delete view[pos].boosts[k];
      drawHud(pos); return;
    case '-enditem':
      if (side === 'p2') seenOf(view[pos].name).item = b;
      if (animate) { popup(cls, `${itemIcon(b)}${itemName(b)}`); sfx('item'); }
      return say((tags.includes('[eat]') ? T.ate : T.usedItem)(who(a), itemName(b)), animate, cls);
    case '-item': { // un Pokémon consigue o enseña un objeto: Cosecha, Reciclaje, Truco, Ladrón, Recogida, Cacheo, Globo Helio
      if (side === 'p2') seenOf(view[pos].name).item = b;
      if (animate) { popup(cls, `${itemIcon(b)}${itemName(b)}`); sfx('item'); }
      const item = itemName(b), from = fromTag(tags, 'ability') || fromTag(tags, 'move') || '';
      const of = tags.match(/\[of\] (p[12]a?: [^|]+)/)?.[1];
      if (from === 'Frisk' && of) return say(T.frisk(who(of), who(a), item), animate, cls);
      const msg = {Harvest: T.harvest, Recycle: T.recycled, Pickup: T.pickedUp, Thief: T.stole, Covet: T.stole}[from]
        || (b === 'Air Balloon' && !from ? T.balloon : T.obtained);
      return say(msg(who(a), item), animate, cls);
    }
    case '-ability':
      if (side === 'p2') seenOf(view[pos].name).ability = b;
      if (animate) { popup(cls, `<small>${parseId(a).name}</small>${abilityName(b)}`); sfx('item'); await wait(700); }
      // Rompemoldes y compañía: explicar que ignora Levitación y demás (varias cartas creían que Levitación fallaba).
      if (['Mold Breaker', 'Teravolt', 'Turboblaze'].includes(b)) return say(T.moldBreaker(who(a), abilityName(b)), animate, cls);
      return;
    case '-weather': // |-weather|TIPO|[upkeep]: el tipo va en el primer campo
      if (![b, c].includes('[upkeep]')) { for (const k of Object.keys(view.left)) if (k.startsWith('w:')) delete view.left[k]; if (a !== 'none') startCount(`w:${toID(a)}`, a, setterOf(tags, ''), b + '|' + tags); }
      view.weather = a === 'none' ? '' : a;
      drawWeather();
      if ([b, c].includes('[upkeep]')) return a === 'Hail' ? say(T.hailUpkeep, animate) : null;
      return T.weather[a] ? say(T.weather[a], animate) : null;
    case '-fieldstart': case '-fieldend': { // campos, Espacio Raro, Gravedad, combate inverso
      const id = a.replace('move: ', '');
      // Un campo nuevo sustituye al anterior (Showdown no avisa del final del viejo).
      const rest = view.field.filter(f => f !== id && !(cmd === '-fieldstart' && id.endsWith('Terrain') && f.endsWith('Terrain')));
      for (const f of view.field) if (!rest.includes(f)) delete view.left[`f:${toID(f)}`];
      view.field = cmd === '-fieldstart' ? [...rest, id] : rest;
      if (cmd === '-fieldstart') startCount(`f:${toID(id)}`, id, setterOf(tags, ''), b + '|' + tags);
      drawWeather();
      // Al llegar Espacio Raro o Gravedad, su animación de entrada (un destello o un golpe hacia abajo), una vez.
      const pop = cmd === '-fieldstart' && animate && {'Trick Room': 'tr-in', Gravity: 'grav-in'}[id];
      if (pop) { const ar = $('.arena'); ar.classList.remove(pop); void ar.offsetWidth; ar.classList.add(pop); setTimeout(() => ar.classList.remove(pop), 1200); }
      return cmd === '-fieldstart' && T.fieldStart[id] ? say(T.fieldStart[id], animate, 'eff') : null;
    }
    case '-prepare': // primer turno de Rayo Solar, Vuelo, Excavar… Los que se esconden desaparecen del campo.
      if (/^(Fly|Bounce|Dig|Dive|Phantom Force|Shadow Force)$/.test(b)) img(pos).classList.add('under');
      return say((T.prepareMove[b] || T.prepare)(who(a)), animate, cls);
    case '-anim': // el golpe del segundo turno
      if (animate) { sfx('attack', dex.moves.get(b).type); await animateMove(b, img(pos), img(c.startsWith('p') ? posOf(c) : opposite(pos))); }
      return;
    case 'replace': { // se rompe Ilusión: aparece el Pokémon de verdad
      Object.assign(view[pos], {name: parseId(a).name, species: b.split(', ')[0], types: null});
      drawHud(pos);
      if (animate) { sfx('switch'); flash('#b04fe0', 300); }
      return say(T.illusionEnd(who(a)), animate, cls);
    }
    case '-singleturn': // Protección y sus variantes: burbuja alrededor del Pokémon
      if (/Follow Me|Rage Powder|Spotlight/.test(b)) { if (animate) sfx('item'); return say(T.redirect(who(a)), animate, cls); }
      if (b.includes('Helping Hand')) { if (animate) sfx('boost'); return say(T.helpingHand(who(a)), animate, cls); }
      if (b.includes('Wide Guard') || b.includes('Quick Guard')) { if (animate) shield(pos); return say(T.guardTeam(who(a)), animate, cls); }
      if (!/Protect|Detect|Shield|Bunker|Silk Trap|Bulwark|Obstruct|Max Guard/.test(b)) return null;
      if (animate) shield(pos);
      return say(T.protect(who(a)), animate, cls);
    case '-sidestart': case '-sideend': { // Trampa Rocas, Púas, Reflejo… (Púas y Púas Tóxicas se acumulan)
      const id = b.replace('move: ', ''), conds = view.side[side];
      if (cmd === '-sidestart') conds[id] = (conds[id] || 0) + 1; else delete conds[id];
      if (cmd === '-sidestart') startCount(`${side}:${toID(id)}`, id, setterOf(tags, side), tags); else delete view.left[`${side}:${toID(id)}`];
      drawSide(side);
      const ally = side === 'p1';
      if (cmd === '-sideend') return say(T.sideEnd(moveName(id)), animate);
      return say(T.hazardStart[toID(id)]?.(ally) || T.sideStart(moveName(id), ally), animate);
    }
    case '-swapsideconditions': // Cambio de Banda
      [view.side.p1, view.side.p2] = [view.side.p2, view.side.p1];
      drawSide('p1'); drawSide('p2');
      return;
    case '-transform': return say(T.mimic(who(a)), animate, cls);
    case 'swap': { // Cambio Banda de los compañeros (Intercambio): se cambian de sitio
      if (!DOUBLE) return;
      [view[side + 'a'], view[side + 'b']] = [view[side + 'b'], view[side + 'a']];
      drawHud(side + 'a'); drawHud(side + 'b');
      return say(T.swapped(who(a)), animate, cls);
    }
    case '-formechange': // Aegislash con Cambio Táctico, Mimikyu, Cramorant…
      view[pos].species = b;
      drawHud(pos);
      return;
    case 'detailschange': { // forma nueva (Megaevolución)
      view[pos].species = b.split(', ')[0];
      drawHud(pos);
      return;
    }
    case '-zpower':
      if (animate) { sfx('boost'); flash('#ffd23f', 500); img(pos).animate([{filter: 'none'}, {filter: 'brightness(2.4) drop-shadow(0 0 18px #ffd23f)', offset: 0.4}, {filter: 'none'}], {duration: 1200 / speed}); }
      return say(T.zPower(who(a)), animate, cls);
    case '-zbroken': return say(T.zBroken(who(a)), animate, cls);
    case '-mega':
      if (animate) {
        sfx('boost'); flash('#ffffff', 450);
        img(pos).animate([{filter: 'brightness(4) saturate(0)'}, {filter: 'brightness(4) saturate(0)', offset: 0.3}, {filter: 'none'}], {duration: 1300 / speed});
      }
      return say(T.megaEvolved(who(a), dex.species.get(view[pos].species).name), animate, cls);
    case '-terastallize': {
      view.tera[side][parseId(a).name] = b;
      drawHud(pos);
      if (animate) {
        sfx('boost');
        flash('#ffffff', 300);
        img(pos).animate([{filter: 'none'}, {filter: 'brightness(2.2) saturate(1.6) drop-shadow(0 0 16px #9ff3ff)', offset: 0.4}, {filter: 'drop-shadow(0 0 6px #9ff3ff)'}], {duration: 1200 / speed});
      }
      return say(T.terastallized(who(a), typeName(b)), animate, cls);
    }
    case '-start':
      trackVol(pos, b, true);
      if (b === 'Dynamax') {
        Object.assign(view[pos], {dmax: true, gmax: c === 'Gmax'});
        drawHud(pos);
        if (animate) { sfx('boost'); flash('#ff2a6d', 600); }
        return say((c === 'Gmax' ? T.gigantamaxed : T.dynamaxed)(who(a)), animate, cls);
      }
      if (b.includes('Substitute')) { // el Pokémon se cambia por el muñeco del Sustituto
        view[pos].sub = true;
        await swapSprite(pos, animate);
        return say(T.sub(who(a)), animate, cls);
      }
      if (b === 'typechange') { // Líbero, Mutatipo, Empapar…
        view[pos].types = c.split('/');
        drawHud(pos);
        if (animate) sfx('item');
        return say(T.typeChange(who(a), view[pos].types.map(typeName).join('/')), animate, cls);
      }
      if (b === 'Disable') return say(T.disabled(who(a), moveName(c.replace('move: ', ''))), animate, cls);
      if (b.includes('Heal Block')) return say(T.healBlock(who(a)), animate, cls);
      if (b === 'Salt Cure') return say(T.saltCure(who(a)), animate, cls);
      if (b === 'Autotomize') return say(T.lighter(who(a)), animate, cls);
      if (b.includes('confusion')) return say(T.confused(who(a)), animate, cls);
      if (b.includes('Leech Seed')) return say(T.seeded(who(a)), animate, cls);
      // Premonición / Deseo Oculto: el ataque llega dos turnos después (el aviso sale en -end, junto al daño).
      if (/Future Sight|Doom Desire/.test(b)) return say(T.foresaw(who(a), moveName(b.replace('move: ', ''))), animate, cls);
      if (b.includes('Taunt')) return say(T.taunted(who(a)), animate, cls);
      if (b.includes('Encore')) return say(T.encored(who(a)), animate, cls);
      if (b.includes('Yawn')) return say(T.drowsy(who(a)), animate, cls);
      if (/^perish\d/.test(b) && !tags.includes('[silent]')) return say(T.perish(who(a), b.slice(6)), animate, cls);
      // Supremo Soberano (Kingambit): al salir, +10 % de potencia por cada compañero debilitado hasta ese momento.
      if (/^fallen[1-5]$/.test(b)) { if (animate) sfx('boost'); return say(T.overlord(who(a), 10 * +b.slice(6)), animate, cls); }
      // Absorbe Fuego: el ataque de Fuego no le hace nada y potencia los suyos (antes no salía ningún mensaje).
      if (b === 'ability: Flash Fire') { if (animate) sfx('boost'); return say(T.flashFire(who(a)), animate, cls); }
      return;
    case '-end':
      trackVol(pos, tags.includes('[partiallytrapped]') ? 'partiallytrapped' : b, false);
      if (b === 'Dynamax') {
        Object.assign(view[pos], {dmax: false, gmax: false});
        drawHud(pos);
        return say(T.dynamaxEnd(who(a)), animate, cls);
      }
      if (b === 'confusion') return say(T.confusionEnd(who(a)), animate, cls);
      if (b.includes('Encore')) return say(T.encoreEnd(who(a)), animate, cls);
      if (b.includes('Taunt')) return say(T.tauntEnd(who(a)), animate, cls);
      if (b === 'Disable') return say(T.disableEnd(who(a)), animate, cls);
      if (b.includes('Heal Block')) return say(T.healBlockEnd(who(a)), animate, cls);
      if (/Future Sight|Doom Desire/.test(b)) { // el ataque llega: animación desde el otro lado y luego el daño (siguiente línea)
        const mv = b.replace('move: ', '');
        if (animate) await animateMove(mv, img(opposite(pos)), img(pos));
        return say(T.foresawHit(who(a), moveName(mv)), animate, cls);
      }
      if (b.includes('Substitute')) { // el muñeco se rompe y vuelve el Pokémon
        view[pos].sub = false;
        await swapSprite(pos, animate);
        return say(T.subEnd(who(a)), animate, cls);
      }
      return null;
    case '-activate':
      if (/Bind|Wrap|Fire Spin|Whirlpool|Sand Tomb|Clamp|Magma Storm|Infestation|Snap Trap|Thunder Cage/.test(b) && !tags.includes('[partiallytrapped]')) trackVol(pos, 'partiallytrapped', true);
      if (b.includes('confusion')) return say(T.confusedAct(who(a)), animate, cls);
      if (b.includes('Substitute')) { // el golpe se lo lleva el muñeco
        if (animate) { const im = img(pos); im.classList.remove('hit'); void im.offsetWidth; im.classList.add('hit'); sfx('hit'); }
        return say(T.subHit, animate);
      }
      if (/Protect|Detect|Shield|Bunker|Silk Trap|Bulwark|Obstruct|Max Guard|Wide Guard|Quick Guard/.test(b)) { if (animate) shield(pos); return say(T.protect(who(a)), animate, cls); }
      if (b === 'trapped') return say(T.trapped(who(a)), animate, cls);
      if (b.includes('Poltergeist')) return say(T.poltergeist(who(a), itemName(c)), animate, cls);
      if (/Heal Bell|Aromatherapy/.test(b)) { if (animate) sfx('heal'); return say(T.healBell, animate, cls); }
      if (b.startsWith('ability: ')) { // habilidades que saltan por su cuenta: Disfraz, Cara de Hielo, Momia…
        if (animate) { popup(cls, `<small>${parseId(a).name}</small>${abilityName(b.slice(9))}`); sfx('item'); }
        return b.includes('Disguise') ? say(T.disguise(who(a)), animate, cls) : b.includes('Ice Face') ? say(T.iceFace(who(a)), animate, cls) : null;
      }
      return;
    case 'upkeep':
      for (const k of Object.keys(view.left)) view.left[k] = Math.max(1, view.left[k] - 1);
      drawSide('p1'); drawSide('p2'); drawWeather();
      return;
    case 'turn':
      view.turn = +a;
      $('.turn').textContent = T.turn(a);
      $('#log').append(el('p', 'turnmark', T.turn(a)));
      logLine(T.turn(a));
      return;
    case 'win':
      return say(a === 'Tú' ? T.win : T.lose, animate, 'eff');
  }
}

// La barra baja (o sube) fotograma a fotograma desde el valor anterior, cambiando de color al cruzar
// el 50 % y el 20 %, y el número de PS cuenta a la vez.
const barAnim = {};
function animateBar(side, fromPct, toPct, dur, maxhp) {
  const hud = $(`.hud${slotSel(side)}`), bar = hud.querySelector('.bar i'), num = hud.querySelector('.hp');
  const paint = pct => {
    bar.style.width = pct + '%';
    bar.className = pct > 50 ? '' : pct > 20 ? 'mid' : 'low';
    num.textContent = side[1] === '1' ? `${Math.round(maxhp * pct / 100)}/${maxhp}` : Math.ceil(pct) + '%';
  };
  if (!dur) { if (barAnim[side]?.to !== toPct) { cancelAnimationFrame(barAnim[side]?.id); paint(toPct); } return; }
  cancelAnimationFrame(barAnim[side]?.id);
  const t0 = performance.now(), anim = barAnim[side] = {to: toPct};
  const tick = now => {
    const k = Math.min(1, (now - t0) / dur);
    paint(fromPct + (toPct - fromPct) * k);
    if (k < 1) anim.id = requestAnimationFrame(tick); else barAnim[side] = null;
  };
  anim.id = requestAnimationFrame(tick);
}

// Indicador y partículas del clima y de los efectos de campo (Espacio Raro, combate inverso…).
// Como en Showdown: cada clima y cada campo tiñe el escenario con su imagen de efectos.
const WEATHER_BG = {SunnyDay: 'weather-sunnyday.jpg', RainDance: 'weather-raindance.jpg', Sandstorm: 'weather-sandstorm.png',
  Hail: 'weather-hail.png', Snowscape: 'weather-hail.png', Snow: 'weather-hail.png'};
// Campos y efectos sobre todo el escenario, en capas que se pueden juntar (ver "campos y efectos" en style.css): el campo
// (color y partículas) y la caja de Espacio Raro o Gravedad: la imagen de Showdown colocada como en Showdown, con su
// suelo en la diagonal que va de tu Pokémon al del rival (ver .fx-room en style.css). Antes era esa imagen estirada sobre
// todo el escenario y transparente, y no cuadraba con nada.
const TERRAIN_FX = {'Electric Terrain': 'electric', 'Grassy Terrain': 'grassy', 'Misty Terrain': 'misty', 'Psychic Terrain': 'psychic'};
const layer = (sel, file) => { $(sel).style.backgroundImage = file ? `url(${SD}fx/${file})` : ''; $(sel).classList.toggle('on', !!file); };
function drawWeather() {
  $('.arena').classList.toggle('hail', view.weather === 'Hail' || view.weather === 'Snowscape' || view.weather === 'Snow');
  layer('.fx-weather', WEATHER_BG[view.weather]);
  $('.fx-terrain').dataset.fx = TERRAIN_FX[view.field.filter(f => TERRAIN_FX[f]).pop()] || '';
  // Espacio Raro y Gravedad: la caja de Showdown (si están los dos, Espacio Raro, como en Showdown).
  $('.fx-room').dataset.fx = view.field.includes('Trick Room') ? 'trickroom' : view.field.includes('Gravity') ? 'gravity' : '';
  const left = id => view.left[`w:${toID(id)}`] || view.left[`f:${toID(id)}`];
  const badges = [[view.weather, T.weatherBadge[view.weather]], ...view.field.map(f => [f, T.fieldBadge[f]])]
    .filter(([, txt]) => txt).map(([id, txt]) => `${itemIcon(FIELD_ICON[id])}${txt}${left(id) ? ` <b>${left(id)}</b>` : ''}`);
  $('.weather-badge').hidden = !badges.length;
  $('.weather-badge').innerHTML = badges.join(' · ');
  $('.weather-badge').title = T.fieldHint;
}
// Al tocar el indicador: una ficha con lo que hace cada clima o efecto que hay ahora en el campo.
const fieldKey = id => (id === 'Snowscape' ? 'Snow' : id);
$('.weather-badge').onclick = e => {
  e.stopPropagation(); // no cuenta como "saltar animación"
  const ids = [view.weather, ...view.field].filter(id => id && FIELD_INFO[fieldKey(id)]);
  if (!ids.length) return;
  sfx('click');
  $('#field-list').innerHTML = ids.map(id => {
    const [name, text] = FIELD_INFO[fieldKey(id)];
    return `<section>${itemIcon(FIELD_ICON[id])}<div><b>${name}</b><p>${text}</p></div></section>`;
  }).join('');
  $('#dlg-field').showModal();
};

// Trampas y barreras en el lado de cada uno: piedras, púas y red bajo el Pokémon, y un panel de color para
// Reflejo / Pantalla de Luz / Velo Aurora. El resto (Viento Afín, Velo Sagrado…) como etiqueta pequeña.
const HAZARD_IMG = {stealthrock: ['rock1.png', 'rock2.png', 'rock3.png'], spikes: ['caltrop.png'], toxicspikes: ['poisoncaltrop.png'], stickyweb: ['web.png']};
const SCREENS = {reflect: 'reflect', lightscreen: 'lightscreen', auroraveil: 'auroraveil'};
function drawSide(side) {
  const box = $(`.side-fx.${side === 'p1' ? 'me' : 'foe'}`), conds = Object.entries(view.side[side]);
  const imgs = conds.flatMap(([id, n]) => {
    const files = HAZARD_IMG[toID(id)];
    if (!files) return [];
    const count = toID(id) === 'stealthrock' ? 3 : toID(id) === 'stickyweb' ? 1 : n;
    return Array.from({length: count}, (_, i) => `<img class="hz ${toID(id)}" src="${SD}fx/${files[i % files.length]}" alt="">`);
  });
  const screens = conds.filter(([id]) => SCREENS[toID(id)]).map(([id]) => `<i class="screen ${SCREENS[toID(id)]}"></i>`);
  // Todo lo que no es una trampa, con los turnos que le quedan (las barreras, además, con su panel de color).
  const tags = conds.filter(([id]) => !HAZARD_IMG[toID(id)]).map(([id]) => { const n = view.left[`${side}:${toID(id)}`]; return `<span class="${SCREENS[toID(id)] || ''}">${moveName(id)}${n ? ` <b>${n}</b>` : ''}</span>`; });
  box.innerHTML = `${screens.join('')}<div class="hz-row">${imgs.join('')}</div>${tags.length ? `<div class="sc-tags">${tags.join('')}</div>` : ''}`;
}

// Bloqueado por un objeto Elección (Cinta, Gafas o Pañuelo): el ataque al que está atado, o nada.
const lockOf = p => (p && p.volatiles.choicelock && dex.items.get(p.item).isChoice ? p.volatiles.choicelock.move : null);
function drawHud(pos, dur = 0, fromHp) {
  const v = view[pos], side = pos.slice(0, 2), mine = side === 'p1', cls = mine ? 'me' : 'foe';
  if (!v?.species) return;
  const im = img(pos);
  const shown = v.sub ? 'substitute' : v.gmax && dex.species.get(`${v.species}-Gmax`).exists ? `${v.species}-Gmax` : v.species;
  im.classList.toggle('dynamax', v.dmax);
  im.dataset.status = v.hp > 0 ? v.status : ''; // cada problema de estado tiñe y mueve el sprite a su manera
  $(`.zzz${slotSel(pos)}`).hidden = v.status !== 'slp' || v.hp <= 0;
  if (im.dataset.species !== shown) {
    const s = v.sub ? subSprite(mine) : spriteOf(shown, mine);
    im.src = s.url;
    im.alt = v.species;
    im.dataset.species = shown;
    im.style.setProperty('--w', s.w);
    im.classList.toggle('still', !s.url.endsWith('.gif')); // los que no tienen animación "respiran" (ver .mon.still)
  }
  const hud = $(`.hud${slotSel(pos)}`);
  if (DOUBLE) hud.hidden = v.hp <= 0; // sin Pokémon en ese hueco, sin marcador
  hud.querySelector('.name').textContent = v.name;
  const g = hud.querySelector('.gender');
  g.textContent = v.gender === 'M' ? '♂' : v.gender === 'F' ? '♀' : '';
  g.className = 'gender ' + v.gender.toLowerCase();
  hud.querySelector('.lvl').textContent = T.level + v.level;
  const tera = view.tera[side][v.name];
  hud.querySelector('.types').innerHTML = tera ? `<span class="tera-tag">${T.teraLabel}</span>${typeBadge(tera)}` : (v.types || dex.species.get(v.species).types).map(typeBadge).join('');
  const pct = Math.max(0, 100 * v.hp / v.maxhp);
  animateBar(pos, fromHp != null ? Math.max(0, 100 * fromHp / v.maxhp) : pct, pct, dur, v.maxhp);
  const boosts = Object.entries(v.boosts).filter(([, n]) => n)
    .map(([s, n]) => `<span class="boost ${n > 0 ? 'up' : 'down'}">${T.statShort[s]} ${n > 0 ? '+' : ''}${n}</span>`).join('');
  // El candado sale en el tuyo siempre y en el del rival solo si ya se ha visto su objeto.
  const bp = battle?.[side]?.active[pos[2] === 'b' ? 1 : 0], lock = bp?.name === v.name && (mine || dex.items.get(view.seen[v.name]?.item || '').isChoice) ? lockOf(bp) : null;
  const vols = Object.entries(v.vol || {}).map(([k, label]) => `<span class="st vol${VOLATILE[k] ? ' good' : ''}">${label}</span>`).join('');
  hud.querySelector('.status').innerHTML = (v.status ? `<span class="st st-${v.status}">${T.statusTag[v.status]}</span>` : '') + boosts + vols
    + (lock ? `<span class="st lock" title="${T.choiceLocked(itemName(bp.item), moveName(lock))}">🔒 ${moveName(lock)}</span>` : '');
  if (mine) lowHpAlarm(POS.some(p => p[1] === '1' && view[p].hp > 0 && view[p].hp / view[p].maxhp <= 0.2) && !battle?.ended);
  const out = faintedMarks(side, mine ? team() : B.team);
  $(`.balls.${cls}`).innerHTML = out.map(o => `<i class="${o ? 'out' : ''}"></i>`).join('');
}

// Qué miembros del equipo están debilitados, por mote y contando repetidos (no por especie: Rotom-Fan se llama Rotom).
function faintedMarks(side, sets) {
  const left = [...view.fainted[side]];
  return sets.map(s => { const i = left.indexOf(s.name || s.species); if (i < 0) return false; left.splice(i, 1); return true; });
}

// Pestaña "Tu equipo": objeto actual, habilidad, vida y ataques con PP de cada uno de tus Pokémon.
function drawTeamPanel() {
  $('#team-panel').innerHTML = battle.p1.pokemon.map(p => {
    const pct = Math.round(100 * p.hp / p.maxhp);
    const it = p.item ? itemTip(p.item) : T.noItem;
    return `<div class="tp${p.fainted ? ' out' : ''}${p.isActive ? ' active' : ''}">
      <div class="tp-head">${icon(p.species.name)}<b>${p.name}</b><span class="types">${p.getTypes().map(typeBadge).join('')}</span>${p.status ? `<span class="st st-${p.status}">${T.statusTag[p.status]}</span>` : ''}<span class="tp-hp">${p.hp}/${p.maxhp}</span></div>
      <div class="mini-hp"><i class="${pct > 50 ? '' : pct > 20 ? 'mid' : 'low'}" style="width:${pct}%"></i></div>
      <div class="tp-sub">${it} · ${abilityTip(p.ability)}${GIMMICKS.includes('tera') ? ` · ${T.teraLabel} ${typeBadge(p.teraType)}${p.terastallized ? ' ✓' : ''}` : ''}</div>
      ${statsRow({...p.storedStats, hp: p.maxhp}, p.set.nature, p.isActive ? p.boosts : {})}
      <div class="moves4">${p.moveSlots.map(m => `<span class="t-${dex.moves.get(m.id).type.toLowerCase()}">${moveName(m.id)}<small>${m.pp}/${m.maxpp}</small></span>`).join('')}</div>
    </div>`;
  }).join('');
}
document.querySelectorAll('.tabs button').forEach(b => (b.onclick = () => {
  sfx('click');
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  for (const id of ['controls', 'team-panel', 'foe-panel', 'speed-panel']) $('#' + id).hidden = b.dataset.tab !== id;
  if (b.dataset.tab === 'foe-panel') drawFoePanel();
  if (b.dataset.tab === 'speed-panel') drawSpeedPanel();
}));
// Pestaña de velocidades en combate: la de verdad ahora mismo, con el clima que haya, los cambios de Velocidad, la
// parálisis, el Viento Afín, el Pañuelo Elegido y Espacio Raro (entonces, de más lento a más rápido). Los debilitados,
// apagados al final; los que están en el campo, destacados.
function drawSpeedPanel() {
  if (!battle) return;
  const tr = !!battle.field.pseudoWeather.trickroom, boostTxt = n => `${T.statShort.spe} ${n > 0 ? '+' : ''}${n}`;
  const rows = [...battle.p1.pokemon.map(p => ({p, mine: true})), ...battle.p2.pokemon.map(p => ({p, mine: false}))].map(x => {
    const p = x.p, notes = [];
    if (p.isActive && p.boosts.spe) notes.push(boostTxt(p.boosts.spe));
    if (p.status === 'par') notes.push(T.statusTag.par);
    if (p.item === 'choicescarf') notes.push(itemName(p.item));
    if (p.isActive && p.side.sideConditions.tailwind) notes.push(T.speedTailwind);
    if (p.isActive && WEATHER_SPEED[p.ability]?.includes(battle.field.effectiveWeather())) notes.push(abilityName(p.ability));
    return {...x, v: Math.floor(p.isActive ? realSpeed(p) : p.getStat('spe', true, true) * (p.item === 'choicescarf' ? 1.5 : 1) * (p.status === 'par' ? 0.5 : 1)), notes};
  }).sort((a, b) => (a.p.fainted - b.p.fainted) || (tr ? a.v - b.v : b.v - a.v));
  $('#speed-panel .sp-head').textContent = tr ? T.speedTR : T.speedNow;
  $('#speed-panel ol').innerHTML = rows.map(x => `<li class="${x.mine ? 'me' : 'foe'}${x.p.isActive ? ' act' : ''}${x.p.fainted ? ' bench' : ''}">${icon(x.p.species.name)}<span class="sp-name">${x.p.species.name}${x.notes.length ? `<small>${x.notes.join(' · ')}</small>` : ''}</span><em>${x.mine ? T.you : B.name}</em><b>${x.v}</b></li>`).join('');
}
// Pestaña "Equipo rival": las mismas fichas que antes del combate (es información que ya se ve al elegir), con los
// debilitados apagados y el que está en el campo destacado.
function drawFoePanel() {
  const out = faintedMarks('p2', B.team), active = new Set(POS.filter(p => p[1] === '2').map(p => view[p].name));
  $('#foe-panel').replaceChildren(...B.team.map((set, i) => {
    const s = slot(set, 'div');
    s.classList.toggle('out', out[i]);
    s.classList.toggle('lead', !out[i] && active.has(set.name || set.species));
    return s;
  }));
}

// Mecanismo elegido para el próximo ataque: '' | 'terastallize' | 'mega' | 'dynamax'.
let gimmickOn = '';
const GIMMICK_BTN = [['canTerastallize', 'terastallize', 'tera'], ['canMegaEvo', 'mega', 'mega'], ['canDynamax', 'dynamax', 'dmax'], ['canZMove', 'zmove', 'zmove']];
// Detalles de los ataques (descripción entera, potencia, precisión, prioridad, contacto): sobre todo para el móvil,
// donde por defecto la descripción va recortada. Se recuerda la elección.
const movesFull = () => ls.get('redle:moveinfo') === '1';
function drawMovesToggle() {
  $('#moves').classList.toggle('full', movesFull());
  $('#btn-moves-info').textContent = movesFull() ? T.movesInfoOff : T.movesInfoOn;
  $('#btn-moves-info').setAttribute('aria-pressed', movesFull());
}
$('#btn-moves-info').onclick = () => { sfx('click'); ls.set('redle:moveinfo', movesFull() ? '0' : '1'); drawMovesToggle(); };

// Precisión real con lo que hay en el campo, para que no sorprenda (Gravedad ×5/3; Trueno/Vendaval con lluvia o
// sol; Ventisca con granizo o nieve). null si no cambia.
function realAcc(move) {
  if (move.accuracy === true || move.category === 'Status' && move.target === 'self') return null;
  const w = battle.field.effectiveWeather(), why = [];
  let acc = move.accuracy;
  if (['thunder', 'hurricane'].includes(move.id) && w === 'raindance') { acc = 100; why.push('RainDance'); }
  else if (['thunder', 'hurricane'].includes(move.id) && w === 'sunnyday') { acc = 50; why.push('SunnyDay'); }
  if (move.id === 'blizzard' && ['hail', 'snow', 'snowscape'].includes(w)) { acc = 100; why.push('Hail'); }
  if (battle.field.pseudoWeather.gravity && acc < 100) { acc = Math.min(100, Math.floor(acc * 5 / 3)); why.push('Gravity'); }
  return acc !== move.accuracy ? {acc, why: why.at(-1)} : null;
}
// Un botón de ataque. `hintHtml`: la pista de eficacia (una en individuales; una por rival en dobles).
function moveButton(m, hintHtml, maxMove, realType) {
  const base = dex.moves.get(maxMove || m.id);
  // Con Galvanizado y compañía el ataque sale de otro tipo: el botón enseña el de verdad.
  const move = !maxMove && realType && realType !== base.type ? {...base, type: realType} : base;
  const cat0 = (move.isZ ? dex.moves.get(m.id) : move).category; // el movimiento Z es físico o especial según el ataque del que sale
  const cat = cat0 === 'Status' ? T.status : cat0 === 'Physical' ? T.physical : T.special;
  const power = move.isMax ? dex.moves.get(m.id).maxMove?.basePower : move.isZ ? dex.moves.get(m.id).zMove?.basePower : move.basePower; // potencia real del Maxiataque o del movimiento Z
  const real = realAcc(move);
  const accTxt = move.accuracy === true ? '' : real ? `${T.acc} <s>${move.accuracy}</s> <span class="acc-real">${real.acc}</span>` : `${T.acc} ${move.accuracy}`;
  const info = [cat, power && move.category !== 'Status' ? `${T.power} ${power}` : '', accTxt,
    move.priority ? `${T.priority} ${move.priority > 0 ? '+' : ''}${move.priority}` : '', move.flags?.contact ? T.contact : ''].filter(Boolean).join(' · ');
  const accTag = real ? `<span class="acc-tag" title="${T.accNote}">${itemIcon(FIELD_ICON[real.why])}${real.acc}%</span>` : '';
  // Descripción como en los juegos al elegir un ataque (los Maxiataques no tienen texto oficial).
  const desc = move.isMax ? (move.id === 'maxguard' ? T.maxGuardDesc : T.maxDesc(typeName(move.type))) : move.isZ ? T.zDesc(moveName(m.id)) : moveDesc(move.id);
  const b = el('button', `move t-${move.type.toLowerCase()}`,
    `<b>${m.id === 'recharge' ? T.recharge : moveName(move.id)}</b><span class="line">${typeBadge(move.type)}${accTag}<span>PP ${m.pp ?? '-'}/${m.maxpp ?? '-'}</span></span><span class="info">${info}</span>${desc ? `<span class="desc">${desc}</span>` : ''}${hintHtml}`);
  b.disabled = !!m.disabled || m.pp === 0;
  if (desc) b.title = desc;
  return b;
}

// Dobles: se elige para cada Pokémon y el turno sale al completar los dos.
let turnPicks = [];
// Huecos que tienen que decidir este turno.
function actingSlots(req) {
  const me = battle.p1.active;
  if (!req.forceSwitch) return [0, 1].filter(i => !me[i].fainted && !me[i].volatiles.commanding);
  const forced = [0, 1].filter(i => req.forceSwitch[i]);
  if (forced.some(i => battle.p1.slotConditions[i]?.revivalblessing)) return forced;
  return forced.slice(0, battle.p1.pokemon.filter(p => !p.fainted && !p.isActive).length); // sin banquillo para los dos, uno se queda vacío
}
function pickSlot(text, slots) {
  turnPicks.push(text);
  if (turnPicks.length < slots.length) return drawControls();
  const choice = [0, 1].map(i => turnPicks[slots.indexOf(i)] ?? 'pass').join(', ');
  turnPicks = [];
  choose(choice);
}
function drawDoubleControls() {
  drawMovesToggle();
  $('.forfeit-btn')?.remove();
  const req = battle.p1.activeRequest, moves = $('#moves'), switches = $('#switches');
  moves.innerHTML = switches.innerHTML = '';
  document.querySelector('.mon.acting')?.classList.remove('acting');
  if (!req || req.wait) return;
  const slots = actingSlots(req);
  if (turnPicks.length >= slots.length) turnPicks = [];
  const i = slots[turnPicks.length], me = battle.p1.active[i], ally = battle.p1.active[1 - i];
  const foes = battle.p2.active.filter(p => p && !p.fainted), allyIn = ally && !ally.fainted;
  const revive = !!(req.forceSwitch && battle.p1.slotConditions[i]?.revivalblessing);
  const chosen = turnPicks.filter(t => t.startsWith('switch')).map(t => +t.split(' ')[1] - 1);
  if (!req.forceSwitch) img(i ? 'p1b' : 'p1a').classList.add('acting');
  $('#prompt').textContent = revive ? T.revivePick : req.forceSwitch ? T.who : `${T.what(me.name)}${slots.length > 1 ? ` (${turnPicks.length + 1}/2)` : ''}`;
  switches.classList.toggle('revive', revive);
  if (!req.forceSwitch && lockOf(me)) moves.append(el('p', 'lock-note', T.choiceLocked(itemName(me.item), moveName(lockOf(me)))));
  const back = () => {
    if (!turnPicks.length) return;
    const b = el('button', 'linklike undo-btn', T.undo);
    b.onclick = () => { sfx('click'); turnPicks.pop(); drawControls(); };
    moves.append(b);
  };
  const r = req.active?.[i];
  if (!req.forceSwitch) {
    r.moves.forEach((m, j) => {
      const move = dex.moves.get(m.id), kind = m.target; // sin `target`: atado a un ataque, no se elige objetivo
      const damaging = kind && move.category !== 'Status' && kind !== 'self';
      const chips = damaging ? foes.map(f => { const x = typeMultiplier(me, f, m.id); return `<i class="${x > 1 ? 'good' : x < 1 ? 'bad' : ''}">${icon(f.species.name)}×${x}</i>`; }).join('') : '';
      const hurtsAlly = kind === 'allAdjacent' && allyIn && typeMultiplier(me, ally, m.id) !== 0;
      const b = moveButton(m, `${chips ? `<span class="vs-hints">${chips}</span>` : ''}${hurtsAlly ? `<span class="ally-warn">${T.hitsAlly}</span>` : ''}`);
      b.onclick = () => {
        sfx('click');
        const text = `move ${j + 1}`, aim = t => pickSlot(`${text} ${t}`, slots), allyLoc = -(2 - i), selfLoc = -(i + 1);
        if (kind === 'adjacentAlly') return allyIn ? aim(allyLoc) : pickSlot(text, slots);
        if (kind === 'adjacentAllyOrSelf') return aim(allyIn ? allyLoc : selfLoc);
        if (!['normal', 'any', 'adjacentFoe'].includes(kind)) return pickSlot(text, slots);
        const friendly = allyIn && kind !== 'adjacentFoe' && (move.category === 'Status' || move.id === 'pollenpuff');
        if (foes.length === 1 && !friendly) return aim(battle.p2.active.indexOf(foes[0]) + 1);
        drawTargets(m, foes, friendly ? ally : null, aim, allyLoc, me);
      };
      moves.append(b);
    });
  }
  back();
  const trapped = !req.forceSwitch && r.trapped;
  battle.p1.pokemon.forEach((p, n) => {
    const b = el('button', 'sw' + (p.isActive ? ' active' : '') + (p.fainted ? (revive ? ' revivable' : ' out') : ''),
      `${icon(p.species.name)}<span>${p.name}</span><i style="--hp:${Math.round(100 * p.hp / p.maxhp)}%"></i>${revive && p.fainted ? `<em>${T.reviveTag}</em>` : ''}`);
    b.disabled = revive ? !p.fainted : p.fainted || p.isActive || trapped || chosen.includes(n);
    b.title = `${p.name} · ${p.hp}/${p.maxhp} · ${p.moveSlots.map(m => moveName(m.id)).join(', ')}`;
    b.onclick = () => { sfx('click'); pickSlot(`switch ${n + 1}`, slots); };
    switches.append(b);
  });
  if (!REPLAY) {
    const f = el('button', 'forfeit-btn', T.forfeit);
    f.onclick = () => { if (confirm(T.forfeitConfirm)) { turnPicks = []; choose('forfeit'); } };
    switches.after(f);
  }
}
// ¿A quién? Un botón por objetivo, con su vida y lo eficaz que será.
function drawTargets(m, foes, ally, aim, allyLoc, me) {
  const moves = $('#moves'), switches = $('#switches');
  moves.innerHTML = switches.innerHTML = '';
  $('#prompt').innerHTML = T.pickTarget(moveName(m.id));
  const target = (p, loc, cls) => {
    const x = typeMultiplier(me, p, m.id), pct = Math.ceil(100 * p.hp / p.maxhp);
    const hint = x === null ? '' : x === 0 ? T.noEffect : x > 1 ? T.superEff : x < 1 ? T.notVery : '';
    const b = el('button', `target ${cls}`, `${icon(p.species.name)}<span><b>${p.name}</b><i style="--hp:${pct}%"></i></span><small>${pct}%</small>${hint ? `<em class="${x > 1 ? 'good' : 'bad'}">${hint}</em>` : ''}`);
    b.onclick = () => { sfx('click'); aim(loc); };
    moves.append(b);
  };
  for (const f of foes) target(f, battle.p2.active.indexOf(f) + 1, 'foe');
  if (ally) target(ally, allyLoc, 'ally');
  const b = el('button', 'linklike undo-btn', T.undo);
  b.onclick = () => { sfx('click'); drawControls(); };
  moves.append(b);
}

function drawControls() {
  if (!$('#speed-panel').hidden) drawSpeedPanel(); // cada turno, las velocidades al día
  if (DOUBLE) return drawDoubleControls();
  drawMovesToggle();
  $('.forfeit-btn')?.remove();
  const req = battle.p1.activeRequest;
  const moves = $('#moves'), switches = $('#switches');
  moves.innerHTML = switches.innerHTML = '';
  if (!req || req.wait) return;
  const me = battle.p1.active[0], foe = battle.p2.active[0];
  // Revival Blessing (Bendición): hay que elegir a un Pokémon debilitado para revivirlo.
  const revive = !!(req.forceSwitch && battle.p1.slotConditions[0]?.revivalblessing); // booleano: toggle(x, undefined) alterna la clase
  $('#prompt').textContent = revive ? T.revivePick : req.forceSwitch ? T.who : T.what(me.name);
  switches.classList.toggle('revive', revive);
  const r = req.active?.[0];
  if (!req.forceSwitch && lockOf(me)) moves.append(el('p', 'lock-note', T.choiceLocked(itemName(me.item), moveName(lockOf(me)))));
  if (!req.forceSwitch) {
    const avail = GIMMICK_BTN.filter(([flag]) => r[flag]);
    if (gimmickOn && !avail.some(([, g]) => g === gimmickOn)) gimmickOn = '';
    if (avail.length) {
      const row = el('div', 'gimmicks');
      for (const [, g, cls] of avail) {
        const label = g === 'terastallize' ? `${T.teraBtn} <span class="type t-${me.teraType.toLowerCase()}">${typeName(me.teraType)}</span>`
          : g === 'mega' ? T.megaBtn : g === 'zmove' ? T.zBtn : r.maxMoves?.gigantamax ? T.gmaxBtn : T.dmaxBtn;
        const gb = el('button', `gimmick ${cls}${gimmickOn === g ? ' on' : ''}`, label);
        gb.onclick = () => { gimmickOn = gimmickOn === g ? '' : g; sfx('click'); drawControls(); };
        row.append(gb);
      }
      moves.append(row);
    }
  }
  // Con Dinamax (activo o a punto de usarse) los botones muestran los Maxiataques.
  const maxMode = !req.forceSwitch && (me.volatiles.dynamax || gimmickOn === 'dynamax');
  if (!req.forceSwitch) {
    req.active[0].moves.forEach((m, i) => {
      const mult = typeMultiplier(me, foe, m.id);
      const hint = mult === null ? '' : mult === 0 ? T.noEffect : mult > 1 ? T.superEff : mult < 1 ? T.notVery : '';
      const type = moveType(me, m.id), retyped = type !== dex.moves.get(m.id).type && dex.moves.get(m.id).category !== 'Status';
      const zMode = gimmickOn === 'zmove', z = zMode ? r.canZMove?.[i]?.move : '';
      const max = maxMode && r.maxMoves?.maxMoves?.[i] ? (retyped ? battle.actions.MAX_MOVES[type] : r.maxMoves.maxMoves[i].move) : z || '';
      const b = moveButton(m, hint ? `<em class="${mult > 1 ? 'good' : 'bad'}">${hint}</em>` : '', max, type);
      if (zMode && !z) b.disabled = true;
      b.onclick = () => choose(`move ${i + 1}${gimmickOn ? ' ' + gimmickOn : ''}`);
      moves.append(b);
    });
  }
  const trapped = !req.forceSwitch && req.active[0].trapped;
  battle.p1.pokemon.forEach((p, i) => {
    const b = el('button', 'sw' + (p.isActive ? ' active' : '') + (p.fainted ? (revive ? ' revivable' : ' out') : ''),
      `${icon(p.species.name)}<span>${p.name}</span><i style="--hp:${Math.round(100 * p.hp / p.maxhp)}%"></i>${revive && p.fainted ? `<em>${T.reviveTag}</em>` : ''}`);
    b.disabled = revive ? !p.fainted : p.fainted || p.isActive || trapped;
    b.title = `${p.name} · ${p.hp}/${p.maxhp} · ${p.moveSlots.map(m => moveName(m.id)).join(', ')}`;
    b.onclick = () => choose(`switch ${i + 1}`);
    switches.append(b);
  });
  // Rendirse: cuenta como derrota y deja practicar con el mismo equipo enseguida.
  if (!REPLAY) {
    const f = el('button', 'forfeit-btn', T.forfeit);
    f.onclick = () => { if (confirm(T.forfeitConfirm)) choose('forfeit'); };
    switches.after(f);
  }
}

// Muñeco del Sustituto del juego del rival (RSE, HGSS/Platino o NB; la Liga y Leon, el de NB).
const SUB_SPRITES = {gen3: ['gen3', 64], gen4: ['gen4', 80]};
function subSprite(back) {
  const [dir, w] = SUB_SPRITES[LIGA ? '' : STAGE.era] || ['gen5', 96];
  return {url: `${SD}sprites/substitutes/${dir}${back ? '-back' : ''}/substitute.png`, w};
}
async function swapSprite(side, animate) {
  const im = img(side);
  if (animate) { sfx('switch'); im.classList.add('swap'); await wait(180); }
  drawHud(side);
  if (animate) { await wait(220); im.classList.remove('swap'); }
}
function shield(side) {
  const im = img(side), c = center(im), r = im.getBoundingClientRect();
  const el2 = el('div', 'shield');
  const size = Math.max(r.width, r.height) * 1.15;
  el2.style.cssText = `left:${c.x - size / 2}px;top:${c.y - size / 2}px;width:${size}px;height:${size}px`;
  $('.arena').append(el2);
  sfx('item');
  setTimeout(() => el2.remove(), 1000 / speed);
}

// Tu marcador abre la pestaña "Tu equipo" (estadísticas, cambios de características, objeto y PP).
document.querySelectorAll('.hud.me').forEach(h => { h.onclick = () => { $('.tabs button[data-tab=team-panel]').click(); $('.tabs').scrollIntoView({behavior: 'smooth', block: 'start'}); }; });

// Ficha del rival: solo lo que se ha visto en combate.
document.querySelectorAll('.hud.foe').forEach(h => { h.onclick = () => foeCard(view[h.classList.contains('b') ? 'p2b' : POS[POS.length / 2]]); });
function foeCard(v) {
  if (!v.species) return;
  const sp = dex.species.get(v.species), seen = seenOf(v.name);
  $('#foe-body').innerHTML = `
    <div class="foe-card"><img src="${spriteOf(v.species).url}" alt=""><div>
      <b>${v.name}</b> · ${T.level}${v.level}<div class="types">${sp.types.map(typeBadge).join('')}</div>
      <div>${T.hpLeft}: ${Math.ceil(100 * v.hp / v.maxhp)}%</div>
      ${seen.ability ? `<div>${abilityTip(seen.ability)}</div>` : ''}${seen.item ? `<div>${itemTip(seen.item)}</div>` : ''}
    </div></div>
    <p><b>${T.revealed}:</b> ${[...seen.moves].map(m => moveName(m)).join(', ') || T.none}</p>
    <div class="icons">${faintedMarks('p2', B.team).map((o, i) => icon(B.team[i].species, o ? 'out' : view.seen[B.team[i].name || B.team[i].species] ? '' : 'unseen')).join('')}</div>`;
  $('#dlg-foe').showModal();
}

// ---------- final, Liga y estadísticas ----------
const ballBtn = (txt, fn, cls = 'ballbtn') => { const b = el('button', cls, `<span class="ball" aria-hidden="true"></span><span class="txt">${txt}</span>`); b.onclick = fn; return b; };

// Al acabar el día (rival o Liga completa) se apuntan las estadísticas una sola vez.
function closeDay(won, reached) {
  const d = day();
  // Contra un rival, `finish` ya apunta el resultado en el día (es el mismo registro): por eso la marca aparte.
  if (LIGA ? d.result : d.closed) return;
  d.closed = true;
  d.result = won ? 'win' : 'loss';
  if (LIGA) d.reached = reached;
  if (PRACTICE || REPLAY) return;
  const s = store.stats;
  s.played++;
  if (won) { s.wins++; s.streak = s.last === YESTERDAY ? s.streak + 1 : 1; s.best = Math.max(s.best, s.streak); s.last = TODAY; }
  else s.streak = 0;
  if (LIGA) s.bestRound = Math.max(s.bestRound || 0, reached);
  d.dexNew = dexNewToday(won);
  save();
  // Ganar el reto del día cuenta también como victoria contra ese campeón (su medalla en la tarjeta de entrenador).
  // El modo Normal no tiene medalla propia (la del reto, la Chapa Dorada, es de Difícil): sí la del campeón.
  if (won) { if (MODE !== NORMAL.id) award(CHAMP || MODE); if (IS_RETO) award(RETO_BOSS); if (!LIGA) awardFeats(d, attempt()); if (SEASON) award(`season:${SEASON.id}:${TODAY.slice(0, 4)}`); }
  bumpStreak();
  sendResult(myResult());
  backup();
  if (IS_RETO) unlockTabs();
}
// Terminado el reto del día, fuera candados (sin recargar la página).
function unlockTabs() {
  document.querySelectorAll('.boss-tab.locked').forEach(a => {
    a.classList.remove('locked');
    a.querySelector('i').innerHTML = markOf(new URL(a.href).searchParams.get('vs'));
  });
  $('#sunday-banner').classList.remove('locked');
}
// El siguiente rival que te queda hoy (en el orden de las pestañas), para seguir jugando al acabar.
const nextExtra = () => tabs.find(t => t.id !== MODE && !isReto(t.id) &&(t.id !== DOUBLES.id || SUNDAY) && !readJSON(keyOf(t.id)).days?.[TODAY]?.closed);
function moreBtn() {
  const t = nextExtra();
  if (!t || PRACTICE || REPLAY) return null;
  return ballBtn(IS_RETO ? `${T.moreChamps}<small>${T.moreChampsNote(t.name)}</small>` : T.nextChamp(t.name), () => { location.href = `?vs=${t.id}`; }, 'ballbtn more');
}
// Resultado de hoy tal y como se envía (y se compara para el puesto del día).
const myResult = () => {
  const d = day();
  // Liga: si eres Campeón, se guarda la repetición del combate contra el Campeón (ronda 5), la más espectacular.
  const champ = d.rounds?.[LEAGUE.rounds - 1];
  return LIGA ? {day: TODAY, mode: MODE, won: d.result === 'win', turns: null, reached: d.reached, kos: null,
      replay: d.result === 'win' && champ ? encodeReplay({m: MODE, d: DATE, r: LEAGUE.rounds - 1, p: champ.picks, c: champ.choices, ...(champ.luck ? {l: champ.luck} : {})}) : null}
    : {day: TODAY, mode: MODE, won: d.result === 'win', turns: d.turns, reached: null, kos: d.red.filter(a => !a).length, tries: attempt(),
      // Si ganas, tu repetición queda para que otros vean cómo se hizo (solo tras jugar su intento).
      replay: d.result === 'win' ? encodeReplay({m: MODE, d: DATE, r: 0, a: attempt(), p: d.picks, c: d.choices, ...(d.luck ? {l: d.luck} : {})}) : null};
};

function finish(animate) {
  const r = rec();
  lowHpAlarm(false);
  $('.tabs button[data-tab=controls]').click();
  $('#moves').innerHTML = $('#switches').innerHTML = '';
  if (REPLAY) return replayEnd();
  const won = battle.winner === 'Tú';
  if (!r.result) {
    r.result = won ? 'win' : 'loss';
    r.turns = battle.turn;
    r.mine = battle.p1.pokemon.map(p => (p.fainted ? 0 : p.hp / p.maxhp));
    r.red = battle.p2.pokemon.map(p => (p.fainted ? 0 : 1));
    const mvp = mvpOf(summary());
    if (mvp && (mvp.kos || mvp.dmg >= 1)) r.mvp = mvp.species;
    save();
  }
  // Liga: si gana y quedan rivales, a por el siguiente (el equipo se cura entre combates).
  if (LIGA && r.result === 'win' && round() < LEAGUE.rounds - 1) {
    if (animate) jingle('win');
    $('#prompt').textContent = T.won;
    const next = LINEUP[round() + 1];
    $('#moves').append(ballBtn(T.nextRival(BOSSES[next].name), () => {
      day().round++;
      save();
      resetView();
      setOpponent(next);
      renderDraft();
      window.scrollTo({top: 0, behavior: 'smooth'});
    }));
    return;
  }
  const left = maxTries() - attempt();
  if (!LIGA && r.result === 'loss' && left > 0) {
    if (animate) jingle('lose'); else playMusic(null);
    $('#prompt').textContent = T.triesLeft(left);
    $('#moves').append(ballBtn(T.tryAgain(attempt() + 1, maxTries()), retry), ballBtn('▶ ' + T.replay, watchReplay, 'ballbtn alt'));
    // Tras el primer intento del reto ya se puede ir a por otros campeones (los intentos que quedan siguen ahí).
    if (IS_RETO && !PRACTICE && !REPLAY) { unlockTabs(); const more = moreBtn(); if (more) $('#moves').append(more); }
    return;
  }
  if (!LIGA && r.result === 'loss' && !r.closed) keepBestTry(r);
  closeDay(r.result === 'win', LIGA ? (r.result === 'win' ? LEAGUE.rounds : round()) : 0);
  if (animate) jingle(r.result === 'win' ? 'win' : 'lose');
  else playMusic(null);
  $('#prompt').textContent = LIGA ? (day().result === 'win' ? T.leagueWon : T.leagueLost(round() + 1)) : r.result === 'win' ? T.won : T.lost;
  const more = moreBtn();
  if (more) $('#moves').append(more);
  $('#moves').append(ballBtn(T.seeResult, showResult),
    ballBtn('▶ ' + T.replay, watchReplay, 'ballbtn alt'), ...practiceOptions().map(([txt, fn]) => ballBtn(txt, fn, 'ballbtn alt')));
  if (animate) {
    const hallOfFame = r.result === 'win' && day().result === 'win' && !PRACTICE;
    resultTimer = setTimeout(hallOfFame ? () => fameScene().then(showResult) : showResult, 2500);
  }
}

// ---------- Salón de la Fama y Pokédex ----------
// Salen del historial guardado: el equipo de cada día se puede recalcular, así que no hace falta guardar nada más
// (y funcionan con las victorias de antes de que existieran).
function playedDays() {
  const out = [];
  for (const id of MODES) for (const [date, d] of Object.entries(readJSON(keyOf(id)).days || {})) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !(d.result || d.started || d.rounds?.length)) continue;
    const pool = poolOf(id, date); // en el reto, los 6 que elegiste de los 8
    out.push({id, date, d, won: d.result === 'win', team: (pool.length > PICK.pick && d.picks?.length === PICK.pick ? d.picks.map(i => pool[i]) : pool).map(s => s.species)});
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
const fameRival = ({id, date}) => (id === 'liga' ? T.league : isReto(id) ? `${T.retoTab} (${T.retoMode[id]}) · ${BOSSES[retoBoss(date)].name}` : BOSSES[champOf(id)]?.name || duoOf(date).name);
const fameFaces = ({id, date}) => (id === 'liga' ? `<span class="liga-icon">${itemIcon('Master Ball')}</span>`
  : (champOf(id) ? [champOf(id)] : isReto(id) ? [retoBoss(date)] : duoOf(date).trainers).map(t => `<img src="${trainerImg(t)}" alt="" width="40" height="40">`).join(''));
const fameLink = ({id, date, d}) => {
  const liga = id === 'liga', r = liga ? d.rounds?.[LEAGUE.rounds - 1] : d;
  if (!r?.choices?.length) return '';
  const hash = encodeReplay({m: id, d: date, r: liga ? LEAGUE.rounds - 1 : 0, ...(d.attempt > 1 ? {a: d.attempt} : {}), p: r.picks, c: r.choices, ...(r.luck ? {l: r.luck} : {})});
  return `<a class="watch" href="?vs=${id}#r=${hash}" target="_blank" rel="noopener">▶ ${T.watch}</a>`;
};
function drawFame() {
  const wins = playedDays().filter(e => e.won), fmt = d => new Date(d + 'T12:00:00').toLocaleDateString(LANG, {day: 'numeric', month: 'short', year: 'numeric'});
  $('#fame-list').innerHTML = !wins.length ? `<p class="wins-empty">${T.fameEmpty}</p>` : wins.map((e, i) => `<section class="fame-entry">
      <div class="fame-who"><span class="duo-faces">${fameFaces(e)}</span><div><b>${T.fameEntry(i + 1)}</b><small>${fameRival(e)} · ${fmt(e.date)}${e.d.turns ? ` · ${T.topTurns(e.d.turns)}` : ''}</small></div>${fameLink(e)}</div>
      <div class="icons">${e.team.map(s => icon(s)).join('')}</div></section>`).reverse().join('');
}
// Como al llegar a la cima en los juegos: tu equipo pasa uno a uno entre destellos y queda inscrito. Un toque lo salta.
function fameScene() {
  const box = $('#fame'), big = $('.fame-mon'), plate = $('.fame-plate'), row = $('.fame-row'), end = $('.fame-end'), sets = team();
  const url = s => Sprites.getPokemon(s, {gen: 'ani'}).url;
  for (const set of sets) new Image().src = url(set.species);
  return new Promise(async done => {
    let skip = matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.onclick = () => { skip = true; };
    row.innerHTML = '';
    end.hidden = true;
    big.hidden = plate.hidden = false;
    box.classList.remove('flash');
    $('.fame-title').textContent = T.fameTitle;
    box.hidden = false;
    for (const set of sets) {
      if (!skip) {
        big.src = url(set.species);
        plate.innerHTML = `<b>${set.name || set.species}</b><small>${T.level}${set.level}</small>`;
        for (const e of [big, plate]) { e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
        box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
        sfx('item');
        cry(cryId(set.species));
        await sleep(1000); // sin prisas: es el momento de gloria
      }
      row.append(el('img', 'fame-small', null));
      row.lastChild.src = url(set.species);
      row.lastChild.alt = set.species;
    }
    big.hidden = plate.hidden = true;
    end.hidden = false;
    $('.fame-end p').innerHTML = `${T.fameWelcome(esc(ls.get('redle:nick') || T.anon))}<br><small>${T.fameEntry(playedDays().filter(e => e.won).length)} · ${B.name}</small>`;
    $('.fame-end button').textContent = T.fameContinue;
    $('.fame-end button').onclick = e => { e.stopPropagation(); box.hidden = true; done(); };
  });
}

// Lo que este reto añade a la Pokédex: si ganas, los que pasan a color; si pierdes, los que ves por primera vez.
function dexNewToday(won) {
  const base = s => dex.species.get(s).baseSpecies;
  const before = playedDays().filter(e => !(e.id === MODE && e.date === TODAY) && (e.won || !won));
  const known = new Set(before.flatMap(e => e.team.map(base)));
  return [...new Set((PICKING && won ? team() : POOL).map(s => base(s.species)))].filter(s => !known.has(s));
}
function drawDexNew(d) {
  const box = $('#dex-new'), list = d?.closed || d?.result ? d.dexNew || [] : [];
  box.hidden = !list.length || !!PRACTICE;
  if (box.hidden) return;
  box.innerHTML = `<button class="linklike">${(d.result === 'win' ? T.dexNewWon : T.dexNewSeen)(list.length)} →</button><div class="icons">${list.map(s => `<span class="dex-new-mon">${icon(s)}<em>${T.dexNewTag}</em></span>`).join('')}</div>`;
  box.querySelector('button').onclick = () => {
    const first = pokedexList().find(p => p.name === list[0]);
    if (first) { dexRegion = first.gen; dexPick = first.name; }
    sfx('click'); drawDex(); $('#dlg-dex').showModal();
  };
}

let dexRegion = 1, dexPick = '';
function drawDex() {
  const days = playedDays(), wins = new Map(), mvps = new Map(), seen = new Set(), base = s => dex.species.get(s).baseSpecies;
  for (const e of days) {
    for (const s of e.team) { seen.add(base(s)); if (e.won) wins.set(base(s), (wins.get(base(s)) || 0) + 1); }
    if (e.d.mvp) mvps.set(base(e.d.mvp), (mvps.get(base(e.d.mvp)) || 0) + 1);
  }
  const all = pokedexList(), inRegion = all.filter(p => p.gen === dexRegion), pick = all.find(p => p.name === dexPick);
  $('#dex-count').textContent = T.dexCount(all.filter(p => wins.has(p.name)).length, all.filter(p => seen.has(p.name)).length, all.length);
  $('#dex-tabs').innerHTML = T.regions.map((r, i) => `<button class="${i + 1 === dexRegion ? 'on' : ''}" data-r="${i + 1}">${r}</button>`).join('');
  $('#dex-tabs').querySelectorAll('button').forEach(b => { b.onclick = () => { sfx('click'); dexRegion = +b.dataset.r; drawDex(); }; });
  const known = pick && seen.has(pick.name), times = pick && wins.get(pick.name);
  $('#dex-card').innerHTML = !pick ? `<p>${T.dexHint}</p>` : `<img class="${known ? '' : 'shadow'}" src="${Sprites.getPokemon(pick.name, {gen: 'ani'}).url}" alt="">
    <div><small>N.º ${String(pick.num).padStart(4, '0')}</small><b>${known ? pick.name : '???'}</b>
      <div class="types">${known ? dex.species.get(pick.name).types.map(typeBadge).join('') : ''}</div>
      <p>${!known ? T.dexUnknown : times ? T.dexWon(times) + (mvps.get(pick.name) ? ` ${T.dexMvp(mvps.get(pick.name))}` : '') : T.dexSeen}</p></div>`;
  $('#dex-grid').innerHTML = inRegion.map(p => `<button class="dx${wins.has(p.name) ? ' won' : seen.has(p.name) ? ' seen' : ''}${p.name === dexPick ? ' on' : ''}" data-n="${p.name}" aria-label="${seen.has(p.name) ? p.name : '???'}">${icon(p.name)}</button>`).join('');
  $('#dex-grid').querySelectorAll('button').forEach(b => { b.onclick = () => { sfx('click'); dexPick = b.dataset.n; drawDex(); }; });
}

// Si pierdes todos los intentos, cuenta el mejor y no el último: el que más Pokémon rivales debilitó y, si empatan,
// el que más aguantó (el mismo orden que la clasificación del día). Los intentos de antes del 12-11 solo guardaban
// turnos y K.O., así que de esos se rehacen las Poké Balls del rival.
function keepBestTry(d) {
  let best = null;
  (d.tries || []).forEach((t, i) => {
    const b = best || {kos: d.red.filter(a => !a).length, turns: d.turns};
    if (t.kos > b.kos || t.kos === b.kos && t.turns > b.turns) best = {...t, n: i + 1};
  });
  if (!best) return;
  d.bestTry = best.n;
  d.turns = best.turns;
  d.red = best.red || d.red.map((_, i) => (i < best.kos ? 0 : 1));
  d.mine = best.mine || d.mine.map(() => 0); // perder es quedarse sin Pokémon
  if (best.mvp) d.mvp = best.mvp; else delete d.mvp;
}

// Otro intento: se guarda el anterior y se vuelve a la pantalla de equipo (se puede elegir otro líder).
function retry() {
  const d = day();
  (d.tries ||= []).push({turns: d.turns, kos: d.red.filter(a => !a).length, mine: d.mine, red: d.red, mvp: d.mvp});
  for (const k of ['result', 'turns', 'mine', 'red', 'mvp', 'started', 'bestTry', 'luck']) delete d[k];
  d.choices = [];
  d.attempt = (d.attempt || 1) + 1;
  save();
  sfx('switch');
  resetView();
  renderDraft();
  window.scrollTo({top: 0, behavior: 'smooth'});
}

// Qué práctica se ofrece al acabar: el mismo equipo siempre; uno aleatorio solo si ya ganaste el reto de hoy.
function practiceOptions() {
  if (REPLAY) return [];
  if (ARCHIVE) return [[T.archiveAgain, () => goArchive(ARCHIVE, DUEL && DUEL_RAW)], [T.archiveOther, openArchive]];
  if (REMATCH) return [[T.rematchAgain, goRematch]];
  const won = (PRACTICE ? dailyResult : store.days[TODAY]?.result) === 'win';
  const opts = [[T.retrySame, () => goPractice(TEAM)]];
  // Liga perdida más allá de la primera ronda: lo primero, reintentar solo ese combate (sin volver a ganar a los anteriores).
  const fell = LIGA && (PRACTICE ? day() : store.days[TODAY])?.result === 'loss' ? round() : 0;
  if (fell > 0) opts.unshift([T.retryRound(BOSSES[LINEUP[fell]].name), () => goPractice(TEAM, fell), T.retryRoundNote]);
  if (won) opts.push([PRACTICE ? T.newRandom : T.practiceRandom, () => goPractice(rand())]);
  return opts;
}

// Vuelve a reproducir el último combate entero con animaciones (es determinista).
let resultTimer;
async function watchReplay() {
  if (busy) return;
  clearTimeout(resultTimer); // que no salte el resultado encima de la repetición
  $('#dlg-stats').close();
  resetView();
  battle = replay(battleKey(), team(), rec().choices, OPP, RULE, rec().luck);
  watching = true; paused = false; replayTurn = 0;
  drawReplayBar();
  playBattleMusic();
  window.scrollTo({top: 0, behavior: 'smooth'});
  await consume(true);
}

// Fin de una repetición compartida: invitar a jugar el reto de hoy.
function replayEnd() {
  $('#prompt').textContent = '';
  $('#moves').replaceChildren(ballBtn(T.playToday, goToday));
}

// Enlace que reproduce este combate en cualquier navegador.
function replayLink() {
  const r = rec();
  const hash = encodeReplay({m: MODE, d: DATE, r: round(), ...(attempt() > 1 ? {a: attempt()} : {}), p: r.picks, c: r.choices, ...(r.luck ? {l: r.luck} : {})});
  return `${location.origin}${location.pathname}?vs=${MODE}#r=${hash}`;
}

// Resumen del combate a partir del log: daño hecho, K.O. y daño recibido por cada uno de tus Pokémon.
function summary() {
  // Por mote (el del set), no por especie: Palafin-Hero, Minior-Meteor o una Mega cambian de especie al volver a salir.
  const stats = new Map(team().map(s => [s.name || s.species, {species: s.species, dmg: 0, kos: 0, taken: 0}]));
  const hp = {}, active = {};
  let attacker = null;
  const lines = battle.log;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (line.startsWith('|split|')) { line = lines[i + 1]; i += 2; }
    const [, cmd, a = '', b = '', c = ''] = line.split('|');
    const pos = a.slice(0, 3), side = a.slice(0, 2); // hueco del campo: p1a, p1b… (en individuales, siempre el a)
    if (cmd === 'switch' || cmd === 'drag') { active[pos] = parseId(a).name; const [h, m] = c.split(' ')[0].split('/').map(Number); hp[pos] = [h, m]; }
    else if (cmd === 'move') attacker = pos;
    else if (cmd === '-damage' || cmd === '-heal') {
      const [h, m] = b.split(' ')[0].split('/').map(Number), [prev, max] = hp[pos] || [h, m];
      const lost = Math.max(0, prev - h) / (m || max) * 100;
      hp[pos] = [b.includes('fnt') ? 0 : h, m || max];
      if (cmd !== '-damage' || c.includes('[from]')) continue;
      const hitter = stats.get(active[attacker]), target = stats.get(active[pos]);
      if (side === 'p2' && attacker?.startsWith('p1') && hitter) hitter.dmg += lost;
      if (side === 'p1' && target) target.taken += lost;
    } else if (cmd === 'faint' && side === 'p2' && attacker?.startsWith('p1') && stats.get(active[attacker])) stats.get(active[attacker]).kos++;
  }
  return [...stats.values()];
}

const triesTag = () => (maxTries() > 1 ? ` ${day().result === 'win' ? attempt() : 'X'}/${maxTries()}` : '');
const mvpOf = rows => rows.reduce((m, r) => (r.kos * 1000 + r.dmg > m.kos * 1000 + m.dmg ? r : m), rows[0]);

function shareText() {
  const d = day(), url = `${location.origin}${location.pathname}?vs=${MODE}`;
  if (LIGA) {
    const marks = LINEUP.map((_, i) => d.rounds[i]?.result === 'win' ? '✅' : d.rounds[i]?.result === 'loss' ? '❌' : '⬜').join('');
    return `Redle ${T.league} #${DAY} 🏟️\n${T.leagueShare(d.reached)}\n${marks}\n${LINEUP.map(id => BOSSES[id].name).join(' · ')}\n${globalLine()}${streakLine()}${url}\n${DISCORD_LINE}`;
  }
  const mine = d.mine.map(f => (f === 0 ? '🟥' : f < 0.5 ? '🟨' : '🟩')).join('');
  const red = d.red.map(a => (a ? '🔴' : '⚫')).join('');
  const left = d.red.filter(Boolean).length;
  const head = d.result === 'win' ? T.shareWin(d.turns) : `${T.shareLoss(d.turns)} · ${T.shareLeft(left)}${d.bestTry ? ` (${T.bestTry(d.bestTry)})` : ''}`;
  return `Redle #${DAY}${IS_RETO ? ` ⭐ ${T.retoTab} (${T.retoMode[MODE]})` : CHAMP ? ` (${T.retoMode[CHAMP_NORMAL ? NORMAL.id : RETO.id]})` : ''} ${STAGE.emoji} vs ${B.name}${triesTag()}\n${head}\n${T.you}: ${mine}\n${T.red}: ${red}\n${d.mvp && !IS_RETO ? `${T.mvp}: ${d.mvp}\n` : ''}${d.bestTry ? '' : luckLine()}${globalLine()}${streakLine()}${url}\n${DISCORD_LINE}`;
}
// La suerte del combate en una línea (solo con el combate cargado en esta visita, que es de donde sale).
const luckLine = () => (battle?.ended ? T.luckShare[luckReport().verdict] + '\n' : '');
// Cada resultado compartido invita también a la comunidad.
const DISCORD_LINE = '💬 discord.gg/QF42NCg83v';
let todayWinPct = null; // % del día que ganó, para picar a quien lo lea
const globalLine = () => todayWinPct === null ? '' : T.shareGlobal(todayWinPct, LIGA) + '\n';
const streakLine = () => { const s = playStreak(); return s.n > 1 ? T.shareStreak(s.n) + '\n' : ''; };

// Racha de días seguidos jugando (cualquier modo). Con esta dificultad, la racha de victorias casi nunca pasa de 1.
const playStreak = () => {
  const s = readJSON('redle:streak');
  return s.last === TODAY || s.last === YESTERDAY ? {n: s.n || 0, best: s.best || 0} : {n: 0, best: s.best || 0};
};
function bumpStreak() {
  const s = readJSON('redle:streak');
  if (s.last === TODAY) return;
  s.n = s.last === YESTERDAY ? (s.n || 0) + 1 : 1;
  s.best = Math.max(s.best || 0, s.n);
  s.last = TODAY;
  ls.set('redle:streak', JSON.stringify(s));
  for (const [n] of STREAK_MEDALS) if (s.n >= n) award('streak' + n);
}

// Al acabar, un motivo para volver: quién te espera mañana en el reto, tu racha de días y tu Pokédex.
function drawTomorrow(done) {
  const box = $('#tomorrow');
  box.hidden = !done || !!PRACTICE || !!REPLAY;
  if (box.hidden) return;
  const next = new Date(Date.parse(TODAY + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  const boss = retoOpen(next) ? retoBoss(next) : null, streak = playStreak().n, p = dexProgress();
  // El primer día de un entrenador nuevo, dejar claro que esto es diario (4 de cada 5 no volvían).
  const first = new Set(playedDays().map(e => e.date)).size <= 1;
  box.classList.toggle('first', first);
  box.innerHTML = `${first ? `<p class="tm-first">${T.firstDay}</p>` : ''}${boss ? `<div class="tm-who"><img src="${trainerImg(boss)}" alt="" width="64" height="64"><span><small>${T.tomorrowLabel}</small><b>${T.tomorrowReto(BOSSES[boss].name)}</b>${doublesOpen(next) ? `<em>${T.tomorrowDoubles}</em>` : ''}</span></div>` : ''}
    <div class="tm-stats"><span>🔥 <b>${streak}</b> ${T.tomorrowStreak(streak)}</span><span>${itemIcon('Poke Ball')} <b>${p.won}/${p.total}</b> ${T.tomorrowDex}</span></div>
    <div class="push-slot"></div>`;
  drawPush();
}

// ---------- avisos de Pelipper ----------
// Una tarjeta para pedirlos (al acabar el reto y en el Correo de Pelipper) o, si ya están, a qué hora llegan.
const hourLabel = h => new Date(2000, 0, 1, h).toLocaleTimeString(LANG, {hour: '2-digit', minute: '2-digit'});
function drawPush() {
  const on = pushIsOn();
  document.querySelectorAll('.push-slot').forEach(slot => {
    slot.innerHTML = on ? `<p class="push-on">${T.pushOnLine(hourLabel(pushHour()))}</p>`
      : `<button class="mail-card push-card" type="button"><span class="mail-mon" aria-hidden="true">${icon('Pelipper')}<i>🔔</i></span><span class="mail-txt"><b>${T.pushAsk}</b><small>${T.pushAskSub}</small></span><span class="mail-btn">${T.pushBtn}</span></button>`;
    slot.querySelector('.push-card')?.addEventListener('click', () => turnPush(true));
  });
  $('#btn-push').textContent = on ? T.pushTurnOff : T.pushTurnOn;
  $('#push-hour').value = String(pushHour());
  const note = !pushSupported() ? (isIOS() ? T.pushIOS : T.pushNo) : Notification.permission === 'denied' ? T.pushDenied : '';
  $('#push-note').hidden = !note;
  $('#push-note').textContent = note;
}
async function turnPush(on, hour) {
  sfx('click');
  if (!on) { await pushOff(); drawPush(); return; }
  if (!pushSupported()) return toast(isIOS() ? T.pushIOS : T.pushNo);
  const r = await pushOn(LANG, hour);
  if (r === 'on') { toast(`${icon('Pelipper')} ${T.pushDone(hourLabel(pushHour()))}`); cry('pelipper'); }
  else toast(r === 'denied' ? T.pushDenied : T.pushError);
  drawPush();
}
$('#push-hour').innerHTML = PUSH_HOURS.map(h => `<option value="${h}">${hourLabel(h)}</option>`).join('');
$('#push-hour').setAttribute('aria-label', T.pushHourAria);
$('#push-hour').onchange = () => {
  const h = +$('#push-hour').value;
  if (pushIsOn()) turnPush(true, h);
  else ls.set('redle:push-hour', String(h));
};
$('#btn-push').onclick = () => turnPush(!pushIsOn(), pushHour());
function dexProgress() {
  const base = s => dex.species.get(s).baseSpecies, won = new Set(playedDays().filter(e => e.won).flatMap(e => e.team.map(base)));
  const all = pokedexList();
  return {won: all.filter(p => won.has(p.name)).length, total: all.length};
}

// Informe de suerte del combate, a partir del log: golpes críticos, ataques fallados, turnos perdidos (parálisis,
// congelación, retroceso, enamoramiento, confusión) y efectos de regalo de los ataques (quemaduras, parálisis…).
function luckReport() {
  const me = {crit: 0, miss: 0, cant: 0, extra: 0}, foe = {crit: 0, miss: 0, cant: 0, extra: 0};
  const of = id => (id.startsWith('p1') ? me : foe), rival = id => (id.startsWith('p1') ? foe : me);
  const lines = battle.log;
  let hit = null; // quién acaba de usar un ataque que hace daño (los de estado no cuentan como suerte)
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (line.startsWith('|split|')) { line = lines[i + 1]; i += 2; }
    const [, cmd, a = '', b = ''] = line.split('|');
    if (cmd === 'move') hit = dex.moves.get(b).category === 'Status' ? null : a;
    else if (['switch', 'drag', 'turn', 'upkeep'].includes(cmd)) hit = null;
    else if (cmd === '-crit') rival(a).crit++;
    else if (cmd === '-miss') of(a).miss++;
    else if (cmd === 'cant' && ['par', 'frz', 'flinch', 'attract'].includes(b)) of(a).cant++;
    else if (cmd === '-damage' && line.includes('[from] confusion')) of(a).cant++;
    else if (cmd === '-status' && !line.includes('[from]') && hit && hit.slice(0, 2) !== a.slice(0, 2)) rival(a).extra++;
  }
  const score = me.crit - foe.crit + foe.miss - me.miss + foe.cant - me.cant + me.extra - foe.extra;
  return {me, foe, verdict: score >= 2 ? 'good' : score <= -2 ? 'bad' : 'even'};
}
const luckHtml = ({me, foe, verdict}) => `<div class="luck"><h3>${T.luckTitle}</h3><p class="luck-verdict ${verdict}">${T.luckVerdict[verdict]}</p>
  <table><tr><th></th><th>${T.you}</th><th>${B.name}</th></tr>${['crit', 'miss', 'cant', 'extra'].map(k =>
    `<tr><td>${T.luckRow[k]}</td><td>${me[k]}</td><td>${foe[k]}</td></tr>`).join('')}</table><p class="small">${T.luckNote}</p></div>`;

function showResult() {
  const d = store.days[DATE], done = d?.closed ? d.result : null;
  $('#result-title').textContent = !done ? T.stats : LIGA ? (done === 'win' ? T.leagueWon : T.leagueLost(d.reached + 1)) : done === 'win' ? T.won : T.lost;
  // Duelo: tu resultado frente al de tu amigo.
  const duelHtml = () => {
    const meWon = d.result === 'win', meKos = d.red.filter(a => !a).length;
    const meBetter = meWon !== DUEL.won ? meWon : meWon ? d.turns < DUEL.turns : meKos > DUEL.kos;
    const tie = meWon === DUEL.won && (meWon ? d.turns === DUEL.turns : meKos === DUEL.kos);
    return `<div class="duel-vs"><p><b>${T.duelYou}:</b> ${duelText(meWon, d.turns, meKos)}</p><p><b>${T.duelFriend}:</b> ${duelText(DUEL.won, DUEL.turns, DUEL.kos)}</p>
      <p class="duel-verdict">${tie ? T.duelTie : meBetter ? T.duelBeat : T.duelLose}</p></div>`;
  };
  $('#result-body').innerHTML = !done ? '' : LIGA
    ? `<div class="lineup small-lineup">${LINEUP.map((id, i) => `<figure class="${d.rounds[i]?.result === 'win' ? 'beaten' : d.rounds[i]?.result === 'loss' ? 'lost' : ''}"><img src="${trainerImg(id)}" alt="" width="48" height="48"><figcaption><b>${BOSSES[id].name}</b></figcaption></figure>`).join('')}</div><p>${done === 'win' ? T.leagueWonSub : T.leagueLostSub}</p>`
    : `<div class="result-faces">${(B.trainers || [OPP]).map(t => `<img class="result-red ${done}" src="${trainerImg(t)}" alt="${B.name}" width="96" height="96">`).join('')}</div><p>${done === 'win' ? T.wonSub : T.lostSub}</p>${d.bestTry ? `<p class="best-try">${itemIcon('Gold Bottle Cap')}<span>${T.bestTryNote(d.bestTry, d.red.filter(a => !a).length)}</span></p>` : ''}`;
  if (done && DUEL && !LIGA) $('#result-body').insertAdjacentHTML('beforeend', duelHtml());
  const s = store.stats, days = playStreak().n;
  const cells = LIGA
    ? [[s.played, T.played], [s.wins, T.champions], [`${s.bestRound || 0}/5`, T.bestRound], [days, T.playStreak]]
    : [[s.played, T.played], [s.played ? Math.round(100 * s.wins / s.played) + '%' : '—', T.winPct], [days, T.playStreak], [s.best, T.best]];
  $('#stats').innerHTML = cells.map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');
  $('#medals').innerHTML = medalsHtml();
  $('#share-box').hidden = !done || !!PRACTICE;
  if (done) $('#share-text').textContent = shareText();
  $('#btn-share').textContent = T.share; // no dejar "¡Copiado!" de la vez anterior
  $('#summary').innerHTML = '';
  if (done && battle?.ended) {
    const rows = summary(), mvp = mvpOf(rows);
    $('#summary').innerHTML = `<h3>${d.bestTry ? T.lastTry : T.summary}</h3><table><tr><th></th><th>${T.kos}</th><th>${T.dmg}</th><th>${T.taken}</th></tr>${rows.map(r =>
      `<tr class="${r === mvp ? 'mvp' : ''}"><td>${icon(r.species)}${r.species}${r === mvp ? ` <b>${T.mvp}</b>` : ''}</td><td>${r.kos}</td><td>${Math.round(r.dmg)}%</td><td>${Math.round(r.taken)}%</td></tr>`).join('')}</table>${luckHtml(luckReport())}`;
  }
  drawDexNew(d);
  drawTomorrow(done);
  // Lo primero al acabar: seguir con otro campeón (o, si no queda ninguno, volver a intentarlo), grande y a mano.
  const [again, ...others] = done ? practiceOptions() : [];
  const more = done ? moreBtn() : null;
  $('#result-again').replaceChildren(...(more ? [more] : again ? [ballBtn(again[2] ? `${again[0]}<small>${again[2]}</small>` : `${T.again}<small>${T.againNote}</small>`, again[1], 'ballbtn again')] : []));
  if (more && again) others.unshift(again);
  $('#result-actions').innerHTML = '';
  if (done) {
    const add = (txt, fn) => { const b = el('button', 'secondary', txt); b.onclick = fn; $('#result-actions').append(b); return b; };
    if (battle?.ended) add('▶ ' + T.replay, watchReplay);
    if (battle?.ended && !PRACTICE) {
      const b = add(T.shareReplay, async () => {
        // En el móvil, el menú de compartir del sistema (WhatsApp, Discord…); en el ordenador, copiar el enlace.
        try {
          if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({title: 'Redle', url: replayLink()});
          else { await navigator.clipboard.writeText(replayLink()); b.textContent = T.replayCopied; }
        } catch {}
      });
    }
    for (const [txt, fn] of others) add(txt, fn);
    // Reta a un amigo: el mismo combate (equipo y dados) para ver quién lo hace mejor.
    if (IS_RETO && battle?.ended && rec().luck && (DUEL || !PRACTICE)) {
      const won = battle.winner === 'Tú', kos = battle.p2.pokemon.filter(p => p.fainted).length;
      const link = `${location.origin}${location.pathname}?vs=${MODE}&archivo=${ARCHIVE || TODAY}&duelo=${rec().luck}-${DUEL ? DUEL.attempt : attempt()}-${won ? 1 : 0}-${battle.turn}-${kos}`;
      const b = add(`⚔️ ${T.duelBtn}`, async () => {
        const text = `${T.duelShare(B.name, duelText(won, battle.turn, kos))}\n${link}`;
        try {
          if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({text});
          else { await navigator.clipboard.writeText(text); b.textContent = T.duelCopied; }
        } catch {}
      });
    }
    if (battle?.ended) {
      const b = add(`📋 ${T.copyLog}`, async () => {
        const text = fullLog.join('\n');
        try { await navigator.clipboard.writeText(`Redle #${DAY} · ${B.name}\n${text}`); b.textContent = T.copied; } catch {}
      });
    }
    if (IS_RETO && !REPLAY) add(`📚 ${T.archiveBtn}`, openArchive);
    const pend = ls.get('redle:duelo');
    if (IS_RETO && !PRACTICE && !REPLAY && pend && retoDone()) add(`⚔️ ${T.duelAccept}`, () => { try { localStorage.removeItem('redle:duelo'); } catch {} location.search = pend; });
    if (PRACTICE) add(T.backToday, goToday);
  }
  drawGlobal(done);
  drawWeekly();
  drawInstall(done);
  tickCountdown();
  if (!$('#dlg-stats').open) $('#dlg-stats').showModal();
}

// Estadísticas de todos los jugadores de hoy en este modo (solo tras jugar, para no condicionar).
async function drawGlobal(done) {
  if (done && newMedals.length) $('#result-body').insertAdjacentHTML('beforeend', `<p class="new-medals">${newMedals.map(id => `<span>${T.newMedal(medalTitle(id))}</span>`).join('')}</p>`);
  const box = $('#global');
  box.innerHTML = '';
  if (!done || REPLAY) return;
  if (PRACTICE) return drawWins(box); // en práctica ya jugaste el reto: puedes ver cómo ganaron otros
  box.innerHTML = '<i class="sk sk-line"></i><i class="sk sk-line short"></i>'; // esqueleto mientras responde Supabase
  const [all, rank, top, wins] = await Promise.all([dailyStats(TODAY), dailyRank(myResult()), dailyTop(TODAY, MODE), dailyWins(TODAY, MODE)]);
  const g = all?.[MODE];
  if (!g || !g.players) { box.innerHTML = ''; return; }
  const pct = n => Math.round(100 * n / g.players);
  if (g.players >= 10) todayWinPct = pct(g.wins); // con pocos jugadores el % no dice nada
  if (LIGA) {
    const mine = day().reached, worse = g.reached.slice(0, mine).reduce((a, b) => a + b, 0);
    box.innerHTML = `<h3>${itemIcon('Poke Ball')} ${T.globalTitle}</h3><p>${T.globalPlayers(g.players)} · ${T.globalChampions(g.wins, pct(g.wins))}</p>
      <div class="dist">${g.reached.map((n, i) => `<div class="${i === mine ? 'me' : ''}"><i style="height:${Math.max(4, pct(n))}%"></i><span>${i}/5</span></div>`).join('')}</div>
      <p>${T.globalBetter(pct(worse))}</p>`;
  } else {
    box.innerHTML = `<h3>${itemIcon('Poke Ball')} ${T.globalTitle}</h3><p>${T.globalPlayers(g.players)} · ${T.globalWins(pct(g.wins))}${g.avgTurns ? ` · ${T.globalTurns(g.avgTurns)}` : ''}</p>`;
  }
  if (rank) box.insertAdjacentHTML('beforeend', `<p class="rank">${T.rankLine(rank.pos, Math.max(rank.total, rank.pos))}</p>`);
  if (Array.isArray(top) && top.length) box.insertAdjacentHTML('beforeend', `<h4>${T.topTitle}</h4><ol class="top">${top.map(r =>
    `<li class="${r.me ? 'me' : ''}"><span>${r.nickname ? esc(r.nickname) : T.anon}</span><em>${LIGA ? `${r.reached ?? 0}/5` : r.won ? T.topTurns(r.turns) + (r.tries > 1 ? ` · ${r.tries}/3` : '') : T.topKos(r.kos ?? 0)}</em></li>`).join('')}</ol>`);
  await drawWins(box, wins);
}

// Victorias con su repetición (solo después de haber jugado tu intento, así que no hay spoilers). Si hoy nadie ha
// ganado todavía, las de ayer, para que siempre haya algo que mirar y aprender.
async function drawWins(box, today) {
  const ok = list => (list || []).filter(w => /^[\w-]{1,6000}$/.test(w.replay || ''));
  // En la revancha, las victorias de aquel domingo.
  let wins = ok(today ?? await dailyWins(REMATCH ? LAST_SUNDAY : ARCHIVE || TODAY, MODE)), title = REMATCH ? T.rematchWins : ARCHIVE ? T.archiveWins : LIGA ? T.winsTitleLiga : T.winsTitle;
  if (!wins.length && !REMATCH && !ARCHIVE) {
    wins = ok(await dailyWins(YESTERDAY, MODE));
    title = wins.length ? T.winsYesterday : '';
  }
  if (!wins.length) return box.insertAdjacentHTML('beforeend', `<p class="wins-empty">${T.winsNone}</p>`);
  box.insertAdjacentHTML('beforeend', `<h4>${title}</h4><ul class="wins">${wins.map(w =>
    `<li><span>${w.nickname ? esc(w.nickname) : T.anon}</span><em>${LIGA ? T.champion : T.topTurns(w.turns)}${w.tries > 1 ? ` · ${w.tries}/3` : ''}</em><a class="watch" href="?vs=${MODE}#r=${w.replay}" target="_blank" rel="noopener">▶ ${T.watch}</a></li>`).join('')}</ul>`);
}

// ---------- medallas, tarjeta de entrenador, apodo, código de entrenador y sugerencias ----------
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const MODES = [...Object.keys(BOSSES), ...Object.keys(BOSSES).map(champNormal), 'liga', DOUBLES.id, RETO.id, NORMAL.id];
const STREAK_MEDALS = [[7, 'Poke Ball'], [30, 'Ultra Ball'], [100, 'Master Ball']]; // racha de días: Poké, Ultra y Master Ball
const medals = () => readJSON('redle:medals');
const newMedals = []; // las conseguidas en esta visita, para celebrarlas en el resultado
function award(id, quiet) {
  const m = medals();
  if (m[id]) return;
  m[id] = TODAY; ls.set('redle:medals', JSON.stringify(m));
  if (!quiet) newMedals.push(id);
}
// Hazañas: cómo ganaste, no solo a quién. [id, objeto, se cumple con el día ganado y su intento]
const FEATS = [
  ['first', 'Quick Claw', (d, a) => a === 1],
  ['flawless', 'Full Restore', d => d.mine?.length && d.mine.every(f => f > 0)],
  ['clutch', 'Focus Sash', d => d.mine?.filter(f => f > 0).length === 1],
  ['fast', 'Choice Scarf', d => d.turns > 0 && d.turns <= 15],
];
function awardFeats(d, attempt, quiet) {
  for (const [id, , ok] of FEATS) if (ok(d, attempt)) award(id, quiet);
  if (Object.keys(BOSSES).filter(id => bossOpen(id, TODAY)).every(id => medals()[id])) award('all', quiet);
}
// Medallas de lo ganado antes de que existieran (en el historial guardado de cada modo y la mejor racha).
for (const id of MODES) for (const [date, d] of Object.entries(readJSON(keyOf(id)).days || {})) if (d.result === 'win') {
  if (id !== NORMAL.id) award(champOf(id) || id, true);
  if (isReto(id) && /^\d{4}-\d\d-\d\d$/.test(date)) award(retoBoss(date), true); // también los retos ganados antes del 21-11
  if (id !== 'liga') awardFeats(d, d.attempt || 1, true);
}
for (const [n] of STREAK_MEDALS) if ((readJSON('redle:streak').best || 0) >= n) award('streak' + n, true);

const medalTitle = id => id.startsWith('season:') ? `${T.season[id.split(':')[1]]?.[0]} ${id.split(':')[2]}` : BOSSES[id] ? T.medalOf(BOSSES[id].name) : id === 'liga' ? T.medalLiga : id === DOUBLES.id ? T.medalDoubles : id === RETO.id ? T.medalReto : id.startsWith('streak') ? T.medalStreak(+id.slice(6)) : T.feat[id];

// Una medalla por rival (su sprite en color si le has ganado alguna vez), la de Campeón de la Liga y las de racha.
const medalList = () => [
  ...Object.values(BOSSES).filter(b => bossOpen(b.id, TODAY)).map(b => [b.id, T.medalOf(b.name), `<img src="${trainerImg(b.id)}" alt="" width="40" height="40">`]),
  ['liga', T.medalLiga, itemIcon('Master Ball')],
  [DOUBLES.id, T.medalDoubles, itemIcon('Muscle Band')],
  [RETO.id, T.medalReto, itemIcon('Gold Bottle Cap')],
  ...STREAK_MEDALS.map(([n, item]) => ['streak' + n, T.medalStreak(n), `${itemIcon(item)}<small>${n}</small>`]),
  ...FEATS.map(([id, item]) => [id, T.feat[id], itemIcon(item)]),
  ['all', T.feat.all, itemIcon('Star Piece')],
  // Las de temporada solo aparecen si las tienes: son un recuerdo, no algo que falte por conseguir.
  ...Object.keys(medals()).filter(id => id.startsWith('season:')).map(id => [id, medalTitle(id), itemIcon(SEASONS.find(s => s.id === id.split(':')[1])?.medal || 'Star Piece')]),
];
function medalsHtml() {
  const m = medals();
  const list = medalList();
  const got = list.filter(([id]) => m[id]).length;
  return `<h3>${T.medalsTitle} <small>${got}/${list.length}</small></h3><div class="medal-row">${list.map(([id, title, inner]) =>
    `<span class="medal${m[id] ? ' got' : ''}" title="${title}" aria-label="${title}">${inner}</span>`).join('')}</div>`;
}

function trainerSummary() {
  const stores = MODES.map(id => readJSON(keyOf(id)));
  const sum = k => stores.reduce((a, st) => a + (st.stats?.[k] || 0), 0);
  const mvps = {};
  for (const st of stores) for (const d of Object.values(st.days || {})) if (d.mvp) mvps[d.mvp] = (mvps[d.mvp] || 0) + 1;
  const fav = Object.entries(mvps).sort((a, b) => b[1] - a[1])[0]?.[0];
  const m = medals(), total = medalList().length;
  return {wins: sum('wins'), played: sum('played'), fav, medals: Object.keys(m).length, total, streak: playStreak().n, best: readJSON('redle:streak').best || 0};
}
function drawTrainer() {
  const t = trainerSummary(), nick = ls.get('redle:nick') || '';
  $('#trainer-card').innerHTML = `<div class="tc-head"><img src="${SD}sprites/trainers/ethan.png" alt="" width="64" height="64">
      <div><b>${nick ? esc(nick) : T.anon}</b><small>ID ${playerId().slice(0, 8).toUpperCase()}</small></div></div>
    <div class="stats">${[[t.played, T.cardPlayed], [t.wins, T.cardWins], [t.streak, T.cardStreak], [t.best, T.cardBest]].map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>
    ${t.fav ? `<p class="tc-mvp">${T.cardMvp}: ${icon(t.fav)}<b>${t.fav}</b></p>` : ''}
    <div class="medals">${medalsHtml()}</div>`;
  $('#nick').value = nick;
  $('#nick-msg').textContent = T.nickHint;
  $('#my-code').textContent = playerId();
  $('#my-qr').innerHTML = qrSvg(`${location.origin}${location.pathname}?codigo=${playerId()}`); // escanéalo con el móvil
  $('#restore-code').value = '';
  $('#restore-msg').textContent = T.backupNote;
  $('#btn-share-card').textContent = T.shareCard;
  $('#btn-fame').textContent = T.fameTitle;
  $('#btn-dex').textContent = T.dexTitle;
  $('#btn-archive').textContent = T.archiveTitle;
  $('#btn-copy-code').textContent = T.copy;
}
$('#btn-trainer').onclick = () => { drawTrainer(); $('#dlg-trainer').showModal(); };
$('#btn-archive').onclick = () => openArchive();
// Retos anteriores: todos los retos del día que ya pasaron, con lo que hiciste en cada uno. Se juegan como práctica.
function openArchive() {
  sfx('click');
  // En el modo del reto que estés jugando (o el tuyo de siempre): cada uno guarda sus propios resultados.
  const mode = IS_RETO ? MODE : retoPref(), days = readJSON(keyOf(mode)).days || {}, list = [];
  for (let t = Date.parse(YESTERDAY + 'T12:00:00Z'); retoOpen(new Date(t).toISOString().slice(0, 10)); t -= 864e5) list.push(new Date(t).toISOString().slice(0, 10));
  $('#archive-list').innerHTML = !retoDone() ? `<p class="arch-locked">${T.archiveLocked}</p>` : list.map(d => {
    const boss = retoBoss(d), res = days[d]?.result;
    return `<a class="arch ${res || ''}" href="?vs=${mode}&archivo=${d}"><img src="${trainerImg(boss)}" alt="" width="48" height="48"><span><b>#${dayNumber(d)} · ${BOSSES[boss].name}</b><small>${fmtDay(d)}</small></span><em>${res === 'win' ? itemIcon('Poke Ball') : res === 'loss' ? '✗' : T.archiveNew}</em></a>`;
  }).join('');
  $('#dlg-archive').showModal();
}

// Campeones (rotación de campeones): todos, con los que están en activo, los que descansan y cuándo vuelven, los que
// traen su equipo de revancha y los que ya has ganado. Debajo, lo que cambia en la próxima temporada.
function nextSeason() {
  for (let i = 1; i <= 60; i++) { const d = shiftDay(TODAY, i), s = rotationAt(d); if (s?.from === d) return s; }
  return null;
}
function openChamps() {
  sfx('click');
  const season = rotationAt(TODAY), next = nextSeason(), m = medals(), name = id => BOSSES[id].name;
  const now = Object.keys(BOSSES).filter(id => bossActive(id, TODAY));
  // "7–20 de diciembre": el intervalo como lo escribe cada idioma.
  const range = (a, b) => new Intl.DateTimeFormat(LANG, {day: 'numeric', month: 'long'}).formatRange(new Date(a + 'T12:00:00'), new Date(b + 'T12:00:00'));
  $('#champs-lead').innerHTML = season ? T.champsLead(range(season.from, season.to), now.length) : next ? T.champsBefore(fmtDay(next.from)) : '';
  $('#champs-list').innerHTML = Object.keys(BOSSES).filter(id => bossOpen(id, TODAY) || BOSSES[id].from <= shiftDay(TODAY, 30)).map(id => {
    // Los que aún no han jugado nunca (aunque ya estén en la lista) 'llegan'; los demás que no están, 'descansan'.
    const state = id === RETO_BOSS ? 'reto' : bossActive(id, TODAY) ? 'on' : debutOn(id, TODAY) ? 'soon' : 'rest';
    const back = (state === 'rest' || state === 'soon') && nextActive(id, TODAY), when = back ? (state === 'rest' ? T.champsBack : T.champsArrives)(fmtDay(back)) : '';
    const inner = `<img src="${trainerImg(id)}" alt="" width="72" height="72"><span class="ch-txt"><b>${name(id)}</b><small>${bossWhere(id)}</small>
      <span class="ch-tags"><em class="chip ${state}">${T.champsState[state]}</em>${rematchOn(id, TODAY) ? `<em class="chip rematch">${T.champsRematch}</em>` : ''}</span>${when ? `<small class="ch-when">${when}</small>` : ''}</span>
      ${m[id] ? `<span class="ch-medal" title="${T.champsBeaten}" aria-label="${T.champsBeaten}">${itemIcon('Poke Ball')}</span>` : ''}`;
    // En activo: se puede ir directamente (con el candado del reto, igual que en las pestañas).
    return state === 'on' || state === 'reto' ? `<a class="champ ${state}${lockedTab(id) && state === 'on' ? ' locked' : ''}" href="?vs=${state === 'reto' ? (IS_RETO ? MODE : retoPref()) : champLink(id)}">${inner}</a>` : `<div class="champ ${state}">${inner}</div>`;
  }).join('');
  const box = $('#champs-next'), had = new Set(season ? season.order : now);
  box.hidden = !next;
  const fresh = next ? next.order.filter(id => !had.has(id)) : [], isNew = id => debutOn(id, next.from);
  if (next) box.innerHTML = T.champsNext(fmtDay(next.from), fresh.filter(isNew).map(name), fresh.filter(id => !isNew(id)).map(name), [...had].filter(id => !next.order.includes(id)).map(name), next.rematch.map(name));
  $('#dlg-champs').showModal();
}
$('#btn-champs').onclick = openChamps;
$('#btn-champs-tab').onclick = openChamps;
$('#btn-fame').onclick = () => { sfx('click'); drawFame(); $('#dlg-fame').showModal(); };
$('#btn-dex').onclick = () => { sfx('click'); drawDex(); $('#dlg-dex').showModal(); };
$('#btn-share-card').onclick = async () => {
  const t = trainerSummary(), text = `${T.cardShare(ls.get('redle:nick') || T.anon, t.medals, t.total, t.streak)}\n${location.origin}${location.pathname}`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({text});
    else { await navigator.clipboard.writeText(text); $('#btn-share-card').textContent = T.copied; }
  } catch {}
};

// Apodo para el top del día (mismas reglas que el servidor; el servidor filtra además insultos).
const NICK_RE = /^[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ _.-]{3,16}$/;
$('#btn-nick').onclick = async () => {
  const nick = $('#nick').value.trim();
  if (nick && !NICK_RE.test(nick)) return ($('#nick-msg').textContent = T.nickHint);
  const ok = await setNickname(nick);
  if (ok) {
    if (nick) ls.set('redle:nick', nick); else try { localStorage.removeItem('redle:nick'); } catch {}
    backup();
    drawTrainer();
  }
  $('#nick-msg').textContent = ok === null ? T.offline : ok ? T.nickSaved : T.nickBad;
};

// Código de entrenador: copiarlo y recuperar con él el progreso guardado en el servidor.
$('#btn-copy-code').onclick = async () => { try { await navigator.clipboard.writeText(playerId()); $('#btn-copy-code').textContent = T.copied; } catch {} };
$('#btn-restore').onclick = async () => {
  const code = $('#restore-code').value.trim().toLowerCase(), msg = $('#restore-msg');
  if (!UUID_RE.test(code)) return (msg.textContent = T.restoreBad);
  if (code === playerId() || !confirm(T.restoreConfirm)) return;
  const {ok, data} = await loadProgress(code);
  if (!ok) return (msg.textContent = T.offline);
  if (!data?.stores) return (msg.textContent = T.restoreNone);
  try {
    for (const id of MODES) localStorage.removeItem(keyOf(id));
    for (const [id, st] of Object.entries(data.stores)) if (MODES.includes(id)) localStorage.setItem(keyOf(id), JSON.stringify(st));
    localStorage.setItem('redle:streak', JSON.stringify(data.streak || {}));
    localStorage.setItem('redle:medals', JSON.stringify(data.medals || {}));
    if (data.nick) localStorage.setItem('redle:nick', data.nick); else localStorage.removeItem('redle:nick');
    localStorage.setItem('redle:player', code);
  } catch {}
  location.reload();
};
// Varios dispositivos con el mismo código de entrenador: al abrir, se mezcla la copia del servidor con la de este navegador.
// Antes solo se copiaba al restaurar: al cambiar de dispositivo la racha se reiniciaba y la copia nueva pisaba la buena.
// Gana la racha más reciente (la mejor nunca baja), se añaden los días que falten (o con más progreso), se suman medallas.
async function syncProgress() {
  if (PRACTICE || REPLAY) return;
  const {ok, data} = await loadProgress(playerId());
  if (!ok || !data?.stores) return;
  const newer = (a = {}, b = {}) => ((a.last || '') >= (b.last || '') ? a : b);
  let today = false;
  for (const [id, remote] of Object.entries(data.stores)) {
    if (!MODES.includes(id)) continue;
    const local = id === MODE ? store : readJSON(keyOf(id)), mine = local.stats || {}, theirs = remote.stats || {};
    const fresh = newer(mine, theirs);
    local.stats = {...mine, played: Math.max(mine.played || 0, theirs.played || 0), wins: Math.max(mine.wins || 0, theirs.wins || 0),
      best: Math.max(mine.best || 0, theirs.best || 0), bestRound: Math.max(mine.bestRound || 0, theirs.bestRound || 0), streak: fresh.streak || 0, last: fresh.last || null};
    local.days ||= {};
    for (const [date, d] of Object.entries(remote.days || {})) {
      const have = local.days[date];
      if (!have || !have.closed && (d.closed || (d.attempt || 1) > (have.attempt || 1))) { local.days[date] = d; if (date === TODAY) today = true; }
    }
    if (id === MODE) save(); else ls.set(keyOf(id), JSON.stringify(local));
  }
  const s = readJSON('redle:streak'), r = data.streak || {};
  ls.set('redle:streak', JSON.stringify({...newer(s, r), best: Math.max(s.best || 0, r.best || 0)}));
  const m = medals();
  for (const [id, date] of Object.entries(data.medals || {})) if (!m[id] || date < m[id]) m[id] = date;
  ls.set('redle:medals', JSON.stringify(m));
  if (!ls.get('redle:nick') && data.nick) ls.set('redle:nick', data.nick);
  // Si hoy ya jugaste en otro dispositivo, se recarga para enseñarlo (nunca a mitad de un combate, y solo una vez).
  const firstTime = () => { try { if (sessionStorage.getItem('redle:synced')) return false; sessionStorage.setItem('redle:synced', '1'); return true; } catch { return false; } };
  if (today && (!battle || battle.ended) && firstTime()) location.reload();
}
// Copia que se sube al terminar cada reto: estadísticas, últimos 3 días de cada modo, rachas, medallas y apodo.
function backup() {
  if (PRACTICE || REPLAY) return;
  const stores = {};
  for (const id of MODES) {
    const st = readJSON(keyOf(id));
    if (!st.stats) continue;
    const days = Object.keys(st.days || {}).sort().slice(-3);
    stores[id] = {stats: st.stats, days: Object.fromEntries(days.map(k => [k, st.days[k]]))};
  }
  saveProgress({v: 1, stores, streak: readJSON('redle:streak'), medals: medals(), nick: ls.get('redle:nick') || ''});
}

// Novedades: lista de cambios con un punto rojo en el enlace hasta que se abre (se recuerda la última vista).
// Las que llevan fecha futura no salen hasta ese día (se puede subir el código antes de que entren en vigor).
const NEWS_NOW = NEWS.filter(n => n.date <= TODAY);
const hasNews = () => (+ls.get('redle:news') || 0) < NEWS_NOW[0].id;
function drawNewsDot() {
  const any = hasNews() || newReplies().length > 0 || pollPending();
  document.querySelectorAll('.news-dot').forEach(d => { d.hidden = !any; });
  $('#btn-news-top').classList.toggle('has-news', any);
}

// ---------- la encuesta de Pelipper ----------
// Una pregunta a la vez (se crean en Supabase, tabla polls). Se vota con un toque; los resultados, solo tras votar.
// Mientras no hayas votado, Pelipper da saltitos. Sale en su Correo y en el resultado del combate.
let poll = null;
const pollPending = () => !!poll?.is_open && poll.my_vote == null && !PRACTICE && !REPLAY;
function drawPoll() {
  document.querySelectorAll('.poll-slot').forEach(slot => {
    if (!poll) { slot.innerHTML = ''; return; }
    const q = LANG === 'es' ? poll.question_es : poll.question_en, opts = poll.options.map(o => (LANG === 'es' ? o.es : o.en));
    const total = (poll.counts || []).reduce((a, b) => a + b, 0), pct = n => (total ? Math.round(100 * n / total) : 0);
    slot.innerHTML = `<div class="poll"><h4>${icon('Pelipper')}<span>${T.pollTitle}${poll.is_open ? '' : ` <small>${T.pollClosed}</small>`}</span></h4><p class="poll-q">${esc(q)}</p>
      ${poll.counts ? `<ol class="poll-res">${opts.map((o, i) => `<li class="${poll.my_vote === i ? 'mine' : ''}"${poll.is_open ? ` tabindex="0" data-i="${i}"` : ''}><i style="width:${pct(poll.counts[i])}%"></i><span>${esc(o)}</span><b>${pct(poll.counts[i])} %</b></li>`).join('')}</ol>
        <p class="small">${T.pollVotes(total)}${poll.is_open ? ` · ${T.pollChange}` : ''}</p>`
      : poll.is_open ? `<div class="poll-opts">${opts.map((o, i) => `<button type="button" data-i="${i}">${esc(o)}</button>`).join('')}</div>` : ''}</div>`;
    slot.querySelectorAll('[data-i]').forEach(b => {
      b.onclick = () => votePoll(+b.dataset.i);
      b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); votePoll(+b.dataset.i); } };
    });
  });
}
async function votePoll(i) {
  if (poll?.my_vote === i) return;
  sfx('click');
  if (!(await pollVote(poll.id, i))) return toast(T.offline);
  cry('pelipper');
  await loadPoll();
}
async function loadPoll() {
  if (REPLAY) return;
  poll = await currentPoll();
  drawPoll();
  drawNewsDot();
}

// Ranking de la semana (de lunes a hoy): quién ha ganado más retos del día. Solo con apodo, como el top del día.
function shiftDay(d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
async function drawWeekly() {
  const box = $('#weekly'), monday = shiftDay(TODAY, -((new Date(TODAY + 'T12:00:00Z').getUTCDay() + 6) % 7));
  // Cada modo del reto tiene su ranking; desde otro rival, el del modo que sueles jugar.
  const mode = IS_RETO ? MODE : retoPref();
  const [now, last] = await Promise.all([weeklyReto(monday, TODAY, mode), weeklyReto(shiftDay(monday, -7), shiftDay(monday, -1), mode)]);
  if (!now) { box.innerHTML = ''; return; }
  const nick = ls.get('redle:nick'), champs = now.champs.slice(0, 10), prev = last?.champs?.[0];
  box.innerHTML = `<h4>🏆 ${T.weeklyTitle} · ${T.retoMode[mode]}</h4>${champs.length ? `<ol class="top">${champs.map(c => `<li class="${c.nickname === nick ? 'me' : ''}"><span>${esc(c.nickname)}</span><em>${T.weeklyWins(c.wins)}</em></li>`).join('')}</ol>` : `<p class="small">${T.weeklyEmpty}</p>`}
    ${prev ? `<p class="small">${T.weeklyLast(esc(prev.nickname), prev.wins)}</p>` : ''}${nick ? '' : `<p class="small">${T.weeklyNick}</p>`}`;
}

// Tus cartas: lo que has mandado al buzón, en qué está y la respuesta. Las respuestas se escriben en Supabase (tabla
// feedback: status y reply); al cambiarlas, replied_at avisa: Pelipper da saltitos y sale "¡Tienes correo!".
let letters = [];
const lettersSeen = () => ls.get('redle:letters') || '';
const newReplies = () => letters.filter(l => l.replied_at && l.replied_at > lettersSeen());
const LETTER_ICON = {received: '📨', working: '🔧', done: '✅', answered: '💬'};
function drawLetters() {
  const fmt = d => new Date(d).toLocaleDateString(LANG, {day: 'numeric', month: 'long'});
  $('#letters').innerHTML = !letters.length ? '' : `<h3 class="news-head">${T.lettersTitle}</h3><div class="letters">${letters.map(l => `<article class="${l.replied_at && l.replied_at > lettersSeen() ? 'unseen' : ''}">
    <p class="lt-head"><span class="lt-status ${l.status}">${LETTER_ICON[l.status] || ''} ${T.letterStatus[l.status] || ''}</span><small>${fmt(l.created_at)}</small></p>
    <p class="lt-msg">${esc(l.message)}</p>${l.reply ? `<div class="lt-reply">${icon('Pelipper')}<p>${esc(l.reply)}</p></div>` : ''}</article>`).join('')}</div>`;
}
async function loadLetters() {
  const r = await myLetters();
  if (!Array.isArray(r)) return;
  letters = r;
  drawNewsDot();
  if ($('#dlg-news').open) drawLetters();
  else if (newReplies().length) toast(`${icon('Pelipper')} ${T.gotMail}`);
}
function openNews() {
  const seen = +ls.get('redle:news') || 0;
  const fmt = d => new Date(d + 'T12:00:00').toLocaleDateString(LANG, {day: 'numeric', month: 'long'});
  $('#news-list').innerHTML = NEWS_NOW.map(n => `<section class="${n.id > seen ? 'unseen' : ''}"><h3>${fmt(n.date)}${n.id > seen ? ` <em>${T.newsNew}</em>` : ''}</h3>
    <ul>${(LANG === 'es' ? n.es : n.en).map(x => `<li>${x}</li>`).join('')}</ul></section>`).join('');
  drawLetters();
  ls.set('redle:news', NEWS_NOW[0].id);
  const last = letters.map(l => l.replied_at || '').sort().pop();
  if (last) ls.set('redle:letters', last);
  drawNewsDot();
  $('#dlg-news').showModal();
}
$('#btn-news').onclick = $('#btn-news-top').onclick = openNews;
drawNewsDot();

// Sugerencias y fallos, con datos técnicos para poder reproducirlos.
let fbKind = 'idea';
document.querySelectorAll('#fb-kind button').forEach(b => (b.onclick = () => {
  fbKind = b.dataset.v;
  document.querySelectorAll('#fb-kind button').forEach(x => x.classList.toggle('on', x === b));
}));
// Buzón Pelipper: el pie de página y las tarjetas de la pantalla principal y del resultado lo abren.
function openFeedback() {
  sfx('click');
  if ($('#dlg-news').open) $('#dlg-news').close(); // desde el correo de Pelipper: la carta sustituye a la lista
  $('#fb-status').textContent = '';
  $('#dlg-feedback .pelipper').classList.remove('fly');
  $('#dlg-feedback').showModal();
}
$('#btn-feedback').onclick = openFeedback;
document.querySelectorAll('[data-mail]').forEach(b => { b.onclick = openFeedback; b.querySelector('.mail-mon').innerHTML = `${icon('Pelipper')}<i>✉️</i>`; });
$('#btn-news-top .mb-mon').innerHTML = icon('Pelipper');
$('#btn-fb-send').onclick = async () => {
  const message = $('#fb-msg').value.trim(), b = $('#btn-fb-send');
  if (message.length < 3) return ($('#fb-status').textContent = T.fbShort);
  b.disabled = true;
  const ok = await sendFeedback({kind: fbKind, message, contact: $('#fb-contact').value.trim(),
    context: {mode: MODE, day: DATE, lang: LANG, turn: battle?.turn ?? null, w: innerWidth, h: innerHeight, ua: navigator.userAgent.slice(0, 200)}});
  b.disabled = false;
  $('#fb-status').textContent = ok ? T.fbThanks : T.fbError;
  if (!ok) return;
  $('#fb-msg').value = '';
  $('#dlg-feedback .pelipper').classList.add('fly'); // y se va volando con la carta
  cry('pelipper');
  loadLetters(); // ya sale en "Tus cartas" como recibida
};

// Instalar Redle como app, para volver cada día con un toque. Se ofrece al terminar un reto (cuando más apetece
// volver mañana), salvo si ya está instalada o se dijo que no. Android/Chrome: el aviso del navegador; iPhone: cómo hacerlo.
let installEvent = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; });
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
function drawInstall(done) {
  const box = $('#install-box');
  box.hidden = !done || PRACTICE || REPLAY || installed() || ls.get('redle:install') === 'no' || !(installEvent || isIOS());
  if (box.hidden) return;
  $('#install-text').textContent = installEvent ? T.installText : T.installIOS;
  $('#btn-install').hidden = !installEvent;
}
$('#btn-install').onclick = async () => {
  if (!installEvent) return;
  installEvent.prompt();
  const {outcome} = await installEvent.userChoice.catch(() => ({}));
  installEvent = null;
  if (outcome === 'accepted') $('#install-box').hidden = true;
};
$('#btn-install-no').onclick = () => { ls.set('redle:install', 'no'); $('#install-box').hidden = true; };

// Resultado como imagen (1080x1080) para redes: dibujado a mano porque el CDN de Showdown no deja usar sus sprites en
// un canvas exportable (sin CORS). Poké Balls, bloques de vida, las fuentes de Redle y el color del rival.
async function shareImage() {
  const d = day(), S = 1080, cv = el('canvas'), g = cv.getContext('2d');
  cv.width = cv.height = S;
  await Promise.all(['900 40px Nunito', '40px "Luckiest Guy"', '700 40px "Pixelify Sans"'].map(f => document.fonts.load(f).catch(() => {})));
  const css = getComputedStyle(document.body), dex = css.getPropertyValue('--dex').trim() || '#dc0a2d', dark = css.getPropertyValue('--dex-dark').trim() || '#8f0a1c';
  const bg = g.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0, dex); bg.addColorStop(1, dark);
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  g.fillStyle = '#ffffff10';
  for (let x = -S; x < S; x += 60) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 30, 0); g.lineTo(x + 30 + S, S); g.lineTo(x + S, S); g.fill(); }
  const text = (t, x, y, font, color = '#fff', stroke = '#0006', align = 'center') => {
    g.font = font; g.textAlign = align; g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = stroke; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y);
  };
  const ball = (x, y, r, on) => {
    g.save(); g.lineWidth = r * 0.16; g.strokeStyle = '#2b2b2b';
    g.beginPath(); g.arc(x, y, r, Math.PI, 0); g.fillStyle = on ? '#ff3b3b' : '#555'; g.fill(); g.stroke();
    g.beginPath(); g.arc(x, y, r, 0, Math.PI); g.fillStyle = on ? '#fff' : '#888'; g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.stroke();
    g.beginPath(); g.arc(x, y, r * 0.32, 0, 2 * Math.PI); g.fillStyle = on ? '#fff' : '#999'; g.fill(); g.stroke(); g.restore();
  };
  const strip = s => String(s).replace(/^[^\p{L}\p{N}¡¿]+/u, '');
  text(`REDLE #${DAY}`, S / 2, 150, '110px "Luckiest Guy"', '#ffcb05', '#2a3f8f');
  text(LIGA ? T.league : `vs ${B.name}${triesTag()}`, S / 2, 250, '700 72px "Pixelify Sans"');
  const head = LIGA ? strip(T.leagueShare(d.reached)) : d.result === 'win' ? strip(T.shareWin(d.turns)) : `${strip(T.shareLoss(d.turns))}`;
  text(head, S / 2, 360, '900 54px Nunito', '#fff', '#0007');
  if (LIGA) {
    // Los 5 rivales: Poké Ball encendida = vencido.
    LINEUP.forEach((id, i) => { const x = S / 2 + (i - 2) * 180; ball(x, 560, 70, d.rounds[i]?.result === 'win'); text(BOSSES[id].name, x, 680, '700 38px "Pixelify Sans"'); });
  } else {
    // Tu equipo: bloques con la vida que les quedó. El rival: Poké Balls (apagada = debilitado).
    text(T.you, 120, 520, '900 44px Nunito', '#fff', '#0007', 'left');
    d.mine.forEach((f, i) => {
      const x = 330 + i * 115, color = f === 0 ? '#e8402f' : f < 0.5 ? '#ffcb05' : '#47d35a';
      g.fillStyle = '#2b2b2b'; g.fillRect(x - 6, 470, 102, 72); g.fillStyle = color; g.fillRect(x, 476, 90, 60);
    });
    text(B.name, 120, 680, '900 44px Nunito', '#fff', '#0007', 'left');
    d.red.forEach((a, i) => ball(375 + i * 115, 665, 44, !!a));
    if (!d.result || d.result === 'loss') text(T.shareLeft(d.red.filter(Boolean).length) + (d.bestTry ? ` (${T.bestTry(d.bestTry)})` : ''), S / 2, 800, '900 42px Nunito', '#ffe08a', '#0007');
    // En el reto el equipo es el mismo para todos: decir el MVP sería un spoiler.
    else if (d.mvp && !IS_RETO) text(`${T.mvp}: ${d.mvp}`, S / 2, 800, '900 46px Nunito', '#ffe08a', '#0007');
  }
  const st = playStreak().n;
  if (st > 1) text(strip(T.shareStreak(st)), S / 2, 890, '900 42px Nunito', '#fff', '#0007');
  g.fillStyle = '#ffcb05'; g.strokeStyle = '#2b2b2b'; g.lineWidth = 8;
  g.beginPath(); g.roundRect ? g.roundRect(S / 2 - 300, 940, 600, 100, 50) : g.rect(S / 2 - 300, 940, 600, 100); g.fill(); g.stroke(); // roundRect: iOS 16+
  text('redle.pages.dev', S / 2, 1008, '900 54px Nunito', '#2b2b2b', '#ffcb05');
  return new Promise(res => cv.toBlob(res, 'image/png'));
}
$('#btn-share-img').onclick = async () => {
  const blob = await shareImage(), file = new File([blob], `redle-${DAY}.png`, {type: 'image/png'});
  try {
    if (navigator.canShare?.({files: [file]})) return await navigator.share({files: [file], text: shareText()});
  } catch { return; }
  const a = el('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); // en el ordenador: descargar
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

$('#btn-share').onclick = async () => {
  const text = shareText();
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({text});
    else { await navigator.clipboard.writeText(text); $('#btn-share').textContent = T.copied; }
  } catch {}
};

// Pestaña o app abierta desde ayer: al cambiar el día, recargar para el reto nuevo (nunca a mitad de combate).
const newDay = () => today() !== TODAY && !PRACTICE && !REPLAY && (!battle || battle.ended);
document.addEventListener('visibilitychange', () => { if (!document.hidden && newDay()) location.reload(); });
function tickCountdown() {
  if (newDay()) return location.reload();
  const t = msToNext(), p = n => String(n).padStart(2, '0');
  $('#next').textContent = T.next(Math.floor(t / 36e5), p(Math.floor(t / 6e4) % 60), p(Math.floor(t / 1e3) % 60));
}
setInterval(() => $('#dlg-stats').open && tickCountdown(), 1000);

// ---------- ajustes ----------
const current = {lang: () => LANG, theme: () => ls.get('redle:theme') || 'auto', music: () => (audio.music ? '1' : '0'), sfx: () => (audio.sfx ? '1' : '0'), speed: () => String(speed)};
const apply = {
  lang: v => v !== LANG && setLang(v),
  theme: v => { ls.set('redle:theme', v); if (v === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v; },
  music: v => setMusic(v === '1'),
  sfx: v => setSfx(v === '1'),
  speed: v => { speed = +v; setSpeed(speed); ls.set('redle:speed', v); },
};
function drawSettings() {
  document.querySelectorAll('.seg[data-set]').forEach(seg => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === current[seg.dataset.set]())));
  $('#btn-mute').classList.toggle('off', !(audio.music || audio.sfx));
}
document.querySelectorAll('.seg[data-set] button').forEach(b => (b.onclick = () => { apply[b.parentElement.dataset.set](b.dataset.v); sfx('click'); drawSettings(); }));
// La velocidad también a mano en el propio combate (es la misma que en Ajustes).
function drawSpeedBtn() {
  const b = $('#btn-speed');
  b.textContent = speed > 1 ? '⏩ ×2' : '▶ ×1';
  b.classList.toggle('fast', speed > 1);
  b.setAttribute('aria-label', T.speed);
}
$('#btn-speed').onclick = () => { apply.speed(speed > 1 ? '1' : '2'); sfx('click'); drawSpeedBtn(); drawSettings(); };
drawSpeedBtn();
$('#btn-mute').onclick = () => {
  const on = !(audio.music || audio.sfx);
  setMusic(on); setSfx(on); drawSettings();
};

// ---------- arranque ----------
$('#day-num').textContent = REMATCH ? T.rematchBadge : ARCHIVE ? '#' + dayNumber(ARCHIVE) : PRACTICE ? T.practiceBadge : REPLAY ? '▶' : '#' + DAY;
// La frase del día, la misma para todo el mundo. Los domingos avisa de los dobles; en temporada, se turna con la suya.
$('#splash').textContent = SUNDAY ? T.splashSunday : SEASON && DAY % 2 ? T.season[SEASON.id][1] : T.splash[DAY * 7 % T.splash.length];
if (SEASON) {
  const left = seasonDaysLeft(TODAY, SEASON);
  document.body.classList.add('season-' + SEASON.id);
  $('#season').innerHTML = `${itemIcon(SEASON.medal)}<span><b>${T.season[SEASON.id][0]}</b> · ${T.seasonLeft(left)} ${T.seasonMedal}</span>`;
  $('#season-fx').replaceChildren(...Array.from({length: innerWidth < 600 ? 8 : 14}, (_, i) => {
    const im = el('img');
    im.src = `${SD}fx/${SEASON.fx[i % SEASON.fx.length]}.png`;
    im.alt = '';
    im.style.cssText = `left:${(Math.random() * 100).toFixed(1)}%;--d:${(Math.random() * -14).toFixed(1)}s;--t:${(10 + Math.random() * 8).toFixed(1)}s;--s:${(0.5 + Math.random() * 0.7).toFixed(2)}`;
    return im;
  }));
}
if (PRACTICE) document.body.classList.add('practice');
document.querySelectorAll('[data-close]').forEach(b => (b.onclick = () => b.closest('dialog').close()));
$('#btn-help').onclick = () => $('#dlg-help').showModal();
$('#btn-legal').onclick = () => $('#dlg-legal').showModal();
// Borrar todo lo que Redle guarda en este navegador (progreso, estadísticas y ajustes).
$('#btn-wipe').onclick = async () => {
  if (!confirm(T.wipeConfirm)) return;
  await Promise.race([pushOff(), sleep(2000)]); // el navegador deja de recibir avisos
  await Promise.race([deleteMyData(), sleep(4000)]); // también en el servidor (sin esperar para siempre)
  try { Object.keys(localStorage).filter(k => k.startsWith('redle:')).forEach(k => localStorage.removeItem(k)); } catch {}
  location.href = location.pathname;
};
$('#btn-stats').onclick = showResult;
$('#btn-settings').onclick = () => { drawSettings(); $('#dlg-settings').showModal(); };
drawSettings();
backgroundMons();
syncProgress().catch(() => {});
loadLetters();
loadPoll();
drawPush();
pushRefresh(LANG);
// Código de entrenador desde el QR de otro dispositivo: se abre la tarjeta con el código puesto (recuperar pide confirmar).
const qrCode = (params.get('codigo') || '').toLowerCase();
if (params.has('codigo')) history.replaceState(null, '', location.pathname + (vs ? `?vs=${MODE}` : ''));
if (UUID_RE.test(qrCode) && qrCode !== playerId()) { drawTrainer(); $('#restore-code').value = qrCode; $('#restore-msg').textContent = T.codeFromQr; $('#dlg-trainer').showModal(); }
if (DUEL_RAW && !ARCHIVE && IS_RETO && !REPLAY) toast(T.duelLater);
// Etiquetas accesibles de los botones de iconos y fin de la pantalla de carga.
for (const [id, key] of [['btn-help', 'aHelp'], ['btn-settings', 'settings'], ['btn-mute', 'aSound'], ['btn-stats', 'stats'], ['btn-news-top', 'mailboxTitle']]) $('#' + id).setAttribute('aria-label', T[key]);
$('.tab-speed').setAttribute('aria-label', T.speedTitle);
$('#loading').remove();
document.querySelectorAll('img').forEach(im => { if (im.complete) im.classList.add('ok'); }); // las que llegaron antes
// Las descripciones llegan aparte: si ya hay botones de ataque en pantalla, se repintan con ellas.
loadDescs().then(() => { if (battle && !busy && !battle.ended && !REPLAY) drawControls(); }).catch(() => {});

if (GATED && vs && vs !== RETO_BOSS) toast(T.retoFirst); // llegó por el enlace de otro rival: por qué está aquí
// El enlace de un campeón que esta temporada descansa: se dice cuándo vuelve.
if (RESTING) { history.replaceState(null, '', `${location.pathname}?vs=${MODE}`); const back = nextActive(RESTING, TODAY); toast(T.resting(BOSSES[RESTING].name, back && fmtDay(back))); }
const midDay = !LOCKED && !!rec().started; // antes de pintar: startBattle y renderDraft no lo cambian
if (LOCKED) renderTeaser();
else if (REPLAY || midDay) startBattle(false);
else renderDraft();
drawDifficulty();
// Dificultad del combate, con cuántos lo han ganado ese día contra ese rival (desde 10 entrenadores, para que no
// bailen con dos resultados). Así nadie llega a un Cynthia del 15 % creyendo que es un paseo, ni al revés.
async function drawDifficulty() {
  const box = $('#difficulty');
  if (REPLAY || LOCKED) return;
  const g = (await dailyStats(ARCHIVE || (REMATCH ? LAST_SUNDAY : TODAY)))?.[MODE];
  if (!g || g.players < 10) return;
  const pct = Math.round(100 * g.wins / g.players), lvl = pct >= 65 ? 0 : pct >= 40 ? 1 : pct >= 20 ? 2 : 3;
  box.className = `diff-chip d${lvl}`;
  box.innerHTML = `<b>${T.diffLevels[lvl]}</b><span>${(ARCHIVE || REMATCH ? T.diffThen : T.diffToday)(pct, g.players)}</span>`;
  box.hidden = false;
}
// Si vuelves y hay algo que no has visto, se abre una vez. Nunca a mitad de combate ni en una repetición, y a quien
// llega por primera vez no se le molesta: para esos casos queda el botón "!" parpadeando.
if (hasNews() && ls.get('redle:welcome') && !REPLAY && !PRACTICE && !midDay) openNews();
