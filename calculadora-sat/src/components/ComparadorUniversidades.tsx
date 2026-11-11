import { usePresencia } from '../utils/usePresencia';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import type { Universidad } from '../types';
import { formatDinero, formatPorcentaje, formatPoliticaSAT } from '../utils/formatters';
import { glosarioCampos } from '../utils/glosarioCampos';
import { posicionUSNews, nivelRanking, textoPuesto, NOMBRE_LISTA, FUENTE_USNEWS, EDICION_USNEWS } from '../data/rankingUSNews';
import { clasificar, rangoSAT, NIVELES, AYUDA_NIVELES } from '../utils/nivelSAT';
import type { Nivel } from '../utils/nivelSAT';
import { costosSegunPerfil, usePerfil } from '../utils/perfil';
import type { CostosPerfil, Perfil } from '../utils/perfil';
import { NOMBRES_ESTADOS } from '../utils/estados';
import { claveUniversidad } from '../utils/useMiLista';
import { buscarUniversidades } from '../utils/busqueda';
import type { IndiceBusqueda } from '../utils/busqueda';
import { InfoTooltip } from './InfoTooltip';
import { EtiquetaNivel } from './EtiquetaNivel';
import { FotoUniversidad } from './FotoUniversidad';
import { Buscador } from './Buscador';
import { InputTotalSAT } from './Filtros';
import { CONTACTO, ID_BUSCADOR_BARRA } from './BarraEduca';
import { createPortal } from 'react-dom';
import { useMedia } from '../utils/useMedia';
import { nombreCorto } from '../utils/nombreCorto';

/** Un aviso arriba de la pantalla ("Quitaste Yale"). Con `antes`, ofrece deshacer. */
export interface AvisoLista {
  texto: string;
  /** Cómo estaba la lista antes del cambio: "Deshacer" la deja así. */
  antes: string[] | null;
  /** Cambia en cada aviso, para reiniciar el tiempo aunque el texto se repita. */
  id: number;
}

interface Props {
  /** Las guardadas, en el orden en que se guardaron. */
  universidades: Universidad[];
  /** Las claves guardadas tal cual (para deshacer, incluso las que ya no están en los datos). */
  claves: string[];
  guardadas: Set<string>;
  indiceBusqueda: IndiceBusqueda;
  /** Tu SAT total, el mismo de la portada y la ficha (0 = sin puntaje). */
  puntajeSAT: number;
  onCambiarPuntajeSAT: (total: number) => void;
  onSeleccionar: (uni: Universidad) => void;
  onAgregar: (uni: Universidad) => void;
  onQuitar: (uni: Universidad) => void;
  onVaciar: () => void;
  onRestaurar: (claves: string[]) => void;
  onVolver: () => void;
  /** Un aviso que llega de afuera: las universidades de un enlace compartido. */
  avisoInicial?: AvisoLista | null;
  /** Ya se mostró: que no vuelva a salir al volver a Mi lista más tarde. */
  onAvisoInicialVisto?: () => void;
}

/** Lo que una fila necesita saber de cada universidad, ya calculado una vez. */
interface Contexto {
  costos: CostosPerfil;
  nivel: Nivel | null;
}

interface Fila {
  etiqueta: string;
  ayuda?: string;
  /** Valor numérico para decidir cuál es la mejor (si aplica). */
  numero?: (u: Universidad, c: Contexto) => number | null | undefined;
  /** Cómo se muestra. Si no se da, se usa `numero` con `formato`. */
  texto?: (u: Universidad, c: Contexto) => ReactNode;
  formato?: 'dinero' | 'porcentaje' | 'numero';
  /** Qué valor se marca como el mejor. Sin esto, la fila no marca nada. */
  mejor?: 'menor' | 'mayor';
  /** Fila de costos: un college de 2 años no "gana" en precio a una universidad de 4. */
  costo?: boolean;
  /** Si devuelve algo, la fila es una sola celda a lo ancho con ese texto (en vez de un dato por universidad). */
  aLoAncho?: () => ReactNode;
  /**
   * Filas de texto (sin `numero`): el valor en palabras, para decir si dos universidades son
   * "Igual" o "Distinto" al comparar contra una, y para el "Contra MIT: …" de la etiqueta.
   */
  plano?: (u: Universidad, c: Contexto) => string | null;
}

interface Grupo { titulo: string; filas: Fila[]; destacado?: boolean }

type Orden = 'guardado' | 'probabilidad' | 'costo' | 'admision';

/** Textos cortos a propósito: el selector muestra la opción elegida y en celular mide la mitad
 *  del ancho (~110px de texto, descontando la flecha). Con "(menor primero)" y similares se cortaban a la mitad. */
const ORDENES: { id: Orden; texto: string }[] = [
  { id: 'guardado', texto: 'Guardadas' },
  { id: 'probabilidad', texto: 'Más probables' },
  { id: 'costo', texto: 'Menor costo' },
  { id: 'admision', texto: 'Admiten más' },
];

/** Estados para elegir dónde vives, por nombre (sin los territorios chicos del Pacífico ni el grupo "Otras islas" del mapa). */
const ESTADOS = Object.entries(NOMBRES_ESTADOS)
  .filter(([sigla]) => !['AS', 'FM', 'GU', 'MH', 'MP', 'PW', 'IS'].includes(sigla))
  .sort((a, b) => a[1].localeCompare(b[1], 'es'));

const AYUDA_RESIDENTE = 'Para pagar la matrícula del estado y recibir ayuda del gobierno de EE. UU. normalmente hay que ser ciudadano o residente permanente y vivir en ese estado, en general desde hace al menos un año. Cada universidad decide quién cuenta como residente.';

/** Si no usa el SAT, se dice: explica por qué no hay puntajes. */
const sinSAT = (u: Universidad) => u.ADMCON7 === 'Ni requerido ni recomendado' ? 'No usa el SAT' : null;

const ordenNivel = (n: Nivel | null) => n == null ? 3 : NIVELES.findIndex(x => x.nivel === n);

