import type { Universidad } from '../types';

/**
 * Tus posibilidades de entrar: Probabilidad alta / media / baja. Es la clasificación de
 * consejería (safety / target / reach), comparando tu puntaje SAT con el rango de los
 * admitidos (percentiles 25 y 75). La usan la lista, los filtros y la ficha, para que
 * todos digan lo mismo. Se habla de probabilidad y no de "segura": ninguna admisión está
 * garantizada solo por el puntaje, y "objetivo" o "alcance" confunden.
 */
export type Nivel = 'Probabilidad alta' | 'Probabilidad media' | 'Probabilidad baja';

export const NIVELES: { nivel: Nivel; clase: string; barras: number; explicacion: string }[] = [
  { nivel: 'Probabilidad alta', clase: 'alta', barras: 3, explicacion: 'Tienes muy buenas posibilidades de entrar.' },
  { nivel: 'Probabilidad media', clase: 'intermedia', barras: 2, explicacion: 'Tienes posibilidades reales de entrar.' },
  { nivel: 'Probabilidad baja', clase: 'baja', barras: 1, explicacion: 'Puedes intentarlo, pero entrar es más difícil.' },
];

/** Para el texto de ayuda: qué significa cada nivel y de dónde sale. */
export const AYUDA_NIVELES = NIVELES.map(n => `${n.nivel}: ${n.explicacion.charAt(0).toLowerCase()}${n.explicacion.slice(1)}`).join(' ')
  + ' Se calcula comparando tu puntaje SAT con el de sus alumnos admitidos.';

/** Rango SAT total (percentil 25 y 75) sumando Matemáticas + Lectura y Escritura. */
export function rangoSAT(u: Universidad): [number, number] | null {
  if (u.SATVR25 == null || u.SATMT25 == null || u.SATVR75 == null || u.SATMT75 == null) return null;
  return [u.SATVR25 + u.SATMT25, u.SATVR75 + u.SATMT75];
}

export function clasificar(u: Universidad, sat: number): Nivel | null {
  const r = rangoSAT(u);
  if (!r) return null;
  if (sat >= r[1]) return 'Probabilidad alta';
  if (sat >= r[0]) return 'Probabilidad media';
  return 'Probabilidad baja';
}

/** Más de esto por debajo del percentil 25 ya no es probabilidad "baja": es prácticamente inalcanzable. */
const MARGEN_ALCANCE = 100;
/** Sin rango, solo con el promedio: el percentil 25 suele estar ~80 puntos bajo el promedio. */
const MARGEN_PROMEDIO = 80 + MARGEN_ALCANCE;

/**
 * ¿Entra en la lista con este puntaje? true = alta probabilidad, intermedia o baja; false = muy por
 * encima de tu puntaje; null = la universidad no publica datos SAT y no se puede saber.
 */
export function alcanzable(u: Universidad, sat: number): boolean | null {
  const r = rangoSAT(u);
  if (r) return sat >= r[0] - MARGEN_ALCANCE;
  if (u.SAT_AVG != null) return sat >= u.SAT_AVG - MARGEN_PROMEDIO;
  return null;
}

/**
 * El SAT promedio de una universidad, para el filtro por rango de la portada: SAT_AVG y, si no
 * lo publica pero sí el rango 25–75, el punto medio del rango. null si no publica puntajes.
 */
export function satPromedio(u: Universidad): number | null {
  if (u.SAT_AVG != null) return u.SAT_AVG;
  const r = rangoSAT(u);
  return r ? Math.round((r[0] + r[1]) / 2) : null;
}

/**
 * ¿Se puede postular sin SAT? Sí si no lo toman en cuenta o es opcional (política de IPEDS), o si
 * no informan política pero son de admisión abierta (admiten a todo el que terminó el colegio).
 * Es el grupo que suma "Incluir las que no piden el SAT" al elegir un rango de SAT promedio.
 */
export function noPideSAT(u: Universidad): boolean {
  if (u.ADMCON7 === 'Ni requerido ni recomendado' || u.ADMCON7 === 'Considerado pero no requerido') return true;
  return u.ADMCON7 == null && u.OPENADMP === 'Sí';
}

/** Los rangos de SAT promedio que se ofrecen en la portada (desde y hasta, incluidos). */
export const RANGOS_SAT: { desde: number; hasta: number; texto: string }[] = [
  { desde: 400, hasta: 999, texto: 'Menos de 1000' },
  { desde: 1000, hasta: 1199, texto: '1000 a 1199' },
  { desde: 1200, hasta: 1399, texto: '1200 a 1399' },
  { desde: 1400, hasta: 1600, texto: '1400 o más' },
];

/** "SAT promedio 1200 a 1399", o "SAT promedio 1150–1300" si el rango lo escribió a mano. */
export function textoRangoSAT([desde, hasta]: [number, number]): string {
  const fijo = RANGOS_SAT.find(r => r.desde === desde && r.hasta === hasta);
  return `SAT promedio ${fijo ? fijo.texto.toLowerCase() : `${desde}–${hasta}`}`;
}
