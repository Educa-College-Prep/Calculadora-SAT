import { useSyncExternalStore } from 'react';
import type { Universidad } from '../types';
import { calcularCostoVida } from './costos';
import { NOMBRES_ESTADOS } from './estados';

/**
 * Quién es el estudiante ante EE. UU. Son dos preguntas distintas porque deciden cosas distintas:
 *
 * - **Estatus** (ciudadanía, green card o ninguna): decide si necesita visa de estudiante (sin
 *   ciudadanía ni green card: la universidad tiene que poder darle el I-20), si recibe ayuda del
 *   gobierno (el "precio neto" de College Scorecard) y si puede entrar a las academias militares
 *   (solo ciudadanos: la green card no alcanza).
 * - **Dónde vive**: decide la matrícula. En las públicas, la del estado es para quien vive en ese
 *   estado (residencia), no para quien tiene el pasaporte: un ciudadano que vive en Perú paga la
 *   de fuera del estado. Quien vive en EE. UU. sin ciudadanía ni green card (con otra visa) en
 *   general también: no tenemos cómo saber si su estado se la da, y no se promete.
 */
export type Estatus = 'ciudadano' | 'residente' | 'ninguno';

export interface Perfil {
  estatus: Estatus;
  /** true = vive en EE. UU. (en `estado`, si lo eligió); false = vive fuera. */
  viveEnEEUU: boolean;
  estado: string | null;
}

const CLAVE_ALMACEN = 'calculadora-sat:perfil';
/** El público principal de la web: estudiantes de Latinoamérica, sin ciudadanía de EE. UU. */
export const PERFIL_INICIAL: Perfil = { estatus: 'ninguno', viveEnEEUU: false, estado: null };

function leer(): Perfil {
  try {
    const valor = JSON.parse(localStorage.getItem(CLAVE_ALMACEN) ?? 'null');
    const estado = typeof valor?.estado === 'string' ? valor.estado : null;
    if (valor?.estatus === 'ciudadano' || valor?.estatus === 'residente' || valor?.estatus === 'ninguno') {
      return { estatus: valor.estatus, viveEnEEUU: valor.viveEnEEUU === true, estado };
    }
    // El perfil de antes ("Vivo en EE. UU." + estado): se entendía como alguien de allá.
    if (valor?.tipo === 'eeuu') return { estatus: 'ciudadano', viveEnEEUU: true, estado };
    return PERFIL_INICIAL;
  } catch {
    return PERFIL_INICIAL;
  }
}

// Un solo perfil para toda la web: los pasos de la portada, la ficha y Mi lista lo leen y lo
// cambian, y todas se enteran al momento (antes cada vista tenía su copia).
let actual: Perfil | null = null;
const oyentes = new Set<() => void>();
const obtener = () => (actual ??= leer());
const suscribir = (oyente: () => void) => { oyentes.add(oyente); return () => { oyentes.delete(oyente); }; };

export function cambiarPerfil(p: Perfil) {
  actual = p;
  try { localStorage.setItem(CLAVE_ALMACEN, JSON.stringify(p)); } catch { /* sin almacenamiento: dura mientras la página esté abierta */ }
  oyentes.forEach(o => o());
}

/** El perfil se recuerda en el navegador, como Mi lista: así no hay que elegirlo cada vez. */
export function usePerfil(): [Perfil, (p: Perfil) => void] {
  return [useSyncExternalStore(suscribir, obtener), cambiarPerfil];
}

/** Sin ciudadanía ni green card: postula como internacional (visa de estudiante, sin ayuda federal). */
export const esInternacional = (p: Perfil) => p.estatus === 'ninguno';

/** "estudiante internacional", "con ciudadanía o green card, vives en Texas". */
export function textoPerfil(p: Perfil): string {
  const vive = p.viveEnEEUU
    ? (p.estado ? `vives en ${NOMBRES_ESTADOS[p.estado] ?? p.estado}` : 'vives en EE. UU.')
    : 'vives fuera de EE. UU.';
  // Sin ciudadanía ni green card ya no se pregunta dónde vive: no cambia nada de lo que se muestra.
  if (p.estatus === 'ninguno') return 'estudiante internacional';
  // La pregunta ya no separa ciudadanía de green card (cambian lo mismo, salvo las academias militares).
  return `con ciudadanía o green card, ${vive}`;
}

/** Corto, para resúmenes en una línea: "Internacional", "Ciudadanía o green card · TX". */
export function resumenPerfil(p: Perfil): string {
  if (p.estatus === 'ninguno') return 'Internacional';
  return `Ciudadanía o green card · ${p.viveEnEEUU ? (p.estado ?? 'EE. UU.') : 'fuera de EE. UU.'}`;
}

/** De qué tipo es la matrícula que se muestra: para decirlo debajo del monto. */
export type TipoMatricula = 'estado' | 'fuera' | 'unica';

export interface CostosPerfil {
  matricula: number | null;
  tipoMatricula: TipoMatricula;
  costoVida: number | null;
  /** true = el costo de vida es una estimación (la universidad no lo reporta). */
  vidaEstimada: boolean;
  /** Matrícula + costo de vida, antes de becas. Sin uno de los dos, no hay total (como en la ficha). */
  total: number | null;
  /** Precio neto oficial (después de becas, con ayuda federal). Solo con ciudadanía o green card. */
  neto: number | null;
}

/** ¿La universidad cobra distinto a los del estado y a los de afuera? (las públicas, casi siempre) */
export const cobraSegunEstado = (u: Universidad) =>
  u.TUITIONFEE_IN != null && u.TUITIONFEE_OUT != null && u.TUITIONFEE_IN !== u.TUITIONFEE_OUT;

/** ¿Le corresponde la matrícula del estado? Con ciudadanía o green card y viviendo en ese estado. */
export const pagaComoDelEstado = (u: Universidad, p: Perfil) =>
  !esInternacional(p) && p.viveEnEEUU && p.estado === u.STABBR;

/**
 * Los costos de un año para este perfil. Con el perfil internacional dan lo mismo que el
 * resumen de la ficha (matrícula de fuera del estado + costo de vida).
 */
export function costosSegunPerfil(u: Universidad, perfil: Perfil): CostosPerfil {
  const vida = calcularCostoVida(u);
  const porEstado = cobraSegunEstado(u);
  const delEstado = pagaComoDelEstado(u, perfil);

  const matricula = porEstado && delEstado ? u.TUITIONFEE_IN ?? null : u.TUITIONFEE_OUT ?? u.TUITIONFEE_IN ?? null;
  const tipoMatricula: TipoMatricula = !porEstado ? 'unica' : delEstado ? 'estado' : 'fuera';

  // El precio neto es de quienes reciben ayuda federal (ciudadanos y green card). En las públicas
  // es solo de los residentes del estado: para otro estado no hay dato oficial y no se inventa uno.
  let neto: number | null = null;
  if (!esInternacional(perfil)) {
    neto = porEstado ? (delEstado ? u.NPT4_PUB ?? null : null) : u.NPT4_PRIV ?? u.NPT4_PUB ?? null;
  }

  return {
    matricula,
    tipoMatricula,
    costoVida: vida?.valor ?? null,
    vidaEstimada: vida?.estimado ?? false,
    total: matricula != null && vida ? matricula + vida.valor : null,
    neto,
  };
}