function formatear(valor: number | null | undefined, formato: Fila['formato']): string | null {
  if (valor == null) return null;
  if (formato === 'dinero') return formatDinero(valor);
  if (formato === 'porcentaje') return formatPorcentaje(valor);
  return valor.toLocaleString('en-US');
}

/** Para quién están calculados los costos: "estudiante internacional", "vives en Texas". */
const textoPerfil = (p: Perfil) =>
  p.tipo === 'internacional' ? 'estudiante internacional'
    : p.estado ? `vives en ${NOMBRES_ESTADOS[p.estado] ?? p.estado}` : 'vives en EE. UU.';

function grupos(perfil: Perfil, puntaje: number): Grupo[] {
  const residente = perfil.tipo === 'eeuu';
  return [
    {
      // Lo que más pesa para decidir va primero y en grande: posibilidades, admisión, costo y salario.
      titulo: 'Lo esencial',
      destacado: true,
      filas: [
        {
          etiqueta: 'Tus posibilidades de entrar',
          ayuda: AYUDA_NIVELES,
          aLoAncho: () => puntaje > 0 ? null : 'Escribe tu SAT en "Tu SAT" (arriba de la tabla; en el celular, en "Más filtros") para ver tus posibilidades en cada una.',
          // Corta ("Alta"): la fila ya dice que se habla de tus posibilidades.
          // "Probabilidad alta" → "Alta", como la etiqueta corta de la celda.
          plano: (_, c) => c.nivel ? c.nivel.charAt(13).toUpperCase() + c.nivel.slice(14) : null,
          texto: (u, c) => c.nivel
            // key: al cambiar el puntaje, la etiqueta nueva entra con su animación.
            ? <span key={c.nivel} className="cifra-cambia"><EtiquetaNivel nivel={c.nivel} corta /></span>
            : <span className="comparar-sin-dato">{sinSAT(u) ?? 'No publica puntajes SAT'}</span>,
        },
        { etiqueta: 'Tasa de admisión', numero: u => u.ADM_RATE, formato: 'porcentaje' },
        {
          etiqueta: 'Costo anual total',
          ayuda: glosarioCampos.COSTO_TOTAL_ANUAL,
          numero: (_, c) => c.costos.total,
          formato: 'dinero',
          texto: (_, c) => c.costos.total != null ? `${c.costos.vidaEstimada ? '~' : ''}${formatDinero(c.costos.total)}` : null,
          mejor: 'menor',
          costo: true,
        },
        { etiqueta: 'Salario a 4 años', ayuda: glosarioCampos.MD_EARN_4YR, numero: u => u.MD_EARN_WNE_4YR, formato: 'dinero', mejor: 'mayor' },
      ],
    },
    {
      titulo: 'Admisión y SAT',
      filas: [
        { etiqueta: 'Rango SAT (25–75%)', ayuda: glosarioCampos.SAT_RANGO, texto: u => { const r = rangoSAT(u); return r ? `${r[0]}–${r[1]}` : sinSAT(u); },
          plano: u => { const r = rangoSAT(u); return r ? `${r[0]}–${r[1]}` : null; } },
        // Con número (sin "mejor"): al comparar contra una se ve cuántos puntos más o menos.
        { etiqueta: 'SAT promedio', numero: u => u.SAT_AVG, texto: u => u.SAT_AVG != null ? String(u.SAT_AVG) : sinSAT(u) },
        { etiqueta: 'Política SAT', ayuda: glosarioCampos.ADMCON7, texto: u => formatPoliticaSAT(u.ADMCON7),
          plano: u => u.ADMCON7 ? formatPoliticaSAT(u.ADMCON7) : null },
      ],
    },
    {
      titulo: `Costos al año (${textoPerfil(perfil)})`,
      filas: [
        {
          etiqueta: 'Matrícula anual',
          numero: (_, c) => c.costos.matricula,
          formato: 'dinero',
          // Debajo del monto, cuál de las dos matrículas es (solo si la universidad cobra distinto).
          texto: (_, c) => c.costos.matricula == null ? null : <>
            {formatDinero(c.costos.matricula)}
            {c.costos.tipoMatricula !== 'unica' && (
              <span className="comparar-sub">{c.costos.tipoMatricula === 'estado' ? 'Precio del estado' : 'Precio de fuera del estado'}</span>
            )}
          </>,
          mejor: 'menor',
          costo: true,
        },
        {
          etiqueta: 'Costo de vida',
          ayuda: glosarioCampos.COSTO_VIDA,
          numero: (_, c) => c.costos.costoVida,
          formato: 'dinero',
          texto: (_, c) => c.costos.costoVida == null ? null : <>
            {c.costos.vidaEstimada ? '~' : ''}{formatDinero(c.costos.costoVida)}
            {c.costos.vidaEstimada && <span className="comparar-sub">Estimado</span>}
          </>,
          mejor: 'menor',
          costo: true,
        },
        // El precio neto es de alumnos de EE. UU. con ayuda federal: a un internacional no le aplica.
        ...(residente ? [{
          etiqueta: 'Precio neto promedio',
          ayuda: glosarioCampos.NPT4,
          numero: (_: Universidad, c: Contexto) => c.costos.neto,
          formato: 'dinero' as const,
          texto: (u: Universidad, c: Contexto) => c.costos.neto != null ? formatDinero(c.costos.neto)
            : c.costos.tipoMatricula === 'fuera' ? `Solo para residentes de ${NOMBRES_ESTADOS[u.STABBR] ?? u.STABBR}` : null,
          mejor: 'menor' as const,
          costo: true,
        }] : []),
      ],
    },
    {
      titulo: 'Becas de la universidad',
      filas: [
        // Son cifras de todos los alumnos. A un internacional no se le marca "Mejor": la universidad
        // no publica cuántos extranjeros reciben beca, y la ficha le avisa que suelen ser bastantes menos.
        { etiqueta: 'Alumnos con beca', ayuda: glosarioCampos.BECAS_1ER_ANIO, numero: u => u.IGRNT_P != null ? u.IGRNT_P / 100 : null, formato: 'porcentaje', mejor: residente ? 'mayor' : undefined },
        { etiqueta: 'Beca promedio al año', numero: u => u.IGRNT_A, formato: 'dinero', mejor: residente ? 'mayor' : undefined },
      ],
    },
    {
      titulo: 'Sobre la universidad',
      filas: [
        { etiqueta: 'Alumnos de pregrado', numero: u => u.UGDS, formato: 'numero' },
        { etiqueta: 'Alumnos por profesor', ayuda: glosarioCampos.STUFACR, numero: u => u.STUFACR, texto: u => u.STUFACR != null ? `${u.STUFACR}:1` : null, mejor: 'menor' },
      ],
    },
  ];
}

