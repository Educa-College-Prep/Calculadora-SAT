/**
 * Los filtros de la portada guardados en la URL. Así una búsqueda se puede compartir, quedar
 * en un marcador y sobrevivir a una recarga:
 *
 *   ?sat=1250&estado=CA&nivel=alta,media&orden=salario&dir=desc
 *   ?estados=TX,CA&carrera=1101,1107   (varios estados y carreras, desde los pasos de la portada)
 *   ?sin=TX,FL                          (todo EE. UU. menos esos estados: "Dónde no quiero estudiar")
 *
 * Solo se escribe lo que no está en su valor por defecto, para que las URLs queden cortas.
 * Las vistas (ficha, "Mi lista") no van acá: siguen en history.state, como antes.
 */
import type { Nivel } from './nivelSAT';
import type { TipoControl } from './tipoControl';
import { CODIGO_ISLAS } from './estados';

/**
 * Opciones de "Política del SAT" (casillas, como el tipo de universidad), en el orden en que se
 * muestran. Las tres marcadas = sin filtro: es lo que antes era "Todos".
 */
export type PoliticaSAT = 'requerido' | 'opcional' | 'no-considera';
export const POLITICAS_SAT: PoliticaSAT[] = ['requerido', 'opcional', 'no-considera'];

/** ¿Las casillas marcadas filtran algo? Con las tres (o ninguna) se ven todas. */
export const politicaFiltra = (politicas: PoliticaSAT[]) =>
  politicas.length > 0 && politicas.length < POLITICAS_SAT.length;

/** Tope del deslizador de costo. En ese valor el filtro se considera inactivo. */
export const PRECIO_MAXIMO_SLIDER = 100000;

/** Todo lo que se puede fijar desde la URL, ya validado. */
export interface FiltrosURL {
  busqueda: string;
  estado: string;
  /** Varios estados a la vez (desde los pasos de la portada). Con uno solo se usa `estado`. */
  estados: string[];
  /** Estados descartados ("Dónde no quiero estudiar"): quedan todos los demás. No se combina con `estados`. */
  excluidos: string[];
  ciudad: string;
  /** Códigos CIP de las carreras que le interesan (salarios_carreras.json). Quedan las que ofrecen alguna, ordenadas por salario. */
  carreras: string[];
  puntajeMath: number;
  puntajeLectura: number;
  puntajeSoloTotal: number;
  /** Políticas de SAT marcadas en "Política del SAT". */
  politicasSAT: PoliticaSAT[];
  /** Rango de SAT promedio de las universidades (desde, hasta); null = cualquiera. */
  satRango: [number, number] | null;
  /** Con un rango elegido, sumar también las que no publican SAT porque no lo piden. */
  satSinRequisito: boolean;
  niveles: Nivel[];
  tipos: TipoControl[];
  precio: number;
  ordenarPor: string;
  ordenDireccion: 'asc' | 'desc';
}

/** Los valores "sin filtro": lo que esté así no se escribe en la URL. */
export const FILTROS_URL_VACIOS: FiltrosURL = {
  busqueda: '',
  estado: 'todos',
  estados: [],
  excluidos: [],
  ciudad: 'todas',
  carreras: [],
  puntajeMath: 0,
  puntajeLectura: 0,
  puntajeSoloTotal: 0,
  politicasSAT: [...POLITICAS_SAT],
  satRango: null,
  satSinRequisito: false,
  niveles: [],
  tipos: [],
  precio: PRECIO_MAXIMO_SLIDER,
  ordenarPor: 'ninguno',
  ordenDireccion: 'asc',
};

// La URL usa palabras cortas; el código, los nombres de los datos. Estos mapas traducen.
const NIVEL_A_URL: Record<Nivel, string> = {
  'Probabilidad alta': 'alta',
  'Probabilidad media': 'media',
  'Probabilidad baja': 'baja',
};
const URL_A_NIVEL = new Map<string, Nivel>(
  (Object.entries(NIVEL_A_URL) as [Nivel, string][]).map(([nivel, token]) => [token, nivel])
);

/** Orden por el salario de las carreras elegidas (solo existe con carreras elegidas). */
export const ORDEN_SALARIO_CARRERA = 'SALARIO_CARRERA';

const ORDEN_A_URL: Record<string, string> = {
  [ORDEN_SALARIO_CARRERA]: 'salario-carrera',
  ADM_RATE: 'admision',
  SAT_AVG: 'sat',
  COSTO_ANUAL: 'costo',
  MD_EARN_WNE_4YR: 'salario',
  INSTNM: 'nombre',
};
const URL_A_ORDEN = new Map(Object.entries(ORDEN_A_URL).map(([orden, token]) => [token, orden]));
// Los enlaces viejos con ?orden=ranking abren el orden por defecto, que ahora es el ranking.
URL_A_ORDEN.set('ranking', 'ninguno');

