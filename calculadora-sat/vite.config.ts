import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { slugsUniversidades } from './src/utils/slug'

/**
 * Dirección oficial: educacollegeprep.com/pe/educa-college-finder/. Los archivos siguen publicándose
 * en GitHub Pages (educa-college-prep.github.io/Calculadora-SAT/), y un Worker de Cloudflare los
 * muestra en esa carpeta del dominio de Educa (ver cloudflare/worker.js). Por eso la base es la del
 * dominio de Educa: es la dirección que ve el navegador. Entrando directo por github.io la web ya no
 * carga bien; la única dirección válida es la de Educa.
 */
const BASE = '/pe/educa-college-finder/'
const SITIO = 'https://educacollegeprep.com'
const TITULO = 'US College Finder · Educa College Prep'

/** Para poner un nombre dentro del HTML sin romperlo ("Texas A & M", comillas…). */
const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Una carpeta por universidad al publicar (dist/university-of-california-los-angeles/index.html):
 * GitHub Pages no tiene servidor que reconozca esas direcciones, así que cada una tiene que existir
 * como archivo. Es el mismo index.html (la app lee la dirección y abre la ficha), con el título y
 * la descripción de esa universidad para quien comparte el link y para los buscadores.
 * También: 404.html (un link que no existe abre la web, que lleva a la lista) y sitemap.xml.
 * Cada página lleva su <link rel="canonical"> con la dirección de Educa, para que Google no la cuente
 * repetida con la de github.io.
 */
function paginasPorUniversidad(): Plugin {
  let salida = 'dist'
  return {
    name: 'paginas-por-universidad',
    apply: 'build',
    configResolved(config) { salida = config.build.outDir },
    closeBundle() {
      const conCanonica = (pagina: string, direccion: string) =>
        pagina.replace('</head>', `  <link rel="canonical" href="${direccion}" />\n  </head>`)
      const html = readFileSync(join(salida, 'index.html'), 'utf8')
      // La portada también, escrita de vuelta en su lugar.
      writeFileSync(join(salida, 'index.html'), conCanonica(html, `${SITIO}${BASE}`))
      const universidades = JSON.parse(readFileSync('public/universidades.json', 'utf8'))
      const slugs = slugsUniversidades(universidades)
      const direcciones = [`${SITIO}${BASE}`]
      for (const u of universidades) {
        const slug = slugs.get(u.UNITID)
        if (!slug) continue
        const lugar = [u.CITY, u.STABBR].filter(Boolean).join(', ')
        const pagina = conCanonica(html, `${SITIO}${BASE}${slug}/`)
          .replace(/<title>[^<]*<\/title>/, `<title>${escapar(`${u.INSTNM} · ${TITULO}`)}</title>`)
          .replace(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${escapar(
            `${u.INSTNM}${lugar ? ` (${lugar})` : ''}: costos, admisión, SAT y salarios de sus egresados, con datos oficiales de College Scorecard. Por Educa College Prep.`)}"`)
        mkdirSync(join(salida, slug), { recursive: true })
        writeFileSync(join(salida, slug, 'index.html'), pagina)
        direcciones.push(`${SITIO}${BASE}${slug}/`)
      }
      writeFileSync(join(salida, '404.html'), html)
      writeFileSync(join(salida, 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${direcciones.map(d => `  <url><loc>${d}</loc></url>`).join('\n')}\n</urlset>\n`)
      console.log(`  ${direcciones.length - 1} páginas de universidad + 404.html + sitemap.xml`)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), paginasPorUniversidad()],
  base: BASE,
})
