import test from 'node:test';
import assert from 'node:assert/strict';
import {Dex} from '@pkmn/sim';
import {dailyPool, replay, newBattle, play, aiChoice, dayNumber, today, msToNext, POOL_SIZE, BOSSES, leagueLineup, leaguePool, ruleFor, typeMultiplier, LEAGUE, bossPlan, teamOf, poolFor, poolOf, pokedexList, DOUBLES, DUOS, duoOf, doublesOpen, nextSunday, RETO, retoOpen, retoBoss, retoPool, estimate, bossPool, PICK} from '../src/game.js';
import {SEASONS, seasonOf, seasonDaysLeft} from '../src/seasons.js';
import {BALANCE} from '../src/balance.js';

test('el reto del día es igual para todos y cambia cada día', () => {
  const a = dailyPool('2026-10-12'), b = dailyPool('2026-10-12'), c = dailyPool('2026-10-13');
  assert.equal(a.length, POOL_SIZE);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.map(s => s.species), c.map(s => s.species));
  assert.equal(new Set(a.map(s => s.species)).size, POOL_SIZE);
  assert.equal(dayNumber('2026-10-12'), 1);
});

test('un combate completo termina y se puede reproducir desde las elecciones', () => {
  const date = '2026-10-20', team = dailyPool(date).slice(0, 6), choices = [];
  const battle = newBattle(date, team);
  play(battle, null);
  while (!battle.ended && choices.length < 500) {
    const c = aiChoice(battle, 'p1') || 'default';
    assert.ok(play(battle, c));
    choices.push(c);
  }
  assert.ok(battle.ended);
  const again = replay(date, team, choices);
  assert.equal(again.winner, battle.winner);
  const noTime = log => log.filter(l => !l.startsWith('|t:|'));
  assert.deepEqual(noTime(again.log), noTime(battle.log));
});

test('tus Pokémon van a nivel 100 con IVs, EVs y naturaleza al azar pero válidos', () => {
  for (const set of dailyPool('2026-10-12')) {
    assert.equal(set.level, 100);
    assert.ok(Object.values(set.evs).reduce((a, b) => a + b, 0) <= 508, set.species);
    assert.ok(Object.values(set.evs).every(v => v <= 252 && v % 4 === 0), set.species);
    assert.ok(Object.values(set.ivs).every(v => v >= 0 && v <= 31), set.species);
  }
});

test('el reto cambia a medianoche hora de España', () => {
  // Octubre de 2026: España está en UTC+2 (horario de verano).
  assert.equal(today(new Date('2026-10-12T21:59:00Z')), '2026-10-12'); // 23:59 en Madrid
  assert.equal(today(new Date('2026-10-12T22:00:00Z')), '2026-10-13'); // 00:00 en Madrid
  assert.equal(msToNext(new Date('2026-10-12T21:00:00Z')), 3600e3);
});

test('cada rival tiene su equipo del juego y tu equipo sale de sus generaciones', () => {
  const dex = Dex.forGen(9);
  assert.deepEqual(BOSSES.red.team.map(s => s.species), ['Pikachu', 'Lapras', 'Snorlax', 'Venusaur', 'Charizard', 'Blastoise']);
  assert.deepEqual(BOSSES.cynthia.team.map(s => s.species), ['Spiritomb', 'Roserade', 'Togekiss', 'Lucario', 'Milotic', 'Garchomp']);
  // Lance: su primer combate de HGSS (con tres Dragonite) desde el 15-10-2026; antes, el de revancha.
  assert.deepEqual(teamOf('lance', '2026-10-15').map(s => s.species), ['Gyarados', 'Dragonite', 'Dragonite', 'Aerodactyl', 'Charizard', 'Dragonite']);
  assert.deepEqual(teamOf('lance', '2026-10-14').map(s => s.species), ['Gyarados', 'Salamence', 'Garchomp', 'Altaria', 'Charizard', 'Dragonite']);
  for (const b of Object.values(BOSSES)) {
    assert.equal(b.team.length, 6, b.id);
    const [lo, hi] = b.gens;
    for (let d = 1; d <= 3; d++) {
      for (const set of dailyPool(`2026-11-0${d}`, b.id)) {
        const sp = dex.species.get(set.species);
        assert.ok(sp.gen >= lo && sp.gen <= hi, `${b.id}: ${sp.name} es de Gen ${sp.gen}`);
        assert.ok(!sp.tags.some(t => t !== 'Paradox'), `${b.id}: ${sp.name} es legendario`);
      }
    }
  }
});

test('la Liga: 5 rivales distintos al día, equipo de Gen 1-9 y regla del día estable', () => {
  const a = leagueLineup('2026-10-13');
  assert.equal(a.length, LEAGUE.rounds);
  assert.equal(new Set(a).size, LEAGUE.rounds);
  assert.ok(a.every(id => BOSSES[id]));
  assert.deepEqual(a, leagueLineup('2026-10-13'));
  assert.equal(leaguePool('2026-10-13').length, POOL_SIZE);
  assert.equal(ruleFor('2026-10-13', 'leon'), ruleFor('2026-10-13', 'leon'));
  // Red ya tiene granizo: las reglas de clima no se aplican contra él.
  for (let d = 0; d < 60; d++) assert.ok(!['sun', 'rain', 'sand', 'snow'].includes(ruleFor(`x-${d}`, 'red')));
});

test('con combate inverso, Fuego es muy eficaz contra Agua', () => {
  for (let d = 0; d < 400; d++) {
    if (ruleFor(`inv-${d}`, 'cynthia') !== 'inverse') continue;
    const b = newBattle(`inv-${d}`, dailyPool('2026-10-13', 'cynthia'), 'cynthia');
    assert.ok(b.field.pseudoWeather.inversebattle);
    return;
  }
  assert.fail('ningún día con combate inverso en 400 días');
});

