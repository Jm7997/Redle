// Pelipper: cada día, nada más cambiar el reto (00:00 en España), abre en el foro ⭐-reto-del-día de Discord un hilo con
// el reto del día; y los lunes, además, el resumen de la semana. Lo lanza .github/workflows/pelipper.yml; las URL de
// los webhooks van en los secretos DISCORD_WEBHOOK (foro) y DISCORD_NEWS_WEBHOOK (novedades, opcional).
//   DISCORD_WEBHOOK=... node scripts/pelipper.mjs [--force] [--weekly]
//   --force: publica aunque sea por la noche · --weekly: publica también el resumen semanal aunque no sea lunes
// Los textos, como los diría Pelipper: cercanos, sin relleno y sin una lluvia de emojis.
import {today, dayNumber, retoOpen, retoBoss, ruleFor, BOSSES, doublesOpen, duoOf, rotationAt, rematchOn, activeIds, debutOn, RETO, NORMAL} from '../src/game.js';
import {TAGLINES} from '../src/roster.js';
import {dailyStats, dailyTop, weeklyReto, currentPoll} from '../src/stats.js';
import {SD, FOOTER, post, madridHour} from './discord.mjs';

const ROLE_RETO = '1567593447614062702', ROLE_DOBLES = '1567593641860399124'; // 🔔 Reto del día, 🔔 Dobles del domingo
const RULES = {inverse: 'Combate inverso', trickroom: 'Espacio Raro', gravity: 'Gravedad', sun: 'Sol', rain: 'Lluvia', sand: 'Tormenta de arena', snow: 'Nieve'};
const RULES_EN = {inverse: 'Inverse Battle', trickroom: 'Trick Room', gravity: 'Gravity', sun: 'Sun', rain: 'Rain', sand: 'Sandstorm', snow: 'Snow'};

// Una sola ejecución al día, justo después de medianoche, pero GitHub puede retrasarla horas (el 5-11 llegó 3 h tarde):
// publica el reto del día que sea, salvo que de algún modo se lance aún la víspera por la noche.
const hour = madridHour();
if (hour >= 20 && !process.argv.includes('--force')) { console.log(`Son las ${hour}:xx en Madrid: es la víspera, nada que publicar.`); process.exit(); }

const date = today();
if (!retoOpen(date)) { console.log(`${date}: el reto del día aún no ha empezado.`); process.exit(); }
const shift = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const pct = (w, p) => Math.round(100 * w / p);
const fmt = (d, lang) => new Date(d + 'T12:00:00Z').toLocaleDateString(lang, {day: 'numeric', month: 'long', timeZone: 'UTC'});
const names = ids => ids.map(id => BOSSES[id].name).join(', ');

// ---------- el reto del día ----------
const n = dayNumber(date), boss = BOSSES[retoBoss(date)], rule = ruleFor(date, boss.id), sunday = doublesOpen(date);
const rematch = rematchOn(boss.id, date), tag = TAGLINES[boss.id];
const fields = [];
// El día que cambia la rotación de campeones: quién vuelve, quién descansa y quién trae su equipo de revancha.
const season = rotationAt(date);
if (season?.from === date) {
  const had = new Set(activeIds(shift(date, -1))), fresh = season.order.filter(id => !had.has(id));
  const arrive = fresh.filter(id => debutOn(id, date)), back = fresh.filter(id => !arrive.includes(id)), rest = [...had].filter(id => !season.order.includes(id));
  fields.push({name: 'Cambian los campeones · New rotation', value: [
    arrive.length && `Llegan · New: **${names(arrive)}**`,
    back.length && `Vuelven · Back: **${names(back)}**`,
    rest.length && `Se toman un descanso · Resting: **${names(rest)}**`,
    season.rematch.length && `Con su equipo de revancha · Rematch team: **${names(season.rematch)}**`,
  ].filter(Boolean).join('\n') + `\nHasta el ${fmt(season.to, 'es')} · Until ${fmt(season.to, 'en')}`});
}
if (RULES[rule]) fields.push({name: 'Regla del día · Rule of the day', value: `${RULES[rule]} · ${RULES_EN[rule]}`, inline: true});
if (sunday) fields.push({name: 'Es domingo · Sunday doubles', value: `Combate Doble contra **${duoOf(date).name}** · Double Battle`, inline: true});
// Cómo fue el reto de ayer en cada modo, y el más rápido en Difícil (con su apodo, el mismo que sale en el top del
// juego). Si las estadísticas no responden, se publica igual sin el resumen.
const prev = shift(date, -1);
try {
  const all = retoOpen(prev) ? await dailyStats(prev) : null, normal = all?.[NORMAL.id], hard = all?.[RETO.id];
  if (normal?.players || hard?.players) {
    const line = (label, g) => g?.players && `${label}: ${g.players} ${g.players === 1 ? 'entrenador' : 'entrenadores'}, ganó el ${pct(g.wins, g.players)} %`;
    const best = (await dailyTop(prev, RETO.id))?.find(r => r.won);
    fields.push({name: 'Ayer · Yesterday', value: [`**${BOSSES[retoBoss(prev)].name}**`, line('Normal', normal), line('Difícil', hard),
      best && `Más rápido en Difícil · Fastest on Hard: **${best.nickname || 'Anónimo'}** (${best.turns} turnos)`].filter(Boolean).join('\n')});
  }
} catch (e) { console.log('Sin resumen de ayer:', e.message); }
// El día que se abre una encuesta nueva, Pelipper la anuncia.
try {
  const p = await currentPoll();
  if (p?.is_open && p.opens === date) fields.push({name: 'Encuesta de Pelipper · Poll', value: `**${p.question_es}**\n${p.question_en}\nSe vota en Redle · Vote on Redle`});
} catch (e) { console.log('Sin encuesta:', e.message); }