const TIPOS: TipoControl[] = ['publica', 'privada'];

/** Número entero, o null si el texto no lo es. */
function entero(valor: string | null): number | null {
  if (valor == null || valor.trim() === '') return null;
  const n = Number(valor);
  return Number.isInteger(n) ? n : null;
}

/** Número entero dentro del rango; fuera de rango o ilegible, null. */
function enRango(valor: string | null, min: number, max: number): number | null {
  const n = entero(valor);
  return n != null && n >= min && n <= max ? n : null;
}

/** "alta,media" → ['Probabilidad alta', 'Probabilidad media'], sin repetidos ni desconocidos. */
function listaDeNiveles(valor: string | null): Nivel[] {
  if (!valor) return [];
  return Array.from(new Set(valor.split(',').map(t => URL_A_NIVEL.get(t.trim()))))
    .filter((n): n is Nivel => n != null);
}

/** "publica,privada" → los tipos válidos, sin repetidos. */
function listaDeTipos(valor: string | null): TipoControl[] {
  if (!valor) return [];
  return Array.from(new Set(valor.split(',').map(t => t.trim())))
    .filter((t): t is TipoControl => TIPOS.includes(t as TipoControl));
}

/**
 * "requerido,opcional" → las políticas válidas, en su orden. Vacío o ilegible = las tres.
 * Los enlaces viejos con ?pide=no-exige ("No lo exigen", que ya no existe) eran opcional + no considerado.
 */
function listaDePoliticas(valor: string | null): PoliticaSAT[] {
  const tokens = (valor ?? '').split(',').map(t => t.trim())
    .flatMap(t => (t === 'no-exige' ? ['opcional', 'no-considera'] : [t]));
  const lista = POLITICAS_SAT.filter(p => tokens.includes(p));
  return lista.length > 0 ? lista : [...POLITICAS_SAT];
}

/** "TX,ca" → ['TX', 'CA']: códigos de dos letras, sin repetidos. Ya no hay tope: como mucho los 52 del mapa. */
function listaDeEstados(valor: string | null): string[] {
  if (!valor) return [];
  return Array.from(new Set(valor.toUpperCase().split(',').map(t => t.trim())))
    .filter(t => /^[A-Z]{2}$/.test(t)).slice(0, 60);
}

/** "1101,1107" → códigos CIP de 4 dígitos, sin repetidos. */
function listaDeCarreras(valor: string | null): string[] {
  if (!valor) return [];
  return Array.from(new Set(valor.split(',').map(t => t.trim()))).filter(t => /^\d{4}$/.test(t)).slice(0, 20);
}

/**
 * Lee los filtros de la URL. Cualquier valor raro (fuera de rango, desconocido, mal escrito)
 * se ignora y queda en su valor por defecto: un enlace mal armado nunca rompe la página.
 */