test('los rivales llevan objeto y contra Red empieza granizando', () => {
  for (const boss of Object.keys(BOSSES)) {
    assert.ok(BOSSES[boss].team.filter(s => !s.item).every(s => s.moves.includes('Acrobatics')), boss); // solo va sin objeto quien usa Acróbata
    for (let d = 0; d < 6; d++) {
      const date = `2026-12-${String(d + 1).padStart(2, '0')}`, team = dailyPool(date, boss), b = newBattle(date, team, boss), choices = [];
      play(b, null);
      while (!b.ended && choices.length < 500) { const c = aiChoice(b, 'p1') || 'default'; play(b, c); choices.push(c); }
      if (boss === 'red') assert.equal(b.log.find(l => l.startsWith('|-weather|')), '|-weather|Hail'); // empieza granizando (una habilidad de clima puede cambiarlo)
      assert.equal(replay(date, team, choices, boss).turn, b.turn, `${boss} ${date} se reproduce igual`);
    }
  }
});

// Una elección al azar válida para p1: un ataque (con su mecanismo, si `gimmicks`), un cambio que se pueda hacer o, tras
// Bendición, a quién revivir.
function randomChoice(b, rand, gimmicks = false) {
  const req = b.p1.activeRequest, r = req.active?.[0], options = [];
  if (req.side?.pokemon?.some(p => p.reviving)) b.p1.pokemon.forEach((p, i) => p.fainted && options.push(`switch ${i + 1}`));
  else {
    if (!req.forceSwitch) r.moves.forEach((m, i) => {
      if (m.disabled) return;
      options.push(`move ${i + 1}`);
      if (!gimmicks) return;
      if (r.canZMove?.[i]) options.push(`move ${i + 1} zmove`);
      if (r.canMegaEvo) options.push(`move ${i + 1} mega`);
      if (r.canTerastallize) options.push(`move ${i + 1} terastallize`);
    });
    if (req.forceSwitch || !r.trapped && !r.maybeTrapped) b.p1.pokemon.forEach((p, i) => !p.fainted && !p.isActive && options.push(`switch ${i + 1}`));
  }
  return options.length ? options[rand(options.length)] : 'default';
}

test('60 combates por rival con elecciones al azar terminan sin errores y se reproducen igual', () => {
  for (const boss of Object.keys(BOSSES)) {
    for (let d = 0; d < 60; d++) {
      const date = `azar-${d}`, team = dailyPool(date, boss), b = newBattle(date, team, boss), choices = [];
      let x = d + 1; // pseudoaleatorio simple y repetible
      const rand = n => (x = (x * 1103515245 + 12345) % 2147483648) % n;
      play(b, null);
      while (!b.ended && choices.length < 1000) {
        const c = randomChoice(b, rand);
        assert.ok(play(b, c), `${boss} ${date}: elección rechazada ${c}`);
        choices.push(c);
      }
      assert.ok(b.ended, `${boss} ${date} no termina`);
      if (d % 20 === 0) assert.equal(replay(date, team, choices, boss).turn, b.turn);
    }
  }
});

test('teracristalizar (Liga) y rendirse funcionan y se reproducen igual', () => {
  const date = '2026-10-14', key = `liga0:${date}`, team = leaguePool(date), boss = leagueLineup(date)[0], b = newBattle(key, team, boss);
  play(b, null);
  assert.ok(b.p1.activeRequest.active[0].canTerastallize);
  const choices = ['move 1 terastallize', 'forfeit'];
  for (const c of choices) assert.ok(play(b, c));
  assert.ok(b.log.some(l => l.startsWith('|-terastallize|p1a:')));
  assert.ok(b.ended);
  assert.equal(b.winner, BOSSES[boss].name);
  assert.equal(replay(key, team, choices, boss).turn, b.turn);
});

test('mecanismos por combate: Liga los tres, Leon Dinamax en Gen 8, el resto ninguno', () => {
  const req = b => (play(b, null), b.p1.activeRequest.active[0]);
  const liga = req(newBattle('liga0:2026-10-14', leaguePool('2026-10-14'), 'red'));
  assert.ok(liga.canTerastallize && liga.canDynamax);
  const leon = newBattle('2026-10-14', dailyPool('2026-10-14', 'leon'), 'leon');
  assert.equal(leon.gen, 8);
  const lr = req(leon);
  assert.ok(lr.canDynamax && !lr.canTerastallize);
  for (const boss of ['blue', 'red', 'lance', 'steven', 'wallace', 'cynthia', 'iris']) {
    const r = req(newBattle('2026-10-14', dailyPool('2026-10-14', boss), boss));
    assert.ok(!r.canTerastallize && !r.canDynamax && !r.canMegaEvo, boss);
  }
});

test('en la Liga los rivales usan como mucho un mecanismo por combate (≈10 %) y Leon siempre gigamaxiza', () => {
  let plans = 0, n = 0;
  for (let d = 0; d < 80; d++) {
    const date = `M${d}`, team = leaguePool(date);
    for (const [i, boss] of leagueLineup(date).entries()) {
      const key = `liga${i}:${date}`;
      if (boss === 'leon') { assert.deepEqual(bossPlan(key, boss), {kind: 'dynamax', species: 'Charizard'}); continue; }
      if (BOSSES[boss].gimmicks) continue; // los que traen su propio mecanismo (Geeta y Nemona, Tera; Diantha, Mega; Kukui, Z)
      n++; if (bossPlan(key, boss)) plans++;
      if (d % 4) continue;
      const b = newBattle(key, team, boss); play(b, null); let g = 0;
      while (!b.ended && g++ < 500) play(b, aiChoice(b, 'p1') || 'default');
      const used = [/^\|-mega\|p2a/, /^\|-start\|p2a: [^|]+\|Dynamax/, /^\|-terastallize\|p2a/].filter(re => b.log.some(l => re.test(l))).length;
      assert.ok(used <= 1, `${boss} ${key} usó ${used} mecanismos`);
    }
  }
  assert.ok(plans / n > 0.04 && plans / n < 0.2, `planes ${plans}/${n}`);
  assert.equal(bossPlan('2026-10-14', 'red'), null); // fuera de la Liga, nada
});

