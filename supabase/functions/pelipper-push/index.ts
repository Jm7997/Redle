// Pelipper reparte los avisos del reto del día (Web Push). La llama pg_cron cada hora con la contraseña de
// private.push_cron (ver supabase/migrations/20261121_push.sql); sin ella no hace nada.
// Se despliega con verify_jwt desactivado porque se autentica sola con esa contraseña.
import {vapidKeys, sendPush} from './webpush.js';
import {dayNumber, retoBoss, rotationAt, TAGLINES} from './roster.js';

const API = 'https://abliyzbjjkkbabmihfey.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable_yQVaB_Xh4fCx8iJS6EJfhQ_bEkehbY1'; // pública por diseño: las funciones exigen la contraseña
const rpc = async (name: string, body: Record<string, unknown>) => {
  const res = await fetch(API + name, {method: 'POST', headers: {apikey: KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
};

// El reto de hoy sale de roster.js, copia exacta de src/roster.js (un test lo comprueba): si la rotación de campeones
// cambia allí, se copia aquí y se vuelve a desplegar la función.
type Line = {name: string; es: string; en: string};
function todayMessage(lang: string) {
  const date = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Madrid'}).format(new Date());
  const n = dayNumber(date), id = retoBoss(date), es = lang === 'es', t = (TAGLINES as unknown as Record<string, Line>)[id];
  const rematch = rotationAt(date)?.rematch.includes(id) ? ' ' + TAGLINES.rematch[es ? 'es' : 'en'] : '';
  const sunday = new Date(date + 'T12:00:00Z').getUTCDay() === 0;
  return {title: `${es ? 'Reto' : 'Challenge'} #${n}: ${t.name}`,
    body: t[es ? 'es' : 'en'] + rematch + (sunday ? (es ? ' Y es domingo: también hay Combate Doble.' : " And it's Sunday: Double Battle day too.") : '')};
}

Deno.serve(async req => {
  const token = req.headers.get('x-pelipper') || '';
  try {
    let [vapid] = await rpc('push_vapid', {p_token: token});
    if (!vapid) {
      // Primera vez: Pelipper crea sus claves (si la contraseña no vale, no se guarda nada y no devuelve nada).
      const k = await vapidKeys();
      [vapid] = await rpc('push_vapid', {p_token: token, p_public: k.publicKey, p_jwk: k.privateJwk});
      if (!vapid) return new Response('no', {status: 401});
    }
    const keys = {publicKey: vapid.public_key, privateJwk: vapid.private_jwk};
    const due = await rpc('push_due', {p_token: token}) || [];
    const sent: string[] = [], gone: string[] = [], failed: number[] = [];
    for (let i = 0; i < due.length; i += 25) {
      await Promise.all(due.slice(i, i + 25).map(async (s: {endpoint: string; p256dh: string; auth: string; lang: string}) => {
        const msg = todayMessage(s.lang);
        try {
          const status = await sendPush(s, JSON.stringify({...msg, url: 'https://redle.pages.dev/', tag: 'redle-reto'}), keys);
          if (status === 404 || status === 410) gone.push(s.endpoint);
          else if (status < 300) sent.push(s.endpoint);
          else failed.push(status);
        } catch { failed.push(0); }
      }));
    }
    if (sent.length || gone.length) await rpc('push_done', {p_token: token, p_sent: sent, p_gone: gone});
    return Response.json({due: due.length, sent: sent.length, gone: gone.length, failed});
  } catch (e) {
    return new Response(String(e), {status: 500});
  }
});