const claseControl = (control: string | null) =>
  control === 'Pública' ? 'marca marca-publica' : 'marca marca-privada';

/** Visto bueno de "Mejor": dibujado, del mismo trazo que los demás íconos de la web. */
const IconoMejor = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** Íconos de las acciones de Mi lista: el mismo trazo redondeado que los demás de la web. */
const Icono = ({ children }: { children: ReactNode }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const IconoCopiado = () => <Icono><path d="M5 12.5l4.5 4.5L19 7.5" /></Icono>;
const IconoCompartir = () => <Icono><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></Icono>;
const IconoDescargar = () => <Icono><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></Icono>;
const IconoVaciar = () => <Icono><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></Icono>;

/** Una diferencia contra la universidad de referencia: el texto y si es mejor, peor o solo distinta. */
interface Diferencia { texto: string; tono: 'sube' | 'baja' | 'neutro' }

/**
 * Cuánto cambia una celda contra la referencia ("$35,054 menos", "9.6 pts más", "Igual").
 * Verde o rojo solo si la fila dice qué es mejor; si no (admisión, SAT promedio…), gris: se
 * informa sin juzgar. La palabra "más"/"menos" va siempre: el color nunca es la única señal.
 * null = no se muestra (falta un dato, o en costos se cruzan un college de 2 años y uno de 4).
 */
function diferencia(fila: Fila, u: Universidad, ref: Universidad, cu: Contexto, cr: Contexto, mezclaNiveles: boolean): Diferencia | null {
  if (fila.costo && mezclaNiveles && (u.ICLEVEL !== '4-Year' || ref.ICLEVEL !== '4-Year')) return null;
  if (fila.numero) {
    const v = fila.numero(u, cu), vr = fila.numero(ref, cr);
    if (v == null || vr == null) return null;
    const d = v - vr;
    if (d === 0) return { texto: 'Igual', tono: 'neutro' };
    const abs = Math.abs(d);
    const magnitud = fila.formato === 'porcentaje' ? `${(abs * 100).toFixed(1)} pts`
      : fila.formato === 'dinero' ? formatDinero(abs)
      : abs.toLocaleString('en-US', { maximumFractionDigits: 1 });
    const mejora = fila.mejor === 'menor' ? d < 0 : d > 0;
    return { texto: `${magnitud} ${d > 0 ? 'más' : 'menos'}`, tono: fila.mejor ? (mejora ? 'sube' : 'baja') : 'neutro' };
  }
  if (fila.plano) {
    const t = fila.plano(u, cu), tr = fila.plano(ref, cr);
    if (t == null || tr == null) return null;
    return { texto: t === tr ? 'Igual' : 'Distinto', tono: 'neutro' };
  }
  return null;
}

/** El valor de una celda en texto corto, para "Contra MIT: $89,340" en la etiqueta de la fila. */
function valorPlano(fila: Fila, u: Universidad, c: Contexto): string | null {
  const t = fila.texto?.(u, c);
  if (typeof t === 'string') return t;
  if (fila.numero) return formatear(fila.numero(u, c), fila.formato);
  return fila.plano?.(u, c) ?? null;
}

/**
 * Qué universidades se ven ahora en la caja que se desliza de lado ("ves 1–3"), y el ancho
 * visible, que usan las etiquetas pegadas a la izquierda para no correrse con las columnas.
 */
function useColumnasVisibles(envolturaRef: RefObject<HTMLDivElement | null>, cantidad: number, activo: boolean) {
  const [vista, setVista] = useState<{ desde: number; hasta: number; caben: boolean } | null>(null);
  useEffect(() => {
    const envoltura = envolturaRef.current;
    if (!envoltura || !activo || cantidad === 0) return;
    let cuadro = 0;
    const medir = () => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(() => {
        const visible = envoltura.clientWidth;
        envoltura.style.setProperty('--ancho-visible', `${visible}px`);
        const columna = envoltura.scrollWidth / cantidad;
        const inicio = envoltura.scrollLeft;
        // Cuenta como vista si se ve más de la mitad.
        const desde = Math.min(cantidad, Math.floor(inicio / columna + 0.5) + 1);
        const hasta = Math.max(desde, Math.min(cantidad, Math.floor((inicio + visible) / columna + 0.5)));
        setVista({ desde, hasta, caben: envoltura.scrollWidth <= visible + 2 });
      });
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(envoltura);
    envoltura.addEventListener('scroll', medir, { passive: true });
    return () => {
      cancelAnimationFrame(cuadro);
      observador.disconnect();
      envoltura.removeEventListener('scroll', medir);
    };
  }, [envolturaRef, cantidad, activo]);
  return activo && cantidad > 0 ? vista : null;
}

/**
 * Los nombres de las universidades, pegados arriba al bajar por la tabla. La tabla se
 * desplaza de lado dentro de su caja, y eso impide que su propio encabezado quede pegado
 * a la pantalla (sticky solo funciona dentro de la caja). Por eso esta franja es una copia
 * aparte: mide las columnas de la tabla y se corre de lado junto con ella. Es solo visual
 * (aria-hidden): el lector de pantalla ya tiene el encabezado real de cada columna.
 */
function useCabeceraPegada(envolturaRef: RefObject<HTMLDivElement | null>, theadRef: RefObject<HTMLTableSectionElement | null>, cantidad: number, apilada: boolean) {
  const [estado, setEstado] = useState<{ left: number; width: number; scroll: number; columnas: number[] } | null>(null);
  useEffect(() => {
    const envoltura = envolturaRef.current;
    const thead = theadRef.current;
    if (!envoltura || !thead) return;
    let cuadro = 0;
    const medir = () => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(() => {
        const alto = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--alto-barra')) || 0;
        const caja = envoltura.getBoundingClientRect();
        // Aparece cuando el encabezado real ya pasó por debajo de la barra de Educa, y se va
        // antes de que termine la tabla (no tapa la última fila ni el cierre).
        if (thead.getBoundingClientRect().bottom > alto || caja.bottom < alto + 140) { setEstado(null); return; }
        const columnas = Array.from(thead.rows[0].cells, c => c.getBoundingClientRect().width);
        setEstado({ left: caja.left, width: caja.width, scroll: envoltura.scrollLeft, columnas });
      });
    };
    medir();
    window.addEventListener('scroll', medir, { passive: true });
    window.addEventListener('resize', medir);
    envoltura.addEventListener('scroll', medir, { passive: true });
    return () => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener('scroll', medir);
      window.removeEventListener('resize', medir);
      envoltura.removeEventListener('scroll', medir);
    };
  // apilada: al pasar a celular la tabla pierde su columna de etiquetas y hay que volver a medir.
  }, [envolturaRef, theadRef, cantidad, apilada]);
  return estado;
}