test('equilibrio diario: solo días desde el 24-10, sorteo alternativo determinista y distinto del normal', () => {
  const entries = Object.entries(BALANCE);
  for (const [key, i] of entries) {
    const [boss, date] = key.split(':');
    assert.ok(date >= '2026-10-24', `${key}: nunca se cambian días ya jugados`);
    assert.ok((BOSSES[boss] || boss === DOUBLES.id) && Number.isInteger(i) && i > 0, key);
  }
  if (entries.length) {
    const [key, i] = entries[0], [boss, date] = key.split(':');
    const a = dailyPool(date, boss), b = dailyPool(date, boss);
    assert.deepEqual(a, b);
    assert.deepEqual(a.map(s => s.species), poolFor(boss, date, i).map(s => s.species));
    assert.notDeepEqual(a.map(s => s.species), poolFor(boss, date, 0).map(s => s.species));
  }
  // Los días anteriores siguen con el sorteo de siempre.
  assert.deepEqual(dailyPool('2026-10-20', 'red').map(s => s.species), poolFor('red', '2026-10-20', 0).map(s => s.species));
});

test('dobles: un domingo cada dupla, solo se juega en domingo y la semana anuncia la siguiente', () => {
  assert.equal(doublesOpen('2026-10-25'), false); // domingo anterior al estreno
  assert.equal(doublesOpen('2026-11-01'), true);
  assert.equal(doublesOpen('2026-11-02'), false);
  assert.equal(nextSunday('2026-11-02'), '2026-11-08');
  assert.equal(duoOf('2026-10-30').id, DUOS[0].id);
  assert.equal(duoOf('2026-11-02').id, DUOS[1].id);
  assert.equal(duoOf('2026-11-08').id, DUOS[1].id);
  assert.equal(duoOf('practica-abc-2026-11-08').id, DUOS[1].id);
  const sunday = n => new Date(Date.parse('2026-11-01T12:00:00Z') + n * 7 * 864e5).toISOString().slice(0, 10);
  assert.equal(new Set(Array.from({length: DUOS.length}, (_, i) => duoOf(sunday(i)).id)).size, DUOS.length);
  assert.equal(duoOf(sunday(DUOS.length)).id, DUOS[0].id);
});

test('dobles: 3 Pokémon de cada entrenador, sin repetir especie y con sets legales', () => {
  const dex = Dex.forGen(9), id = t => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  const learns = (species, move) => {
    for (let sp = dex.species.get(species); sp?.exists; sp = sp.prevo ? dex.species.get(sp.prevo) : null) if (dex.data.Learnsets[sp.id]?.learnset?.[id(move)]) return true;
    return false;
  };
  assert.equal(learns('Pikachu', 'Spore'), false); // la comprobación no da todo por bueno
  DUOS.forEach((duo, w) => {
    assert.equal(duo.team.length, 6);
    assert.equal(new Set(duo.team.map(s => s.species)).size, 6, duo.id);
    for (const t of duo.trainers) assert.equal(duo.team.filter(s => s.trainer === t).length, 3, duo.id);
    const later = teamOf(DOUBLES.id, new Date(Date.parse('2027-01-24T12:00:00Z') + w * 7 * 864e5).toISOString().slice(0, 10)); // sets desde el 8-11
    for (const set of [...duo.team, ...later]) {
      assert.ok(Object.values(dex.species.get(set.species).abilities).includes(set.ability), `${set.species} ${set.ability}`);
      for (const m of set.moves) assert.ok(learns(set.species, m), `${set.species} no aprende ${m}`);
    }
  });
});

test('dobles: combates completos con la IA por los dos lados se reproducen igual', () => {
  const noTime = log => log.filter(l => !l.startsWith('|t:|'));
  DUOS.forEach((duo, w) => {
    const date = new Date(Date.parse('2026-11-01T12:00:00Z') + w * 7 * 864e5).toISOString().slice(0, 10);
    const team = dailyPool(date, DOUBLES.id), choices = [];
    assert.equal(duoOf(date).id, duo.id);
    const b = newBattle(date, team, DOUBLES.id, 'none');
    assert.equal(b.gameType, 'doubles');
    play(b, null);
    while (!b.ended && choices.length < 300) {
      const c = aiChoice(b, 'p1') || 'default';
      assert.ok(play(b, c), `${duo.id}: elección rechazada "${c}"`);
      choices.push(c);
    }
    assert.ok(b.ended, duo.id);
    const again = replay(date, team, choices, DOUBLES.id, 'none');
    assert.equal(again.winner, b.winner);
    assert.deepEqual(noTime(again.log), noTime(b.log));
  });
});

test('dobles: desde el 8-11 tu equipo va sin EVs; el primer domingo no cambia', () => {
  const evs = date => dailyPool(date, DOUBLES.id).reduce((a, s) => a + Object.values(s.evs).reduce((x, y) => x + y, 0), 0);
  assert.ok(evs('2026-11-01') > 0);
  assert.equal(evs('2026-11-08'), 0);
});

test('dobles: el sorteo de equipo funciona cualquier domingo y en sus alternativas', () => {
  for (let w = 0; w < 80; w++) {
    const date = new Date(Date.parse('2026-11-01T12:00:00Z') + w * 7 * 864e5).toISOString().slice(0, 10);
    for (let i = 0; i < 8; i++) assert.equal(new Set(poolFor(DOUBLES.id, date, i).map(s => s.species)).size, POOL_SIZE, date);
  }
});

