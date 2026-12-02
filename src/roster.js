// Quién te espera cada día: la rueda del reto del día y la rotación de campeones. Sin dependencias, para que lo usen el
// juego (src/game.js) y Pelipper en sus avisos: supabase/functions/pelipper-push/roster.js es una copia exacta (un test
// lo comprueba). Si cambias este archivo, cópialo allí y vuelve a desplegar la función.
const EPOCH = Date.UTC(2026, 9, 12); // día 1 de Redle
export const dayNumber = date => Math.round((Date.parse(date + 'T00:00:00Z') - EPOCH) / 864e5) + 1;
export const addDays = (date, n) => new Date(Date.parse(date + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const at = (list, n) => list[(n % list.length + list.length) % list.length];

// La rueda del reto antes de la rotación: los 8 del estreno (5-11-2026) y, desde el 30-11, con Ghetsis.
const WHEELS = [
  {from: '2026-11-05', order: ['red', 'cynthia', 'lance', 'wallace', 'leon', 'blue', 'steven', 'iris']},
  {from: '2026-11-30', order: ['ghetsis', 'cynthia', 'lance', 'wallace', 'leon', 'blue', 'steven', 'iris', 'red']},
];

// Rotación de campeones (desde el 7-12-2026): temporadas de dos semanas, de lunes a domingo. En cada una hay ROSTER_MAX
// campeones en activo (con pestaña, en la Liga, que elige 5 de ellos, y en la rueda del reto); los demás descansan.
// Red no descansa nunca: esto es Redle. Los otros se turnan en el orden de `turns`: cada temporada están `size`
// seguidos y la siguiente empieza `step` más allá (entran 4, salen 4 y repiten 3), así que cada uno está más o menos
// la mitad del tiempo y nadie desaparece de golpe. La rueda del reto de cada temporada: Red y después ellos, en orden.
// Revancha: en cada temporada, uno de `rematch` que esté en activo, por turnos (su equipo, BOSSES[id].rematch en game.js).
// Para cambiar el plan, se añade otra rotación con su `from`: lo anterior se sigue reproduciendo igual.
export const ROSTER_MAX = 8;
export const ROTATIONS = [{from: '2026-12-07', days: 14, size: ROSTER_MAX - 1, step: 4,
  turns: ['blue', 'alder', 'cynthia', 'kukui', 'giovanni', 'lance', 'geeta', 'steven', 'diantha', 'iris', 'nemona', 'silver', 'wallace', 'ghetsis', 'leon'],
  rematch: ['lance', 'ghetsis', 'cynthia', 'iris']}];

// La temporada de ese día, {order, rematch, from, to}, o null si es de antes de la rotación (entonces juegan todos).
// Vale una clave con la fecha dentro ("practica-x-2026-12-08"); sin fecha, null.
export function rotationAt(key) {
  const date = String(key).match(/\d{4}-\d\d-\d\d/)?.[0], r = date && [...ROTATIONS].reverse().find(r => r.from <= date);
  if (!r) return null;
  const n = Math.floor((dayNumber(date) - dayNumber(r.from)) / r.days);
  const on = Array.from({length: r.size}, (_, j) => at(r.turns, n * r.step + j)), can = r.rematch.filter(id => on.includes(id));
  return {order: ['red', ...on], rematch: can.length ? [at(can, n)] : [], from: addDays(r.from, n * r.days), to: addDays(r.from, (n + 1) * r.days - 1)};
}

// El rival del reto del día.
export function retoBoss(date) {
  const s = rotationAt(date), w = s || [...WHEELS].reverse().find(w => w.from <= date) || WHEELS[0];
  return at(w.order, dayNumber(date) - dayNumber(w.from));
}

// Cómo presenta Pelipper a cada campeón en sus avisos y en Discord (frases nuestras, no del juego). `rematch`: lo que
// añade las temporadas en que vuelve con su equipo de revancha.
export const TAGLINES = {
  red: {name: 'Red', es: 'Red te espera en la cima del Monte Plateado. No va a decir nada, pero tampoco te lo va a poner fácil.',
    en: "Red is waiting at the top of Mt. Silver. He won't say a word, and he won't go easy on you either."},
  blue: {name: 'Blue', es: 'Blue te espera en el Gimnasio de Ciudad Verde, convencido de que sigue siendo el mejor.',
    en: "Blue is waiting at the Viridian City Gym, still convinced he's the best there is."},
  lance: {name: 'Lance', es: 'Lance te espera en la Liga Johto. Sus dragones ya han desplegado las alas.',
    en: 'Lance is waiting at the Johto League. His dragons have already spread their wings.'},
  steven: {name: 'Steven', es: 'Steven ha dejado un rato su colección de piedras para luchar contigo.',
    en: 'Steven has put his stone collection aside for a while to battle you.'},
  wallace: {name: 'Wallace', es: 'Wallace te espera en Arrecípolis: un combate con estilo, como a él le gusta.',
    en: 'Wallace is waiting in Sootopolis: a battle with style, just the way he likes it.'},
  cynthia: {name: 'Cynthia', es: 'Cynthia ha cerrado su libro de mitos de Sinnoh. Su Garchomp ya está fuera de la Poké Ball.',
    en: 'Cynthia has closed her book of Sinnoh myths. Her Garchomp is already out of its Poké Ball.'},
  iris: {name: 'Iris', es: 'Iris tiene muchas ganas de luchar, y sus dragones todavía más.',
    en: 'Iris is raring to battle, and her dragons even more so.'},
  ghetsis: {name: 'Ghetsis', es: 'Ghetsis te espera en el Castillo de N, y no viene a hablar de liberar Pokémon.',
    en: "Ghetsis is waiting in N's Castle, and he isn't here to talk about freeing Pokémon."},
  leon: {name: 'Leon', es: 'Leon te espera en el Estadio Puntera. Su Charizard ya está calentando.',
    en: 'Leon is waiting at Wyndon Stadium. His Charizard is already warming up.'},
  alder: {name: 'Alder', es: 'Alder ha parado un momento su viaje por Teselia para luchar contigo, y su Volcarona ya está caldeando el ambiente.',
    en: 'Alder has paused his travels around Unova to battle you, and his Volcarona is already heating things up.'},
  diantha: {name: 'Diantha', es: 'Diantha deja el plató por un día: hoy el escenario es el combate, y su Gardevoir es la estrella.',
    en: 'Diantha is off the film set for a day: today the stage is the battle, and her Gardevoir is the star.'},
  kukui: {name: 'Kukui', es: 'El Profesor Kukui te espera en la cima del Monte Lanakila, con su movimiento Z preparado.',
    en: 'Professor Kukui is waiting at the top of Mount Lanakila, with his Z-Move ready.'},
  silver: {name: 'Silver', es: 'Silver te espera en la Meseta Añil. Sigue sin saludar, pero ha entrenado mucho.',
    en: "Silver is waiting at the Indigo Plateau. He still won't say hello, but he has trained hard."},
  geeta: {name: 'Geeta', es: 'La Campeona Superior Geeta quiere evaluarte en persona. Su Glimmora ya brilla con su teracristal.',
    en: 'Top Champion Geeta wants to assess you in person. Her Glimmora is already glittering with its Tera Jewel.'},
  nemona: {name: 'Nemona', es: 'Nemona lleva todo el día esperando este combate, y su Pawmot también.',
    en: 'Nemona has been waiting all day for this battle, and so has her Pawmot.'},
  giovanni: {name: 'Giovanni', es: 'Giovanni ha vuelto, y el Team Rocket con él. Sus Pokémon de tipo Tierra no vienen a jugar.',
    en: 'Giovanni is back, and Team Rocket with him. His Ground-type Pokémon are not here to play.'},
  rematch: {es: 'Y esta vez viene con su equipo de revancha.', en: 'And this time with a rematch team.'},
};
