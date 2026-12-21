/**
 * Worker de Cloudflare: muestra la calculadora en educacollegeprep.com/educa-college-finder/.
 *
 * Los archivos de la web se siguen publicando solos en GitHub Pages (cada merge a main, y el robot
 * de datos/videos). Este Worker solo hace de puente: cuando alguien entra a esa carpeta del dominio
 * de Educa, pide el archivo a GitHub y lo entrega con la dirección de Educa. Todo lo que no empieza
 * con /educa-college-finder ni pasa por aquí: sigue como siempre (WordPress y el Worker de
 * redirección que ya tiene el dominio, en la ruta educacollegeprep.com/*). Cloudflare usa la ruta
 * más específica, así que en esta carpeta corre este Worker y no el de redirección.
 *
 * Cómo se instala (una sola vez, en la cuenta de Cloudflare de educacollegeprep.com):
 *   1. Workers & Pages → Create → Worker. Pegar este archivo y "Deploy".
 *   2. En el Worker: Settings → Domains & Routes → Add → Route
 *        Ruta: educacollegeprep.com/educa-college-finder*
 *        Zona: educacollegeprep.com
 *   3. Revisar que WordPress no tenga una página con la dirección /educa-college-finder/.
 * Para apagarlo: borrar la ruta del paso 2 (WordPress vuelve a recibir esa dirección).
 * No hace falta tocarlo al publicar cambios de la web: solo si cambia la carpeta o el repositorio.
 */

/** Carpeta del dominio de Educa donde vive la calculadora (igual que BASE en vite.config.ts, sin la barra final). */
const CARPETA = '/educa-college-finder';
/** Dónde publica GitHub Pages (el nombre del repositorio). */
const ORIGEN = 'https://educa-college-prep.github.io/Calculadora-SAT';

/** Encabezados del navegador que vale la pena pasar a GitHub (caché y compresión); el resto no hace falta. */
const ENCABEZADOS = ['accept', 'accept-encoding', 'accept-language', 'if-none-match', 'if-modified-since', 'range', 'user-agent'];

export default {
  async fetch(request) {
    const url = new URL(request.url);
    // La ruta de Cloudflare ya garantiza que empieza con CARPETA; por las dudas, lo demás no se toca.
    if (!url.pathname.startsWith(CARPETA)) return fetch(request);
    let resto = url.pathname.slice(CARPETA.length); // p. ej. "/harvard-university/"

    // "/educa-college-findercualquiercosa" no es de la calculadora: que lo responda WordPress.
    if (resto !== '' && !resto.startsWith('/')) return fetch(request);

    // Sin barra final (…/harvard-university) → la versión con barra. GitHub también lo hace, pero
    // mandaría al visitante a github.io; así se queda en el dominio de Educa.
    const ultimo = resto.split('/').pop();
    if (resto === '' || (ultimo && !ultimo.includes('.'))) {
      return Response.redirect(`${url.origin}${CARPETA}${resto}/${url.search}`, 301);
    }

    const encabezados = new Headers();
    for (const nombre of ENCABEZADOS) {
      const valor = request.headers.get(nombre);
      if (valor) encabezados.set(nombre, valor);
    }
    const respuesta = await fetch(`${ORIGEN}${resto}${url.search}`, {
      method: request.method === 'HEAD' ? 'HEAD' : 'GET', // es una web estática: solo se lee
      headers: encabezados,
      redirect: 'manual',
    });

    // Si GitHub igual redirige, se corrige la dirección para no salir del dominio de Educa.
    const destino = respuesta.headers.get('location');
    if (destino && destino.startsWith(ORIGEN)) {
      const corregida = new Response(respuesta.body, respuesta);
      corregida.headers.set('location', `${url.origin}${CARPETA}${destino.slice(ORIGEN.length)}`);
      return corregida;
    }
    return respuesta;
  },
};
