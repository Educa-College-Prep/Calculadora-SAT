import { ALIASES } from './aliases';

/** Una palabra de verdad ("Michigan", "Georgia Tech"), no una sigla ("UMich", "BU", "UF"). */
const esPalabra = (alias: string) => /^[A-Z][a-z]+/.test(alias) && alias.length >= 4;
const esSigla = (alias: string) => /^[A-Z]{2,5}$/.test(alias);

/**
 * Nombre corto de una universidad para columnas angostas y chips (Mi lista en el celular):
 * "Georgia Tech", "Michigan", "Boston U.". No se inventan nombres: primero un alias conocido
 * que sea una palabra (aliases.ts); si no hay, el nombre oficial recortado ("University of" →
 * "U. of", sin "-Main Campus"); y si aun así es muy largo, su sigla conocida (MIT).
 */
export function nombreCorto(instnm: string): string {
  const alias = ALIASES[instnm] ?? [];
  const palabra = alias.find(esPalabra);
  if (palabra) return palabra;
  const recortado = instnm
    .replace(/-Main Campus$/, '')
    .replace(/^University of /, 'U. of ')
    .replace(/ University$/, ' U.');
  if (recortado.length > 22) {
    const sigla = alias.find(esSigla);
    if (sigla) return sigla;
    // "Franklin W Olin College of Engineering" → "Franklin W Olin College": se corta lo que
    // sigue a "College of", "Institute of" o "School of", que suele ser la especialidad.
    const tipo = recortado.match(/^(.+?) (College|Institute|School) of .+$/);
    if (tipo && tipo[1].length >= 3) return `${tipo[1]} ${tipo[2]}`;
  }
  return recortado;
}