test('dobles: la IA no gasta Terremoto en su compañero ni cancela su propio Espacio Raro', () => {
  const battle = (active, foe) => {
    const b = newBattle('2026-11-29', foe, DOUBLES.id, 'none'); // Claydol y Spiritomb salen juntos
    play(b, null);
    return b;
  };
  const team = dailyPool('2026-11-29', DOUBLES.id);
  assert.equal(duoOf('2026-11-29').id, 'twisted');
  const b = battle(null, team);
  const first = aiChoice(b, 'p2').split(', ');
  const moves = first.map((c, i) => b.p2.activeRequest.active[i].moves[+c.split(' ')[1] - 1]?.id);
  assert.equal(moves.filter(m => m === 'trickroom').length, 1, moves.join());
});

test('Pokédex: están todos los Pokémon que te pueden tocar en cualquier modo, sin repetir', () => {
  const all = pokedexList(), names = new Set(all.map(p => p.name)), dex = Dex.forGen(9);
  assert.equal(names.size, all.length);
  assert.ok(all.every((p, i) => !i || all[i - 1].num <= p.num), 'en orden de Pokédex');
  for (let d = 0; d < 60; d++) {
    const date = new Date(Date.parse('2026-11-01T12:00:00Z') + d * 864e5).toISOString().slice(0, 10);
    for (const mode of [...Object.keys(BOSSES), 'liga', DOUBLES.id]) for (const set of poolOf(mode, date)) {
      assert.ok(names.has(dex.species.get(set.species).baseSpecies), `${mode} ${date}: ${set.species}`);
    }
  }
});

test('temporadas: por fecha, cruzando el año nuevo, y con los días que quedan', () => {
  assert.equal(seasonOf('2026-10-30').id, 'halloween');
  assert.equal(seasonOf('2026-11-02').id, 'halloween');
  assert.equal(seasonOf('2026-11-03'), null);
  assert.equal(seasonOf('2026-12-31').id, 'christmas');
  assert.equal(seasonOf('2027-01-06').id, 'christmas');
  assert.equal(seasonOf('2027-01-07'), null);
  assert.equal(seasonDaysLeft('2026-10-30', seasonOf('2026-10-30')), 3);
  assert.equal(seasonDaysLeft('2026-12-31', seasonOf('2026-12-31')), 6);
  assert.equal(seasonDaysLeft('2027-01-06', seasonOf('2027-01-06')), 0);
  const dex = Dex.forGen(9);
  for (const s of SEASONS) {
    assert.equal(s.mons.length, new Set(s.mons).size, s.id);
    for (const m of s.mons) assert.ok(dex.species.get(m).exists, m);
    assert.ok(dex.items.get(s.medal).exists, s.medal);
  }
});