/**
 * "Mi lista": las universidades guardadas, lado a lado, con la misma cara que la ficha
 * (bandas, foto, chips de tipo y ranking, cifras grandes). Arriba, un resumen de la lista
 * (tus posibilidades, el costo y el salario); en cada fila se marca la mejor cuando hay una
 * clara; al final, el siguiente paso con Educa. Quitar o vaciar se puede deshacer.
 */
export function ComparadorUniversidades({
  universidades, claves, guardadas, indiceBusqueda, puntajeSAT, onCambiarPuntajeSAT,
  onSeleccionar, onAgregar, onQuitar, onVaciar, onRestaurar, onVolver, avisoInicial, onAvisoInicialVisto,
}: Props) {
  const [perfil, setPerfil] = usePerfil();
  const [orden, setOrden] = useState<Orden>('guardado');
  // Una vez escrito el puntaje, su campo se reemplaza por el resumen; esto lo vuelve a abrir.
  const [cambiandoPuntaje, setCambiandoPuntaje] = useState(false);
  /** Solo en celular (en escritorio el CSS los muestra siempre): los controles de la tabla, desplegados. */
  const [verControles, setVerControles] = useState(false);
  /** "Comparar contra": la universidad de referencia (su clave), o null = nadie. */
  const [referencia, setReferencia] = useState<string | null>(null);
  // En celular cada fila va en dos líneas (la etiqueta arriba, pegada a la izquierda, y las
  // universidades debajo): la columna de etiquetas ocupaba media pantalla y se veía una sola.
  const celular = useMedia('(max-width: 640px)');

  // ---------- Avisos con "Deshacer" ----------
  const [aviso, setAviso] = useState<AvisoLista | null>(avisoInicial ?? null);
  const contadorAvisos = useRef(0);
  useEffect(() => { if (avisoInicial) onAvisoInicialVisto?.(); }, [avisoInicial, onAvisoInicialVisto]);
  const avisar = (texto: string, antes: string[] | null = null) => setAviso({ texto, antes, id: ++contadorAvisos.current });
  useEffect(() => {
    if (!aviso) return;
    // 8 segundos: lo justo para leerlo y arrepentirse, sin que se quede tapando la tabla.
    const t = setTimeout(() => setAviso(null), 8000);
    return () => clearTimeout(t);
  }, [aviso]);

  const quitar = (u: Universidad) => { avisar(`Quitaste ${u.INSTNM} de tu lista.`, claves); onQuitar(u); };
  const vaciar = () => { avisar('Vaciaste tu lista.', claves); onVaciar(); };
  // Al quitarse, el aviso queda un momento para desvanecerse.
  const [avisoVisible, avisoSaliendo] = usePresencia(aviso, 150);
  const deshacer = () => { if (aviso?.antes) onRestaurar(aviso.antes); setAviso(null); };

  // ---------- Agregar desde el buscador ----------
  const [texto, setTexto] = useState('');
  const [sugerir, setSugerir] = useState(false);
  const textoDiferido = useDeferredValue(texto);
  const resultado = useMemo(() => buscarUniversidades(indiceBusqueda, textoDiferido), [indiceBusqueda, textoDiferido]);
  const sugerencias = useMemo(() => resultado?.ordenadas.slice(0, 8) ?? [], [resultado]);
  const agregar = (u: Universidad) => {
    if (guardadas.has(claveUniversidad(u))) { avisar(`${u.INSTNM} ya está en tu lista.`); return; }
    avisar(`Agregaste ${u.INSTNM} a tu lista.`, claves);
    onAgregar(u);
  };

  // ---------- Datos de cada universidad, calculados una vez ----------
  const contextos = useMemo(() => new Map(universidades.map(u => [u, {
    costos: costosSegunPerfil(u, perfil),
    nivel: puntajeSAT > 0 ? clasificar(u, puntajeSAT) : null,
  }])), [universidades, perfil, puntajeSAT]);
  const ctx = (u: Universidad) => contextos.get(u)!;

  const ordenadas = useMemo(() => {
    const lista = [...universidades];
    // sort es estable: a igual valor, se respeta el orden en que se guardaron. Sin dato, al final.
    const porNumero = (f: (u: Universidad) => number | null | undefined, signo: 1 | -1) => (a: Universidad, b: Universidad) => {
      const x = f(a), y = f(b);
      if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0);
      return (x - y) * signo;
    };
    if (orden === 'probabilidad') lista.sort((a, b) => ordenNivel(contextos.get(a)!.nivel) - ordenNivel(contextos.get(b)!.nivel));
    if (orden === 'costo') lista.sort(porNumero(u => contextos.get(u)!.costos.total, 1));
    if (orden === 'admision') lista.sort(porNumero(u => u.ADM_RATE, -1));
    return lista;
  }, [universidades, orden, contextos]);

  const GRUPOS = useMemo(() => grupos(perfil, puntajeSAT), [perfil, puntajeSAT]);
  // ¿Se mezclan colleges de 2 años con universidades de 4? Entonces en costos solo compiten las de 4.
  const mezclaNiveles = ordenadas.some(u => u.ICLEVEL === '4-Year') && ordenadas.some(u => u.ICLEVEL !== '4-Year');

  // Lo usa el cierre de la página, que cambia si la lista no tiene ninguna de probabilidad alta.
  const conteo = NIVELES.map(n => ({ ...n, cantidad: ordenadas.filter(u => ctx(u).nivel === n.nivel).length }));

  const envolturaRef = useRef<HTMLDivElement>(null);
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const pegada = useCabeceraPegada(envolturaRef, theadRef, ordenadas.length, celular);
  const vista = useColumnasVisibles(envolturaRef, ordenadas.length, celular);
  // Si la de referencia se quitó de la lista, se vuelve a "Nadie" (sin efecto: se deriva).
  const ref = ordenadas.find(u => claveUniversidad(u) === referencia) ?? null;
  /** En celular no hay columna de etiquetas: las filas de título y de texto abarcan solo las universidades. */
  const columnasTabla = celular ? ordenadas.length : ordenadas.length + 1;

  // ---------- Compartir ----------
  // Tras copiar, el ícono pasa a un check por dos segundos (el número relanza la animación).
  const [copiado, setCopiado] = useState(0);
  const [checkVisible, setCheckVisible] = useState(false);
  useEffect(() => {
    if (!checkVisible) return;
    const t = setTimeout(() => setCheckVisible(false), 2000);
    return () => clearTimeout(t);
  }, [copiado, checkVisible]);
  const compartir = async () => {
    const ids = ordenadas.map(u => u.UNITID).filter((id): id is number => id != null);
    const url = `${window.location.origin}${import.meta.env.BASE_URL}?lista=${ids.join(',')}`;
    // Siempre se copia el enlace y, si el navegador tiene menú de compartir (Safari y Chrome en
    // Mac, celulares), además se abre, con sus integraciones (WhatsApp, correo, AirDrop…).
    // Las dos cosas se piden juntas, sin esperar una a la otra: el navegador solo abre el menú
    // justo después del clic, y si se espera a que termine de copiar, Safari lo bloquea.
    const hayMenu = typeof navigator.share === 'function';
    navigator.clipboard.writeText(url).then(
      () => { setCheckVisible(true); setCopiado(c => c + 1); avisar('Copiamos el enlace de tu lista. Pégalo en WhatsApp, en un correo o donde quieras.'); },
      // Sin portapapeles (algunos navegadores lo bloquean) y sin menú: que lo copie a mano.
      () => { if (!hayMenu) window.prompt('Copia el enlace de tu lista:', url); },
    );
    if (hayMenu) {
      try {
        await navigator.share({ title: 'Mi lista de universidades', text: 'Mira las universidades que estoy comparando en College Finder de Educa:', url });
      } catch { /* la persona cerró el menú: el enlace ya quedó copiado */ }
    }
  };

  const n = ordenadas.length;
  const subtitulo = n === 0 ? 'Todavía no guardas universidades.'
    : n === 1 ? 'Tienes 1 universidad. Agrega otra para compararlas: en cada fila marcaremos la mejor.'
    : `Tienes ${n} universidades, guardadas en este navegador. En cada fila marcamos la mejor.`;

  // En el mismo hueco de la barra de arriba que el buscador de los pasos, los resultados y la
  // ficha: debajo del título parecía otra cosa y no se entendía para qué era. Aquí, elegir una
  // universidad la agrega a la lista (lo dice el texto de adentro).
  const huecoBarra = document.getElementById(ID_BUSCADOR_BARRA);
  const buscador = huecoBarra && createPortal(
    <Buscador id="mi-lista-buscador" etiqueta="Agrega una universidad a tu lista" etiquetaOculta compacto
      placeholder="Agrega una universidad a tu lista" conservarTexto={false}
      busquedaNombre={texto} setBusquedaNombre={setTexto}
      mostrarSugerencias={sugerir} setMostrarSugerencias={setSugerir}
      sugerencias={sugerencias} sonAproximadas={resultado?.aproximado ?? false}
      onSeleccionar={agregar} />,
    huecoBarra,
  );

  return (
    <main className="mi-lista">
      {/* Migas de pan, como en la ficha: "← Resultados" vuelve a la lista con los filtros de antes. */}
      <div className="migas">
        <div className="in">
          <nav className="migas-ruta" aria-label="Ruta">
            <a href={import.meta.env.BASE_URL} onClick={e => { e.preventDefault(); onVolver(); }}>
              <span aria-hidden="true">←</span> Resultados
            </a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Mi lista</span>
          </nav>
        </div>
      </div>

      {/* El aviso vive siempre en la página (vacío): así el lector de pantalla lo anuncia al cambiar. */}
      <div className="aviso-lista-zona" role="status" aria-live="polite">
        {avisoVisible && (
          <div className={`aviso-lista${avisoSaliendo ? ' aviso-lista-saliendo' : ''}`} key={avisoVisible.id}>
            <span>{avisoVisible.texto}</span>
            {avisoVisible.antes && <button type="button" className="aviso-lista-deshacer" onClick={deshacer}>Deshacer</button>}
            <button type="button" className="aviso-lista-cerrar" onClick={() => setAviso(null)} aria-label="Cerrar aviso">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        )}
      </div>

      {/* CABECERA: título, acciones y el resumen de la lista. */}
      <section className="banda banda-blanco mi-lista-cabecera">
        <div className="in">
          <div className="mi-lista-titulo-fila">
            <div>
              <h1 className="mi-lista-titulo">Mi lista</h1>
              <p className="banda-subtitulo">{subtitulo}</p>
            </div>
            {n > 0 && (
              <div className="mi-lista-acciones">
                {/* Ícono + una palabra: solo el ícono no lo reconoce todo el mundo. En celular queda
                    solo el ícono, en la misma fila que el título (la palabra la sigue leyendo el
                    lector de pantalla): así la tabla se ve antes. */}
                <button type="button" className="boton-enlace" onClick={compartir} title="Copia el enlace de tu lista y ábrelo para compartir">
                  <span key={String(checkVisible)} className={copiado ? 'icono-cambia' : undefined} style={{ display: 'inline-flex' }}>
                    {checkVisible ? <IconoCopiado /> : <IconoCompartir />}
                  </span><span className="mi-lista-accion-texto">Compartir</span>
                </button>
                {/* No descarga directo: abre la ventana de imprimir, donde se elige "Guardar como PDF". */}
                <button type="button" className="boton-enlace" onClick={() => window.print()} title="Guardar en PDF o imprimir"
                  aria-label="Guardar en PDF o imprimir">
                  <IconoDescargar /><span className="mi-lista-accion-texto">PDF</span>
                </button>
                <button type="button" className="boton-enlace" onClick={vaciar} title="Vaciar la lista">
                  <IconoVaciar /><span className="mi-lista-accion-texto">Vaciar</span>
                </button>
              </div>
            )}
          </div>

          {buscador}

          {n === 0 ? (
            <div className="mi-lista-vacia">
              <p>
                Búscala en el buscador de arriba para agregarla, o toca la <strong>estrella</strong> en
                cualquier universidad de los resultados o en su ficha. La lista se guarda en este navegador: no hace falta crear una cuenta.
              </p>
              <button type="button" className="boton-marino" onClick={onVolver}>Explorar universidades</button>
            </div>
          ) : null}
        </div>
      </section>

      {n > 0 && (
        <section className="banda banda-gris" aria-label="Comparación">
          <div className="in">
            {/* En celular los controles se esconden tras "Más filtros" (como en los resultados): ocupaban
                media pantalla y no dejaban ver la lista. El botón resume lo elegido, para no tener que abrirlo. */}
            <button type="button" className={`resultados-mas-filtros mi-lista-ver-controles${verControles ? ' resultados-mas-filtros-abierto' : ''}`}
              aria-expanded={verControles} aria-controls="mi-lista-controles" onClick={() => setVerControles(v => !v)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
              {verControles ? 'Ocultar filtros' : 'Más filtros'}
              {!verControles && (
                <span className="mi-lista-resumen-controles">
                  {/* "Sin SAT" a la vista: la tabla pide el puntaje, y en celular el campo está aquí dentro. */}
                  {[puntajeSAT > 0 ? `SAT ${puntajeSAT}` : 'Sin SAT', perfil.tipo === 'internacional' ? 'Internacional' : 'Vivo en EE. UU.',
                    ORDENES.find(o => o.id === orden)?.texto].filter(Boolean).join(' · ')}
                </span>
              )}
            </button>
            {/* Puntaje, perfil y orden: cambian lo que muestra la tabla, por eso van justo encima de ella.
                Cada control lleva su etiqueta arriba, como los campos de la hoja de filtros. */}
            <div id="mi-lista-controles" className={`mi-lista-controles${verControles ? ' mi-lista-controles-abiertos' : ''}`}>
              {/* El puntaje sigue haciendo falta para la fila de posibilidades de la tabla. */}
              <div className="mi-lista-control mi-lista-control-puntaje">
                <span className="mi-lista-control-etiqueta">Tu SAT</span>
                <div className="mi-lista-puntaje">
                  {puntajeSAT > 0 && !cambiandoPuntaje ? (
                    <div className="total-sat total-sat-listo mi-lista-puntaje-listo">
                      <strong className="numero mi-lista-puntaje-valor">{puntajeSAT}</strong>
                      <button type="button" className="mi-lista-puntaje-cambiar" onClick={() => setCambiandoPuntaje(true)} aria-label="Cambiar mi puntaje SAT">Cambiar</button>
                    </div>
                  ) : (
                    <>
                      <InputTotalSAT id="sat-total-lista" etiqueta="Tu SAT" total={0} autoFocus={cambiandoPuntaje} placeholder="1250"
                        onEscribir={() => {}} setSoloTotal={v => { if (v > 0) { onCambiarPuntajeSAT(v); setCambiandoPuntaje(false); } }} />
                      {cambiandoPuntaje && <button type="button" className="mi-lista-puntaje-cambiar" onClick={() => setCambiandoPuntaje(false)}>Cancelar</button>}
                    </>
                  )}
                </div>
              </div>
              <div className="mi-lista-control mi-lista-control-perfil">
                <span id="perfil-titulo" className="mi-lista-control-etiqueta">Calcular costos para</span>
                <div className="perfil">
                  <div className="segmento" role="radiogroup" aria-labelledby="perfil-titulo">
                    <label className={perfil.tipo === 'internacional' ? 'activo' : undefined}>
                      <input type="radio" name="perfil" checked={perfil.tipo === 'internacional'}
                        onChange={() => setPerfil({ tipo: 'internacional' })} />
                      Estudiante internacional
                    </label>
                    <label className={perfil.tipo === 'eeuu' ? 'activo' : undefined}>
                      <input type="radio" name="perfil" checked={perfil.tipo === 'eeuu'}
                        onChange={() => setPerfil({ tipo: 'eeuu', estado: perfil.tipo === 'eeuu' ? perfil.estado : null })} />
                      Vivo en EE. UU.
                    </label>
                  </div>
                  {perfil.tipo === 'eeuu' && (
                    <span className="perfil-estado">
                      <label htmlFor="perfil-estado" className="visualmente-oculto">Estado donde vives</label>
                      <select id="perfil-estado" value={perfil.estado ?? ''} onChange={e => setPerfil({ tipo: 'eeuu', estado: e.target.value || null })}>
                        <option value="">Elige tu estado</option>
                        {ESTADOS.map(([sigla, nombre]) => <option key={sigla} value={sigla}>{nombre}</option>)}
                      </select>
                      <InfoTooltip sobre="Vivo en EE. UU." texto={AYUDA_RESIDENTE} />
                    </span>
                  )}
                </div>
              </div>
              <label className="mi-lista-control mi-lista-orden">
                <span className="mi-lista-control-etiqueta">Ordenar por</span>
                <select value={orden} onChange={e => setOrden(e.target.value as Orden)}>
                  {ORDENES.map(o => (
                    <option key={o.id} value={o.id} disabled={o.id === 'probabilidad' && puntajeSAT === 0}>{o.texto}</option>
                  ))}
                </select>
              </label>
            </div>

            {/* Comparar contra: una de la lista como referencia; cada celda dice cuánto más o menos
                que ella. Reemplaza al "Mostrar solo diferencias", que con datos reales no ocultaba nada. */}
            {n > 1 && (
              <div className="comparar-contra-control">
                <span id="comparar-contra-titulo" className="mi-lista-control-etiqueta">Comparar contra</span>
                <div className="comparar-contra-chips" role="radiogroup" aria-labelledby="comparar-contra-titulo">
                  {[null, ...ordenadas].map(u => {
                    const clave = u ? claveUniversidad(u) : null;
                    const elegida = (ref ? claveUniversidad(ref) : null) === clave;
                    return (
                      <label key={clave ?? 'nadie'} className={`comparar-contra-chip${elegida ? ' comparar-contra-chip-elegida' : ''}`} title={u?.INSTNM}>
                        <input type="radio" name="comparar-contra" className="visualmente-oculto" checked={elegida}
                          onChange={() => setReferencia(clave)} />
                        {u ? nombreCorto(u.INSTNM) : 'Nadie'}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {celular && vista && !vista.caben && (
              <p className="comparar-vista" aria-hidden="true">
                {n} universidades · ves {vista.desde}–{vista.hasta} {vista.hasta < n ? '→' : '←'}
              </p>
            )}

            {pegada && (
              <div className="comparar-pegada" aria-hidden="true" style={{ left: pegada.left, width: pegada.width }}>
                <div className="comparar-pegada-fila" style={{ transform: `translateX(${-pegada.scroll}px)` }}>
                  {pegada.columnas.map((ancho, i) => {
                    // En escritorio la primera columna es la de etiquetas (la tapa la esquina).
                    const u = celular ? ordenadas[i] : i > 0 ? ordenadas[i - 1] : undefined;
                    return <div key={i} style={{ width: ancho }} className="comparar-pegada-celda">{u && (celular ? nombreCorto(u.INSTNM) : u.INSTNM)}</div>;
                  })}
                </div>
                {!celular && <div className="comparar-pegada-esquina" style={{ width: pegada.columnas[0] }}>Mi lista</div>}
              </div>
            )}

            <div className="panel comparar-envoltura" ref={envolturaRef}>
              {/* Columnas iguales: si no, el navegador las reparte según el largo de cada texto y las
                  fotos salen de distinto tamaño. Con muchas universidades, la tabla crece y se desliza. */}
              <table className={`comparar-tabla${celular ? ' comparar-tabla-apilada' : ''}`} style={{ '--universidades': n } as CSSProperties}>
                <thead ref={theadRef}>
                  <tr>
                    {!celular && <th scope="col" className="comparar-esquina"><span className="visualmente-oculto">Dato</span></th>}
                    {ordenadas.map((u, i) => {
                      const ranking = posicionUSNews(u);
                      return (
                        <th scope="col" id={`mi-lista-uni-${i}`} key={claveUniversidad(u)} className={`comparar-uni${u === ref ? ' comparar-ref' : ''}`}>
                          <div className="comparar-foto">
                            <FotoUniversidad uni={u} miniatura />
                            {/* Lejos del nombre (que abre la ficha), en la esquina de la foto. */}
                            <button type="button" className="comparar-quitar" onClick={() => quitar(u)} aria-label={`Quitar ${u.INSTNM} de Mi lista`} title="Quitar de Mi lista">
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                            </button>
                          </div>
                          <button type="button" className="comparar-nombre" onClick={() => onSeleccionar(u)} title={u.INSTNM}>
                            {celular ? <><span aria-hidden="true">{nombreCorto(u.INSTNM)}</span><span className="visualmente-oculto">{u.INSTNM}</span></> : u.INSTNM}
                          </button>
                          <span className="comparar-lugar">{u.CITY}, {u.STABBR}</span>
                          <span className="marcas">
                            {ranking && (
                              <span className={`marca marca-ranking marca-ranking-${nivelRanking(ranking.puesto)}`} title={`${NOMBRE_LISTA[ranking.lista]}. Fuente: ${FUENTE_USNEWS}`}>
                                {textoPuesto(ranking)}
                              </span>
                            )}
                            {u.CONTROL && <span className={claseControl(u.CONTROL)}>{u.CONTROL === 'Pública' ? 'Pública' : 'Privada'}</span>}
                            {u.ICLEVEL === '2-Year' && <span className="marca">2 años</span>}
                          </span>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                {GRUPOS.map((grupo, g) => (
                  <tbody key={grupo.titulo} className={grupo.destacado ? 'comparar-destacado' : undefined}>
                    <tr className="comparar-grupo">
                      {/* El título va en un span pegado a la izquierda: al correr la tabla no se pierde. */}
                      <th scope="rowgroup" colSpan={columnasTabla}><span>{grupo.titulo}</span></th>
                    </tr>
                    {grupo.filas.flatMap((fila, f) => {
                      const idFila = `mi-lista-fila-${g}-${f}`;
                      const textoEtiqueta = <span className="con-ayuda">{fila.etiqueta}{fila.ayuda && <InfoTooltip sobre={fila.etiqueta} texto={fila.ayuda} />}</span>;
                      const ancho = fila.aLoAncho?.();
                      if (ancho) {
                        return celular ? [
                          <tr key={`${fila.etiqueta}-e`} className="comparar-fila-etiqueta"><th id={idFila} colSpan={n}><div className="comparar-etiqueta-pegada">{textoEtiqueta}</div></th></tr>,
                          <tr key={fila.etiqueta}><td colSpan={n} headers={idFila} className="comparar-ancho"><span>{ancho}</span></td></tr>,
                        ] : [
                          <tr key={fila.etiqueta}><th scope="row">{textoEtiqueta}</th><td colSpan={n} className="comparar-ancho"><span>{ancho}</span></td></tr>,
                        ];
                      }
                      const numeros = ordenadas.map(u => fila.numero?.(u, ctx(u)) ?? null);
                      // Compiten las que tienen dato (y en costos, solo las de 4 años si se mezclan).
                      const compiten = numeros.filter((v, i): v is number =>
                        v != null && !(fila.costo && mezclaNiveles && ordenadas[i].ICLEVEL !== '4-Year'));
                      // Se marca solo si hay al menos dos valores y no son todos iguales.
                      const objetivo = fila.mejor && compiten.length >= 2 && new Set(compiten).size > 1
                        ? (fila.mejor === 'menor' ? Math.min(...compiten) : Math.max(...compiten))
                        : null;
                      const esMejor = (i: number) => objetivo != null && numeros[i] === objetivo
                        && !(fila.costo && mezclaNiveles && ordenadas[i].ICLEVEL !== '4-Year');
                      // ¿Todas dicen lo mismo? Entonces en vez del ganador va "Igual en todas".
                      const valores = fila.numero ? numeros : ordenadas.map(u => fila.plano?.(u, ctx(u)) ?? null);
                      const todasIguales = n > 1 && valores.every(v => v != null) && new Set(valores).size === 1;
                      const ganadoras = ordenadas.filter((_, i) => esMejor(i));
                      const valorRef = ref ? valorPlano(fila, ref, ctx(ref)) : null;
                      const contra = ref && (
                        <span className="comparar-contra">Contra {nombreCorto(ref.INSTNM)}: {valorRef ?? 'sin dato'}</span>
                      );

                      const celdas = ordenadas.map((u, i) => {
                        const contenido = fila.texto ? fila.texto(u, ctx(u)) : formatear(numeros[i], fila.formato);
                        const mejor = esMejor(i);
                        const dif = ref && u !== ref ? diferencia(fila, u, ref, ctx(u), ctx(ref), mezclaNiveles) : null;
                        return (
                          <td key={claveUniversidad(u)} headers={celular ? `${idFila} mi-lista-uni-${i}` : undefined}
                            className={`numero${mejor ? ' comparar-mejor' : ''}${u === ref ? ' comparar-ref' : ''}`}>
                            {contenido ?? <span className="comparar-sin-dato">Sin dato</span>}
                            {mejor && (
                              <span className="comparar-insignia"><IconoMejor />Mejor<span className="visualmente-oculto"> de tu lista</span></span>
                            )}
                            {u === ref && <span className="comparar-referencia">Referencia</span>}
                            {dif && <span className={`comparar-dif comparar-dif-${dif.tono}`}>{dif.texto}<span className="visualmente-oculto"> que {ref!.INSTNM}</span></span>}
                          </td>
                        );
                      });

                      if (!celular) {
                        return [<tr key={fila.etiqueta}><th scope="row">{textoEtiqueta}{contra}</th>{celdas}</tr>];
                      }
                      // Celular: la etiqueta en su propia línea, pegada a la izquierda al deslizar, con
                      // quién gana a la derecha (aunque su columna esté fuera de la pantalla).
                      return [
                        <tr key={`${fila.etiqueta}-e`} className="comparar-fila-etiqueta">
                          <th id={idFila} colSpan={n}>
                            <div className="comparar-etiqueta-pegada">
                              {textoEtiqueta}
                              {ganadoras.length > 0 ? (
                                <span className="comparar-ganadora">
                                  <IconoMejor /><span className="visualmente-oculto">Mejor: </span>
                                  <span className="comparar-ganadora-nombre">{nombreCorto(ganadoras[0].INSTNM)}</span>
                                  {ganadoras.length > 1 && ` y ${ganadoras.length - 1} más`}
                                </span>
                              ) : todasIguales && <span className="comparar-igual">Igual en todas</span>}
                              {contra}
                            </div>
                          </th>
                        </tr>,
                        <tr key={fila.etiqueta} className="comparar-fila-datos">{celdas}</tr>,
                      ];
                    })}
                  </tbody>
                ))}
              </table>
            </div>
            <p className="fuente">
              Ranking: U.S. News {EDICION_USNEWS}. "~" = costo de vida estimado. Los costos son antes de becas.
              {mezclaNiveles && ' En costos, los colleges de 2 años no compiten por "Mejor" con las universidades de 4 años: sus precios no son comparables.'}
              {' '}Fotos de Wikimedia Commons: el autor y la licencia de cada una están en su ficha.
            </p>
          </div>
        </section>
      )}

      {/* EL SIGUIENTE PASO: revisar la lista con un consejero. Es el único amarillo de la vista. */}
      {n > 0 && (
        <section className="banda banda-contacto" aria-labelledby="cierre-lista-titulo">
          <div className="in cierre-educa">
            <div className="cierre-educa-texto">
              <h2 id="cierre-lista-titulo" className="banda-titulo">
                {puntajeSAT > 0 && conteo[0].cantidad === 0 && conteo.some(c => c.cantidad > 0)
                  ? 'Tu lista todavía no tiene universidades con probabilidad alta.'
                  : '¿Revisamos tu lista con un consejero de Educa?'}
              </h2>
              <p>
                {puntajeSAT > 0 && conteo[0].cantidad === 0 && conteo.some(c => c.cantidad > 0)
                  ? 'Un consejero de Educa te ayuda a equilibrarla con universidades donde tienes más posibilidades, y en el curso SAT te preparas para subir tu puntaje.'
                  : 'Te ayudamos a confirmar que tu lista esté equilibrada, a entender los costos y a preparar cada postulación.'}
              </p>
            </div>
            <div className="cierre-educa-accion">
              <a className="boton-sol" href={CONTACTO} target="_blank" rel="noopener noreferrer">
                Habla con un consejero de Educa
                <span className="visualmente-oculto"> (se abre en otra pestaña)</span>
              </a>
              <p className="cierre-educa-nota">Admission Counseling y curso SAT · Educa College Prep</p>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