await post({
  forum: true,
  thread: `#${n} · ${boss.name}${rematch ? ' (revancha)' : ''}`,
  content: `<@&${ROLE_RETO}>${sunday ? ` <@&${ROLE_DOBLES}>` : ''} Pelipper trae el reto de hoy.`,
  allowed_mentions: {roles: [ROLE_RETO, ...(sunday ? [ROLE_DOBLES] : [])]},
  embeds: [{
    title: `Reto #${n}: ${boss.name}`,
    url: 'https://redle.pages.dev/',
    description: `${tag.es}${rematch ? ` ${TAGLINES.rematch.es}` : ''}\n\nEl mismo equipo para todo el mundo, en **Normal** (tu equipo bien entrenado) o en **Difícil** (sin EVs), con tres intentos en cada uno. Cuéntanos aquí qué tal te ha ido; si das la estrategia, mejor entre ||spoilers||.\n\n_${tag.en}${rematch ? ` ${TAGLINES.rematch.en}` : ''} Same team for everyone, on Normal or Hard, three tries each._`,
    color: 0xffcb05,
    thumbnail: {url: `${SD}sprites/trainers/${boss.id}.png`},
    fields,
    footer: {text: FOOTER},
  }],
});
console.log(`Publicado el reto #${n} (${boss.name}).`);

// ---------- los lunes, el resumen de la semana (de lunes a domingo) ----------
const monday = new Date(Date.parse(date + 'T12:00:00Z')).getUTCDay() === 1;
if (monday || process.argv.includes('--weekly')) {
  try {
    const from = shift(date, -7), to = shift(date, -1);
    const [hard, normal] = await Promise.all([weeklyReto(from, to, RETO.id), weeklyReto(from, to, NORMAL.id)]);
    const byDay = new Map();
    for (const [mode, w] of [['hard', hard], ['normal', normal]]) for (const d of w?.days || []) if (d.players) byDay.set(d.day, {...byDay.get(d.day), [mode]: d});
    const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
    if (days.length) {
      const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
      const dow = d => DOW[new Date(Date.parse(d + 'T12:00:00Z')).getUTCDay()];
      const games = days.flatMap(([, v]) => Object.values(v)), players = games.reduce((a, d) => a + d.players, 0), wins = games.reduce((a, d) => a + d.wins, 0);
      const won = (label, d) => d && `${label} ${pct(d.wins, d.players)} % de ${d.players}`;
      const hardDays = days.filter(([, v]) => v.hard), hardest = hardDays.length && hardDays.reduce((a, b) => (pct(b[1].hard.wins, b[1].hard.players) < pct(a[1].hard.wins, a[1].hard.players) ? b : a));
      const medals = ['🥇', '🥈', '🥉'], top = (w, label) => (w?.champs || []).slice(0, 3).length
        ? [{name: label, value: w.champs.slice(0, 3).map((c, i) => `${medals[i]} **${c.nickname}**: ${c.wins} ${c.wins === 1 ? 'reto' : 'retos'}`).join('\n')}] : [];
      await post({
        thread: `Resumen de la semana · ${from.slice(8)}/${from.slice(5, 7)} – ${to.slice(8)}/${to.slice(5, 7)}`,
        embeds: [{
          title: 'Así fue la semana en Redle · Weekly recap',
          url: 'https://redle.pages.dev/',
          description: `Ganó el… · Won by…\n${days.map(([d, v]) => `**${dow(d)} ${+d.slice(8)}** · ${BOSSES[retoBoss(d)].name}: ${[won('Normal', v.normal), won('Difícil', v.hard)].filter(Boolean).join(' · ')}`).join('\n')}`,
          color: 0x2a75bb,
          fields: [
            {name: 'La semana · The week', value: `${players} combates en el reto del día, ${wins} victorias (${pct(wins, players)} %)`},
            ...(hardest ? [{name: 'El más duro · The toughest', value: `**${BOSSES[retoBoss(hardest[0])].name}** el ${dow(hardest[0])} ${+hardest[0].slice(8)}: en Difícil solo ganó el ${pct(hardest[1].hard.wins, hardest[1].hard.players)} %`}] : []),
            ...top(hard, 'Más retos ganados en Difícil · Most wins on Hard'),
            ...top(normal, 'Más retos ganados en Normal · Most wins on Normal'),
            {name: '​', value: '_Ponte un apodo en tu tarjeta de entrenador para salir aquí._'},
          ],
          footer: {text: FOOTER},
        }],
      });
      console.log(`Publicado el resumen de la semana ${from} – ${to}.`);
    }
  } catch (e) { console.log('Sin resumen semanal:', e.message); }
}