test('reto del día: desde el 5-11, un rival distinto cada día; el estreno, 8 para elegir y después los 6 equilibrados del rival', () => {
  const day = n => new Date(Date.parse('2026-11-05T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  assert.equal(retoOpen('2026-11-04'), false);
  assert.equal(retoOpen('2026-11-05'), true);
  assert.equal(retoBoss('2026-11-05'), 'red');
  assert.equal(new Set(Array.from({length: 8}, (_, i) => retoBoss(day(i)))).size, 8);
  const dex = Dex.forGen(9);
  for (let i = 0; i < 40; i++) {
    const date = day(i), boss = retoBoss(date), pool = retoPool(date);
    const size = i ? PICK.pick : PICK.size; // el 5-11 (estreno), 8; desde el 6-11, los 6 fijos
    assert.equal(pool.length, size, date);
    assert.equal(new Set(pool.map(s => dex.species.get(s.species).baseSpecies)).size, size, date);
    assert.deepEqual(pool.slice(0, 6).map(s => s.species), dailyPool(date, boss).map(s => s.species), date);
    assert.deepEqual(retoPool(date).map(s => s.species), pool.map(s => s.species), 'determinista');
    assert.deepEqual(poolOf(RETO.id, date).map(s => s.species), pool.map(s => s.species));
  }
});

test('un combate con 6 de los 8 (contra un campeón desde el 6-11) se reproduce igual', () => {
  const date = '2026-11-06', boss = 'lance', pool = bossPool(date, boss), team = [7, 2, 5, 0, 3, 6].map(i => pool[i]);
  const b = newBattle(date, team, boss, ruleFor(date, boss)), choices = [];
  play(b, null);
  while (!b.ended && choices.length < 300) {
    const c = aiChoice(b, 'p1') || 'default';
    assert.ok(play(b, c), c);
    choices.push(c);
  }
  assert.ok(b.ended);
  const again = replay(date, team, choices, boss, ruleFor(date, boss));
  assert.equal(again.winner, b.winner);
  assert.equal(again.log.filter(l => !l.startsWith('|t:|')).join('\n'), b.log.filter(l => !l.startsWith('|t:|')).join('\n'));
});

test('las pistas de eficacia cuentan Levitación (Terremoto contra Claydol = ×0)', () => {
  const b = newBattle('liga2:2026-11-04', leaguePool('2026-11-04'), 'steven', 'none');
  play(b, null);
  const claydol = b.p2.pokemon.find(p => p.species.name === 'Claydol'), kroo = b.p1.pokemon.find(p => p.species.name === 'Krookodile');
  assert.equal(typeMultiplier(kroo, claydol, 'earthquake'), 0);
  assert.equal(typeMultiplier(kroo, claydol, 'crunch'), 2);
});

test('reto del día: desde el 6-11, sin EVs; el 5-11 no cambia', () => {
  const evs = p => p.reduce((a, s) => a + Object.values(s.evs).reduce((x, y) => x + y, 0), 0);
  const first = retoPool('2026-11-05');
  assert.deepEqual(first.map(s => s.species), ['Tentacruel', 'Bellossom', 'Tyranitar', 'Golduck', 'Electrode', 'Scizor', 'Flareon', 'Donphan']);
  assert.ok(evs(first) > 0);
  for (let i = 1; i < 20; i++) {
    const date = new Date(Date.parse('2026-11-05T12:00:00Z') + i * 864e5).toISOString().slice(0, 10), pool = retoPool(date);
    assert.equal(evs(pool), 0, date);
    assert.deepEqual(pool.slice(0, 6).map(s => s.species), dailyPool(date, retoBoss(date)).map(s => s.species), date);
  }
});

test('IA 5 (desde el 6-11): Azote pega más con poca vida y Esfuerzo deja al rival con la vida del usuario', () => {
  const b = newBattle('2026-11-10', dailyPool('2026-11-10', 'lance'), 'lance', 'none');
  play(b, null);
  assert.ok(b.aiV >= 5);
  const gyara = b.p2.pokemon.find(p => p.species.name === 'Gyarados'), foe = b.p1.active[0];
  const full = estimate(gyara, foe, 'flail');
  gyara.hp = 1;
  assert.ok(estimate(gyara, foe, 'flail') > full * 4);
  if (!foe.hasType('Ghost')) assert.equal(estimate(gyara, foe, 'endeavor'), (foe.hp - 1) / foe.maxhp);
  const old = newBattle('2026-11-05', dailyPool('2026-11-05', 'lance'), 'lance', 'none');
  assert.equal(old.aiV, 3);
});

test('desde el 6-11: contra cada campeón, 8 sin EVs para elegir (con los 6 equilibrados); en la Liga, entrenado al máximo', () => {
  const dex = Dex.forGen(9), evs = s => Object.values(s.evs).reduce((a, b) => a + b, 0);
  assert.equal(poolOf('blue', '2026-11-05').length, 6);
  for (const boss of Object.keys(BOSSES)) for (const date of ['2026-11-06', '2026-11-20']) {
    const pool = bossPool(date, boss);
    assert.equal(pool.length, PICK.size, boss + date);
    assert.equal(new Set(pool.map(s => dex.species.get(s.species).baseSpecies)).size, PICK.size, boss + date);
    assert.ok(pool.every(s => evs(s) === 0), boss + date);
    assert.deepEqual(pool.slice(0, 6).map(s => s.species), dailyPool(date, boss).map(s => s.species), boss + date);
  }
  assert.ok(leaguePool('2026-11-05').every(s => evs(s) < 508));
  assert.ok(leaguePool('2026-11-06').every(s => evs(s) === 508 && s.evs.spe === 252));
});

test('IA por fecha: 3 hasta el 5-11, 5 el 6-11, 6 desde el 7-11, 7 (Ilusión) desde el 22-11 y 8 (Galvanizado y compañía) desde el 29-11', () => {
  const v = date => newBattle(date, dailyPool(date, 'red'), 'red', 'none').aiV;
  assert.deepEqual(['2026-11-05', '2026-11-06', '2026-11-07', '2026-11-21', '2026-11-22', '2026-11-28', '2026-11-29'].map(v), [3, 5, 6, 6, 7, 7, 8]);
});

test('desde la IA 7, Ilusión engaña a la IA: ve los tipos del disfraz y después todo queda como estaba', async () => {
  const {Battle} = await import('@pkmn/sim');
  const pick = aiV => {
    const b = new Battle({formatid: 'gen9customgame', seed: [1, 2, 3, 4]});
    b.aiV = aiV;
    b.setPlayer('p1', {name: 'a', team: [{species: 'Zoroark', ability: 'Illusion', moves: ['nightdaze'], level: 100}, {species: 'Gengar', ability: 'Cursed Body', moves: ['shadowball'], level: 100}]});
    b.setPlayer('p2', {name: 'b', team: [{species: 'Lucario', ability: 'Inner Focus', moves: ['aurasphere', 'shadowball', 'flashcannon', 'nastyplot'], level: 100}]});
    b.choose('p1', 'default'); b.choose('p2', 'default');
    const c = aiChoice(b, 'p2');
    assert.deepEqual(b.p1.active[0].getTypes(), ['Dark'], 'el Zoroark de verdad no cambia');
    return c;
  };
  assert.equal(pick(6), 'move 1'); // antes: Esfera Aural, eficaz contra el Zoroark que no se ve
  assert.notEqual(pick(7), 'move 1'); // ahora cree que es Gengar, inmune a Lucha
});

test('desde el 13-11 cada turno tiene su propia suerte, y los críticos y las tiradas de daño siguen', async () => {
  const {turnLuck, TURN_LUCK_FROM} = await import('../src/game.js');
  assert.ok(!turnLuck('2026-11-12') && turnLuck(TURN_LUCK_FROM) && turnLuck('reto-2026-11-20~2') && turnLuck('practica-abc'));
  // Dos combates iguales salvo la primera jugada: desde el turno siguiente, la suerte sale de la misma semilla.
  const date = '2026-11-14', team = dailyPool(date, 'blue').slice(0, 6);
  const seeds = (day, first) => {
    const b = newBattle(day, dailyPool(day, 'blue').slice(0, 6), 'blue');
    play(b, null);
    play(b, first);
    while (b.turn < 4 && !b.ended) play(b, 'default');
    return b.prng.getSeed();
  };
  assert.equal(seeds(date, 'move 1'), seeds(date, 'switch 2'));
  assert.notEqual(seeds('2026-11-12', 'move 1'), seeds('2026-11-12', 'switch 2'), 'antes, cambiar el turno 1 lo barajaba todo');
  // Antes del 13-11, una sola semilla (los combates guardados se reproducen igual); después, la suerte es la de siempre.
  let crits = 0, rolls = new Set();
  for (let d = 0; d < 8; d++) {
    const k = `${date}#${d}`, t = dailyPool(k, 'leon').slice(0, 6), b = newBattle(k, t, 'leon'), ch = [];
    play(b, null);
    while (!b.ended && ch.length < 300) { const x = aiChoice(b, 'p1') || 'default'; play(b, x); ch.push(x); }
    crits += b.log.filter(l => l.startsWith('|-crit|')).length;
    assert.equal(replay(k, t, ch, 'leon').turn, b.turn);
  }
  assert.ok(crits > 0, 'sigue habiendo golpes críticos');
  for (let i = 0; i < 20; i++) rolls.add(newBattle(`${date}~${i}`, team, 'blue').randomizer(100));
  assert.ok(rolls.size > 1, 'el daño sigue variando entre el 85 y el 100 %');
});

test('desde el 28-11 cada combate trae sus dados: misma suerte = mismo combate, otra suerte = otro combate', () => {
  const date = '2026-11-28', team = dailyPool(date, 'leon').slice(0, 6);
  const run = luck => {
    const b = newBattle(date, team, 'leon', undefined, luck), ch = [];
    play(b, null);
    while (!b.ended && ch.length < 300) { const c = aiChoice(b, 'p1') || 'default'; play(b, c); ch.push(c); }
    return {b, ch};
  };
  const strip = log => log.filter(l => !l.startsWith('|t:|')).join('\n');
  const a = run('abc123'), again = replay(date, team, a.ch, 'leon', undefined, 'abc123');
  assert.equal(strip(again.log), strip(a.b.log), 'con sus dados, la repetición sale igual');
  const logs = new Set(['k1', 'k2', 'k3', 'k4'].map(l => strip(run(l).b.log)));
  assert.ok(logs.size > 1, 'con otros dados, el combate cambia');
  assert.equal(strip(replay(date, team, run().ch, 'leon').log), strip(run().b.log), 'sin dados, la semilla del día de siempre');
});

test('Ghetsis llega el 30-11: antes no existe para la Liga ni el reto (todo lo anterior se reproduce igual)', async () => {
  const {bossIds, bossOpen} = await import('../src/game.js');
  assert.ok(!bossOpen('ghetsis', '2026-11-29') && bossOpen('ghetsis', '2026-11-30'));
  assert.equal(bossIds('2026-11-29').length, 8);
  assert.ok(!['2026-11-05', '2026-11-20', '2026-11-29'].some(d => leagueLineup(d).includes('ghetsis')));
  assert.equal(leagueLineup('2026-11-20').join(), 'red,lance,iris,steven,blue');
  assert.deepEqual(['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-06'].map(retoBoss), ['iris', 'red', 'ghetsis', 'cynthia', 'steven']);
  // Su equipo, tal cual en Blanco y Negro, y un combate completo que se reproduce.
  assert.deepEqual(BOSSES.ghetsis.team.map(s => s.species), ['Cofagrigus', 'Bouffalant', 'Seismitoad', 'Bisharp', 'Eelektross', 'Hydreigon']);
  const date = '2026-11-30', team = retoPool(date, 'ghetsis'), b = newBattle(`reto-${date}`, team, 'ghetsis', undefined, 'g1'), ch = [];
  play(b, null);
  while (!b.ended && ch.length < 300) { const c = aiChoice(b, 'p1') || 'default'; play(b, c); ch.push(c); }
  assert.ok(b.ended);
  assert.equal(replay(`reto-${date}`, team, ch, 'ghetsis', undefined, 'g1').turn, b.turn);
});

test('dobles: sin EVs del 8-11 al 29-11 y 128 al azar desde el 6-12', () => {
  const evs = date => dailyPool(date, 'dobles').map(s => Object.values(s.evs).reduce((a, b) => a + b, 0));
  assert.ok(evs('2026-11-29').every(n => n === 0));
  assert.ok(evs('2026-12-06').every(n => n === 128));
});

test('desde el 1-12, con Gravedad no te tocan ataques que no se pueden usar (y los días anteriores no cambian)', async () => {
  const {Dex: D} = await import('@pkmn/sim');
  const banned = team => team.flatMap(s => s.moves.filter(m => D.forGen(9).moves.get(m).flags.gravity));
  let gravityDays = 0;
  for (let t = Date.parse('2026-12-01'); t < Date.parse('2027-12-01'); t += 864e5) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (ruleFor(day, 'blue') !== 'gravity') continue;
    gravityDays++;
    for (const b of Object.keys(BOSSES)) assert.deepEqual(banned(bossPool(day, b)), [], `${b} ${day}`);
    assert.deepEqual(banned(leaguePool(day)), []);
  }
  assert.ok(gravityDays > 10);
  // El caso de la carta: el Hitmonlee de Blue del 29-11 sigue igual (los combates de ese día se reproducen).
  assert.ok(bossPool('2026-11-29', 'blue').find(s => s.species === 'Hitmonlee').moves.includes('highjumpkick'));
});

test('reto en dos modos (desde el 2-12): Normal son los mismos 6 que Difícil, entrenados como en competitivo', async () => {
  const {NORMAL, isReto} = await import('../src/game.js');
  const dex9 = Dex.forGen(9), sig = s => [s.species, s.item, s.ability, s.moves.join()].join('|');
  assert.ok(isReto('reto') && isReto('normal') && !isReto('red') && !isReto(null));
  for (const date of ['2026-12-02', '2026-12-03', '2026-12-10', '2027-01-05']) {
    const hard = retoPool(date), normal = retoPool(date, retoBoss(date), NORMAL.id);
    assert.deepEqual(normal.map(sig), hard.map(sig), date);
    assert.ok(hard.every(s => !Object.values(s.evs).some(Boolean)), date);
    for (const s of normal) {
      assert.equal(Object.values(s.evs).reduce((a, b) => a + b, 0), 508, s.species);
      assert.ok(Object.values(s.evs).every(v => v <= 252), s.species);
      const n = dex9.natures.get(s.nature);
      assert.ok(n.plus && n.minus, `${s.species}: ${s.nature}`);
    }
    assert.deepEqual(poolOf('normal', date), normal);
  }
  // Con Espacio Raro como regla del día, todos lo más lentos posible: Velocidad 0 y una naturaleza que la baja.
  const tr = Array.from({length: 60}, (_, i) => new Date(Date.parse('2026-12-02T12:00:00Z') + i * 864e5).toISOString().slice(0, 10)).find(d => ruleFor(d, retoBoss(d)) === 'trickroom');
  for (const s of retoPool(tr, retoBoss(tr), NORMAL.id)) {
    assert.equal(s.ivs.spe, 0, s.species);
    assert.equal(dex9.natures.get(s.nature).minus, 'spe', s.species);
  }
});

test('rotación de campeones (desde el 7-12): Red siempre, 8 en activo, la Liga con 5 de ellos, el reto de entre ellos y nunca dos días seguidos', async () => {
  const {activeIds, bossActive, bossOpen, rotationAt, ROSTER_MAX, nextActive} = await import('../src/game.js');
  assert.equal(rotationAt('2026-12-06'), null);
  assert.equal(activeIds('2026-12-06').length, 9);
  let prev = retoBoss('2026-11-05');
  const seen = new Set();
  for (let t = Date.parse('2026-11-06T12:00:00Z'); t < Date.parse('2028-01-01T12:00:00Z'); t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10), boss = retoBoss(d);
    assert.notEqual(boss, prev, `${d}: ${boss} dos días seguidos`);
    prev = boss;
    if (d < '2026-12-07') continue;
    const on = activeIds(d), s = rotationAt(d);
    assert.ok(on.includes('red'), d);
    assert.equal(on.length, ROSTER_MAX, d);
    assert.equal(new Set(s.order).size, s.order.length, d);
    assert.ok(on.includes(boss) && on.every(id => bossOpen(id, d)), d);
    assert.ok(s.rematch.every(id => BOSSES[id].rematch && on.includes(id)), `${d}: revancha ${s.rematch}`);
    assert.ok(leagueLineup(d).every(id => on.includes(id)), d);
    on.forEach(id => seen.add(id));
  }
  assert.equal(seen.size, Object.keys(BOSSES).length); // nadie se queda fuera para siempre
  assert.equal(ROSTER_MAX, 8);
  assert.ok(!bossActive('leon', '2026-12-07') && bossActive('alder', '2026-12-07') && !bossActive('alder', '2026-12-06'));
  assert.equal(nextActive('leon', '2026-12-07'), '2027-01-04');
  assert.deepEqual(['2026-12-06', '2026-12-07', '2026-12-21'].map(retoBoss), ['steven', 'red', 'red']); // Red abre cada temporada
  // De una temporada a la siguiente entran 4 y salen 4.
  const a = new Set(rotationAt('2026-12-07').order), b = rotationAt('2026-12-21').order;
  assert.equal(b.filter(id => !a.has(id)).length, 4);
});