export function leerFiltrosDeURL(search: string): FiltrosURL {
  const p = new URLSearchParams(search);

  const estado = (p.get('estado') ?? '').toUpperCase();
  const ciudad = (p.get('ciudad') ?? '').trim();
  const orden = p.get('orden');

  // Con las dos secciones el total se calcula solo: el total escrito a mano no se usa.
  const mate = enRango(p.get('mat'), 200, 800) ?? 0;
  const lectura = enRango(p.get('lec'), 200, 800) ?? 0;
  const total = enRango(p.get('sat'), 400, 1600) ?? 0;
  // Rango de SAT promedio: los dos extremos, y el primero no mayor que el segundo.
  const satMin = enRango(p.get('satmin'), 400, 1600);
  const satMax = enRango(p.get('satmax'), 400, 1600);

  // "Otras islas" (IS) no es un estado: aunque venga en ?estado= o sola en ?estados=, va como lista.
  const estados = estado === CODIGO_ISLAS ? [CODIGO_ISLAS] : listaDeEstados(p.get('estados'));
  const comoLista = estados.length > 1 || estados[0] === CODIGO_ISLAS;
  // Elegir dónde y descartar dónde no se excluyen: si vienen los dos, manda el que elige.
  const excluidos = estados.length > 0 || /^[A-Z]{2}$/.test(estado) ? [] : listaDeEstados(p.get('sin'));
  // Uno solo en ?estados= es lo mismo que ?estado=: así la ciudad y el resumen del estado funcionan.
  const unico = estados.length === 1 ? estados[0] : estado;

  return {
    busqueda: (p.get('q') ?? '').trim().slice(0, 100),
    estado: comoLista ? FILTROS_URL_VACIOS.estado : /^[A-Z]{2}$/.test(unico) ? unico : FILTROS_URL_VACIOS.estado,
    estados: comoLista ? estados : [],
    excluidos,
    ciudad: !comoLista && ciudad && ciudad.length <= 80 ? ciudad : FILTROS_URL_VACIOS.ciudad,
    carreras: listaDeCarreras(p.get('carrera')),
    puntajeMath: mate,
    puntajeLectura: lectura,
    puntajeSoloTotal: mate > 0 && lectura > 0 ? 0 : total,
    politicasSAT: listaDePoliticas(p.get('pide')),
    satRango: satMin != null && satMax != null && satMin <= satMax ? [satMin, satMax] : null,
    satSinRequisito: p.get('satsin') === '1',
    // Los niveles solo tienen sentido con un puntaje: sin él ninguna universidad se puede
    // clasificar y la lista quedaría vacía.
    niveles: (mate > 0 && lectura > 0) || total > 0 ? listaDeNiveles(p.get('nivel')) : [],
    tipos: listaDeTipos(p.get('tipo')),
    precio: enRango(p.get('precio'), 0, PRECIO_MAXIMO_SLIDER) ?? PRECIO_MAXIMO_SLIDER,
    ordenarPor: (orden && URL_A_ORDEN.get(orden)) ?? FILTROS_URL_VACIOS.ordenarPor,
    ordenDireccion: p.get('dir') === 'desc' ? 'desc' : 'asc',
  };
}

/** La URL completa (mismo path, misma base) que representa estos filtros. */
export function urlDeFiltros(f: FiltrosURL): string {
  const p = new URLSearchParams();

  if (f.busqueda.trim()) p.set('q', f.busqueda.trim());
  if (f.estado !== 'todos') p.set('estado', f.estado);
  if (f.estados.length > 0) p.set('estados', f.estados.join(','));
  if (f.excluidos.length > 0) p.set('sin', f.excluidos.join(','));
  if (f.ciudad !== 'todas') p.set('ciudad', f.ciudad);
  if (f.carreras.length > 0) p.set('carrera', f.carreras.join(','));
  if (f.puntajeMath > 0) p.set('mat', String(f.puntajeMath));
  if (f.puntajeLectura > 0) p.set('lec', String(f.puntajeLectura));
  if (f.puntajeSoloTotal > 0) p.set('sat', String(f.puntajeSoloTotal));
  if (politicaFiltra(f.politicasSAT)) p.set('pide', f.politicasSAT.join(','));
  if (f.satRango) { p.set('satmin', String(f.satRango[0])); p.set('satmax', String(f.satRango[1])); }
  if (f.satRango && f.satSinRequisito) p.set('satsin', '1');
  if (f.niveles.length > 0) p.set('nivel', f.niveles.map(n => NIVEL_A_URL[n]).join(','));
  if (f.tipos.length > 0) p.set('tipo', [...f.tipos].sort().join(','));
  if (f.precio < PRECIO_MAXIMO_SLIDER) p.set('precio', String(f.precio));

  const orden = ORDEN_A_URL[f.ordenarPor];
  if (orden) {
    p.set('orden', orden);
    // La dirección siempre acompaña al orden: sin ella no se sabe si es "más barato primero".
    p.set('dir', f.ordenDireccion);
  }

  // ?lista= no es un filtro: es un enlace de Mi lista que App lee y borra cuando llegan los datos.
  // Si esta escritura se lo llevara antes, el enlace se perdería cuando los datos tardan.
  const lista = new URLSearchParams(window.location.search).get('lista');
  if (lista) p.set('lista', lista);

  const buscar = p.toString();
  const { pathname, hash } = window.location;
  return `${pathname}${buscar ? `?${buscar}` : ''}${hash}`;
}

/**
 * Escribe los filtros en la URL sin crear una entrada de historial: "atrás" sigue llevando a
 * la vista anterior, no a cada tecla del buscador. Si la URL ya es la correcta, no hace nada.
 */
export function escribirFiltrosEnURL(f: FiltrosURL) {
  const url = urlDeFiltros(f);
  const { pathname, search, hash } = window.location;
  if (url === `${pathname}${search}${hash}`) return;
  window.history.replaceState(window.history.state, '', url);
}