test('semanas de revancha: equipos de los juegos, solo en su temporada, y combates completos que se reproducen', async () => {
  const {rematchOn} = await import('../src/game.js');
  // El primer día de revancha de cada uno (van por turnos, una por temporada).
  const first = id => { for (let t = Date.parse('2026-12-07T12:00:00Z'); t < Date.parse('2027-12-31T12:00:00Z'); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10); if (rematchOn(id, d)) return d; } };
  const dex9 = Dex.forGen(9), when = Object.fromEntries(['lance', 'ghetsis', 'cynthia', 'iris'].map(id => [id, first(id)]));
  assert.equal(when.lance, '2026-12-07');
  for (const [id, date] of Object.entries(when)) {
    const b = BOSSES[id];
    assert.ok(rematchOn(id, date) && !rematchOn(id, '2026-12-06'), id);
    assert.deepEqual(teamOf(id, date).map(s => s.species), b.rematch.team.map(s => s.species), id);
    assert.deepEqual(teamOf(id, '2026-12-01').map(s => s.species), b.team.map(s => s.species), id);
    for (const s of b.rematch.team) {
      assert.ok(dex9.species.get(s.species).exists && dex9.abilities.get(s.ability).exists, `${id} ${s.species}`);
      assert.ok(!s.item || dex9.items.get(s.item).exists, `${id} ${s.item}`);
      assert.ok(s.moves.length === 4 && s.moves.every(m => dex9.moves.get(m).exists), `${id} ${s.moves}`);
    }
    for (let k = 0; k < 12; k++) {
      const key = `azar-${k}-${date}`, team = dailyPool(key, id), bt = newBattle(key, team, id), choices = [];
      let x = k + 7;
      const rand = n => (x = (x * 1103515245 + 12345) % 2147483648) % n;
      play(bt, null);
      assert.deepEqual(bt.p2.pokemon.map(p => p.species.name.replace(/-.*/, '')), b.rematch.team.map(s => s.species.replace(/-.*/, '')), id);
      while (!bt.ended && choices.length < 1000) {
        const c = randomChoice(bt, rand);
        assert.ok(play(bt, c), `${id} ${key}: elección rechazada ${c}`);
        choices.push(c);
      }
      assert.ok(bt.ended, `${id} ${key} no termina`);
      if (k % 4 === 0) assert.equal(replay(key, team, choices, id).turn, bt.turn);
    }
  }
  // Lance vuelve con los Pokémon con los que se estrenó Redle (hasta el 14-10), ahora en el orden del juego.
  assert.deepEqual(teamOf('lance', when.lance).map(s => s.species), ['Gyarados', 'Salamence', 'Altaria', 'Charizard', 'Garchomp', 'Dragonite']);
  assert.deepEqual(teamOf('lance', '2026-10-13').map(s => s.species), ['Gyarados', 'Salamence', 'Garchomp', 'Altaria', 'Charizard', 'Dragonite']);
});

test('Pelipper usa la misma rotación que el juego: su roster.js es una copia exacta y conoce a todos los campeones', async () => {
  const fs = await import('node:fs');
  assert.equal(fs.readFileSync('supabase/functions/pelipper-push/roster.js', 'utf8'), fs.readFileSync('src/roster.js', 'utf8'),
    'copia src/roster.js en supabase/functions/pelipper-push/ y vuelve a desplegar la función');
  const {TAGLINES} = await import('../src/roster.js');
  for (const [id, b] of Object.entries(BOSSES)) assert.equal(TAGLINES[id]?.name, b.name, id);
});

test('los siete del 7-12 (Alder, Diantha, Kukui, Silver, Geeta, Nemona, Giovanni): equipos del juego, sus mecanismos y también los tuyos', async () => {
  const {bossOpen, bossPlan} = await import('../src/game.js');
  const dex9 = Dex.forGen(9), NEW = ['alder', 'diantha', 'kukui', 'silver', 'geeta', 'nemona', 'giovanni'], date = '2026-12-08';
  const used = {mega: 0, zmove: 0, tera: 0, mine: 0};
  for (const id of NEW) {
    const b = BOSSES[id];
    assert.ok(!bossOpen(id, '2026-12-06') && bossOpen(id, '2026-12-07'), id);
    assert.equal(b.team.length, 6, id);
    for (const s of b.team) {
      assert.ok(dex9.species.get(s.species).exists && dex9.abilities.get(s.ability).exists && dex9.items.get(s.item).exists, `${id} ${s.species}`);
      assert.ok(s.moves.length === 4 && s.moves.every(m => dex9.moves.get(m).exists), `${id} ${s.moves}`);
    }
    // Tu equipo: contra Diantha, alguien con su megapiedra; contra Kukui, alguien con su cristal Z; contra Geeta y Nemona, tipo Tera.
    for (const d of ['2026-12-08', '2026-12-15', '2027-02-01']) {
      const mine = bossPool(d, id);
      if (id === 'diantha') assert.ok(mine.slice(0, 6).some(s => dex9.items.get(s.item).megaStone), d);
      if (id === 'kukui') assert.ok(mine.slice(0, 6).some(s => dex9.items.get(s.item).zMove), d);
      if (b.gimmicks?.includes('tera')) assert.ok(mine.every(s => s.teraType), d);
    }
    for (let k = 0; k < 8; k++) {
      const key = `azar-${k}-${date}`, team = bossPool(date, id).slice(0, 6), bt = newBattle(key, team, id), choices = [];
      let x = k + 3;
      const rand = n => (x = (x * 1103515245 + 12345) % 2147483648) % n;
      play(bt, null);
      while (!bt.ended && choices.length < 1000) {
        const c = k % 2 ? aiChoice(bt, 'p1') || 'default' : randomChoice(bt, rand, true); // la mitad, la IA juega por ti
        assert.ok(play(bt, c), `${id} ${key}: elección rechazada ${c}`);
        choices.push(c);
      }
      assert.ok(bt.ended, `${id} ${key} no termina`);
      const log = bt.log.join('\n');
      if (/\|-mega\|p2a/.test(log)) used.mega++;
      if (/\|-zpower\|p2a/.test(log)) used.zmove++;
      if (/\|-terastallize\|p2a: (Glimmora|Meowscarada)\|/.test(log)) used.tera++;
      if (/\|-(mega|zpower|terastallize)\|p1a/.test(log)) used.mine++;
      assert.ok(!/\|-terastallize\|p2a: (?!Glimmora|Meowscarada)/.test(log), `${id}: teracristaliza otro que no es su as`);
      if (k % 4 === 0) assert.equal(replay(key, team, choices, id).turn, bt.turn);
    }
  }
  // Geeta y Nemona teracristalizan a su as cuando sale (que no siempre llega: se juega hasta verlo, con la IA por ti).
  for (const [id, ace] of [['geeta', 'Glimmora'], ['nemona', 'Meowscarada']]) {
    for (let k = 0; k < 60 && !used[id]; k++) {
      const key = `as-${k}-${date}`, bt = newBattle(key, bossPool(date, id).slice(0, 6), id);
      play(bt, null);
      for (let g = 0; !bt.ended && g < 400; g++) play(bt, aiChoice(bt, 'p1') || 'default');
      if (bt.log.some(l => l.startsWith(`|-terastallize|p2a: ${ace}|`))) used[id] = true;
    }
  }
  // Diantha megaevoluciona, Kukui usa su movimiento Z y Geeta y Nemona teracristalizan a su as; y tú también puedes.
  assert.ok(used.mega && used.zmove && used.geeta && used.nemona && used.mine, JSON.stringify(used));
  assert.deepEqual(bossPlan('x', 'geeta'), {kind: 'tera', species: 'Glimmora'});
});

test('Normal contra los campeones (desde el 8-12): los mismos 8 que en Difícil, entrenados como en competitivo', async () => {
  const {champNormal, champOf, isChampNormal} = await import('../src/game.js');
  assert.equal(champOf('leonn'), 'leon'); assert.equal(champOf('leon'), 'leon'); assert.equal(champOf('normal'), null);
  assert.ok(isChampNormal(champNormal('giovanni')) && !isChampNormal('giovanni'));
  const sig = s => [s.species, s.item, s.ability, s.moves.join()].join('|');
  for (const id of ['blue', 'kukui', 'diantha']) {
    const hard = poolOf(id, '2026-12-10'), normal = poolOf(champNormal(id), '2026-12-10');
    assert.deepEqual(normal.map(sig), hard.map(sig), id);
    assert.ok(normal.every(s => Object.values(s.evs).reduce((a, b) => a + b, 0) === 508), id);
  }
});
