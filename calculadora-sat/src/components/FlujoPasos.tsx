import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Universidad } from '../types';
import type { ArchivoSalarios } from '../utils/salariosCarreras';
import { nombreCarrera } from '../utils/salariosCarreras';
import { resumirNombres } from '../utils/formatters';
import { usePerfil, esInternacional } from '../utils/perfil';
import { soloCiudadanos } from '../data/soloCiudadanos';
import { PreguntasPerfil } from './PreguntasPerfil';
import { SINONIMOS_CARRERAS } from '../data/carrerasEspanol';
import { NOMBRES_ESTADOS, OTRAS_ISLAS } from '../utils/estados';
import { PRECIO_MAXIMO_SLIDER } from '../utils/filtrosURL';
import { MapaCuadritos } from './MapaCuadritos';
import { CARRERAS_COMUNES, PRESUPUESTOS, TITULOS_PASOS } from '../data/pasos';
import { FichaEstado } from './FichaEstado';
import { TextoFuentes } from './AvisoFuentes';
import { InfoTooltip } from './InfoTooltip';
import { noPideSAT, satPromedio } from '../utils/nivelSAT';

const minusculasSinTildes = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const dinero = (n: number) => `$${n.toLocaleString('en-US')}`;

/** Una salida cuando quedan pocas: qué respuesta cambiar y cuántas encajarían (ver App). */
export interface Sugerencia {
  texto: string;
  boton: string;
  aplicar: () => void;
}

interface Props {
  paso: number;
  setPaso: (paso: number) => void;
  /** Termina los pasos y muestra los resultados. */
  onTerminar: () => void;
  /** Todas las universidades: para el total y la ficha del estado. */
  universidades: Universidad[];
  /** Cuántas pasan los filtros elegidos hasta ahora (el mismo número que tendrá la lista). */
  encajan: number;
  /** De esas, cuántas publican el salario de la carrera elegida (null = sin carrera). */
  conCarrera: number | null;
  /** Universidades por estado con las demás respuestas (sin contar el lugar): el mapa de calor. */
  conteoEstados: Record<string, number>;
  sugerencia: Sugerencia | null;
  carreras: string[];
  setCarreras: (cips: string[]) => void;
  archivoCarreras: ArchivoSalarios | null;
  estados: string[];
  setEstados: (estados: string[]) => void;
  excluidos: string[];
  setExcluidos: (estados: string[]) => void;
  precio: number;
  setPrecio: (precio: number) => void;
  /** Eligió "Más de $80,000" (sin tope, como "Aún no sé", pero es una respuesta). */
  masDeTope: boolean;
  setMasDeTope: (valor: boolean) => void;
  /** Rango de SAT promedio de las universidades (desde, hasta); null = cualquiera. */
  satRango: [number, number] | null;
  setSatRango: (rango: [number, number] | null) => void;
  /** Con un rango elegido, sumar también las que no publican SAT porque no lo piden. */
  satSinRequisito: boolean;
  setSatSinRequisito: (valor: boolean) => void;
}

/**
 * El número de "Por ahora encajan" baja (o sube) contando hasta el valor nuevo, en vez de saltar:
 * es la parte que se siente al responder. Con "reducir movimiento" cambia de una vez.
 */
function useNumeroAnimado(valor: number): number {
  const [mostrado, setMostrado] = useState(valor);
  const actual = useRef(valor);
  useEffect(() => {
    const desde = actual.current;
    if (desde === valor) return;
    let cuadro = 0;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cuadro = requestAnimationFrame(() => { actual.current = valor; setMostrado(valor); });
      return () => cancelAnimationFrame(cuadro);
    }
    const inicio = performance.now();
    const DURACION = 450; // entre --duration-slow y --duration-very-slow: es el momento de la portada
    const avanzar = (ahora: number) => {
      const p = Math.min(1, (ahora - inicio) / DURACION);
      const suave = 1 - (1 - p) ** 3;
      actual.current = Math.round(desde + (valor - desde) * suave);
      setMostrado(actual.current);
      if (p < 1) cuadro = requestAnimationFrame(avanzar);
    };
    cuadro = requestAnimationFrame(avanzar);
    return () => cancelAnimationFrame(cuadro);
  }, [valor]);
  return mostrado;
}

/**
 * "Cuéntanos de ti" en 4 pasos cortos, todos opcionales: carrera, dónde, presupuesto y SAT (al
 * final, como un dato más). Cada respuesta es un filtro real de la lista, así "Por ahora encajan"
 * dice exactamente cuántas va a haber. Pensado para quien entra por primera vez; el resto puede
 * saltar directo a los resultados. El buscador de universidades vive en la barra de arriba.
 */
export function FlujoPasos(props: Props) {
  const { paso, setPaso, onTerminar, universidades, encajan, conCarrera, sugerencia,
    carreras, archivoCarreras, estados, excluidos, precio, masDeTope, satRango } = props;

  const siguiente = () => (paso < 4 ? setPaso(paso + 1) : onTerminar());
  // "Saltar" solo cuando el paso no tiene respuesta: con algo elegido hacía lo mismo que Siguiente
  // pero conservando lo elegido, y eso engañaba.
  const respondido = [carreras.length > 0, estados.length > 0 || excluidos.length > 0, precio < PRECIO_MAXIMO_SLIDER || masDeTope,
    satRango != null][paso - 1];

  // Hacia dónde entra el paso nuevo: desde la derecha al avanzar, desde la izquierda al volver.
  // Se calcula al cambiar de paso, durante el render (sin esperar un efecto que lo dibuje tarde).
  const [pasoAnterior, setPasoAnterior] = useState(paso);
  const [direccion, setDireccion] = useState<'adelante' | 'atras'>('adelante');
  if (paso !== pasoAnterior) {
    setDireccion(paso > pasoAnterior ? 'adelante' : 'atras');
    setPasoAnterior(paso);
  }

  // Al cambiar de paso, el foco va a la pregunta nueva: así el lector de pantalla la anuncia y el
  // teclado sigue desde ahí (no desde el botón "Siguiente", que quedaba abajo). No al entrar.
  const primeraVez = useRef(true);
  useEffect(() => {
    if (primeraVez.current) { primeraVez.current = false; return; }
    document.getElementById('paso-titulo')?.focus({ preventScroll: true });
  }, [paso]);
  // [lo que se ve siempre, lo que se agrega si hay lugar]: en celulares angostos "Siguiente:
  // presupuesto" no cabía al lado de Atrás y Saltar, y el texto se salía de la píldora.
  const [siguienteCorto, siguienteLargo] = ([
    ['Siguiente', ': dónde'], ['Siguiente', ': presupuesto'], ['Siguiente', ': tu SAT'], ['Ver', ' mis universidades'],
  ] as const)[paso - 1];
  const nombreElegidas = resumirNombres([...new Set(carreras.map(c => CARRERAS_COMUNES.find(g => g.cips.includes(c))?.nombre ?? nombreCarrera(c, archivoCarreras)))]);
  const encajanAnimado = useNumeroAnimado(encajan);

  // En celular la barra de abajo va fija a la pantalla (CSS): pegada al final del contenido, al
  // cambiar de paso se iba hacia abajo y volvía. Su alto (cambia con la sugerencia o la carrera)
  // se reserva abajo del contenido para que nunca lo tape.
  const barraRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const barra = barraRef.current;
    if (!barra) return;
    const publicar = () => document.documentElement.style.setProperty('--alto-flujo-barra', `${barra.offsetHeight}px`);
    publicar();
    const observador = new ResizeObserver(publicar);
    observador.observe(barra);
    return () => observador.disconnect();
  }, []);

  return (
    <div className="flujo">
      <div className="flujo-arriba">
        <div className="in flujo-arriba-in">
          <nav className="flujo-progreso" aria-label="Pasos">
            <span>Paso {paso} de 4</span>
            <span className="flujo-rayas">
              {TITULOS_PASOS.map((titulo, i) => (
                <button key={titulo} type="button" className={`flujo-raya${i < paso ? ' flujo-raya-hecha' : ''}`}
                  aria-current={i + 1 === paso ? 'step' : undefined} aria-label={`Ir al paso ${i + 1}: ${titulo}`}
                  onClick={() => setPaso(i + 1)} />
              ))}
            </span>
          </nav>
        </div>
      </div>

      {/* La key hace que cada paso entre con su animación (CSS: .flujo-paso-adelante / -atras). */}
      <div key={paso} className={`in flujo-cuerpo flujo-paso-${direccion}`}>
        <ContenidoPaso {...props} />
      </div>

      {/* Fija abajo, como el total de un carrito: siempre a la vista y junto al botón de avanzar. */}
      <div className="flujo-barra" ref={barraRef}>
        <div className="in flujo-barra-in">
          <div className="flujo-cuenta-zona">
            {/* El número animado es solo visual: al lector de pantalla se le anuncia el valor final, una vez. */}
            <p className="flujo-cuenta" aria-hidden="true">
              <span className="flujo-cuenta-etiqueta">Por ahora encajan</span>
              <strong className="flujo-cuenta-numero numero">{encajanAnimado.toLocaleString('en-US')}</strong>
              <span className="flujo-cuenta-de">de {universidades.length.toLocaleString('en-US')} universidades</span>
              {conCarrera != null && (
                <span className="flujo-cuenta-carrera">{conCarrera.toLocaleString('en-US')} publican el salario de {nombreElegidas}</span>
              )}
            </p>
            <p className="visualmente-oculto" aria-live="polite">
              Por ahora encajan {encajan.toLocaleString('en-US')} de {universidades.length.toLocaleString('en-US')} universidades.
            </p>
            {sugerencia && (
              <p className="flujo-sugerencia" role="status">
                {sugerencia.texto}
                <button type="button" className="boton-enlace" onClick={sugerencia.aplicar}>{sugerencia.boton}</button>
              </p>
            )}
          </div>
          {/* Atrás y Saltar son píldoras grises del mismo alto que Siguiente, en la misma fila: en
              celular "Saltar" quedaba en otra línea, debajo, y no se veía. */}
          <div className="flujo-botones">
            {paso > 1 && (
              <button type="button" className="flujo-boton-gris" onClick={() => setPaso(paso - 1)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
                Atrás
              </button>
            )}
            {!respondido && (
              <button type="button" className="flujo-boton-gris" onClick={siguiente}>
                Saltar<span className="flujo-saltar-largo"> este paso</span>
              </button>
            )}
            <button type="button" className="boton-sol" onClick={siguiente} aria-label={siguienteCorto + siguienteLargo}>
              <span className="flujo-siguiente-texto">
                {siguienteCorto}
                {/* En el paso 4, angosto, queda "Ver universidades" (la clase cambia solo "mis"). */}
                {paso === 4
                  ? <><span className="flujo-siguiente-largo"> mis</span> universidades</>
                  : <span className="flujo-siguiente-largo">{siguienteLargo}</span>}
              </span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Lo que necesita cada paso para dibujarse (sin la barra de abajo ni el recorrido). */
type PropsContenido = Pick<Props, 'paso' | 'universidades' | 'conteoEstados' | 'carreras' | 'setCarreras' | 'archivoCarreras'
  | 'estados' | 'setEstados' | 'excluidos' | 'setExcluidos' | 'precio' | 'setPrecio' | 'masDeTope' | 'setMasDeTope'
  | 'satRango' | 'setSatRango' | 'satSinRequisito' | 'setSatSinRequisito'>;

/** La pregunta de un paso: la usan los pasos y la burbuja de los resultados. */
function ContenidoPaso(p: PropsContenido) {
  return (
    <>
      {p.paso === 1 && <PasoCarrera carreras={p.carreras} setCarreras={p.setCarreras} archivoCarreras={p.archivoCarreras} />}
      {p.paso === 2 && (
        <PasoDonde estados={p.estados} setEstados={p.setEstados} excluidos={p.excluidos} setExcluidos={p.setExcluidos}
          conteo={p.conteoEstados} universidades={p.universidades} />
      )}
      {p.paso === 3 && (
        <PasoPresupuesto precio={p.precio} setPrecio={p.setPrecio} masDeTope={p.masDeTope} setMasDeTope={p.setMasDeTope}
          universidades={p.universidades} />
      )}
      {p.paso === 4 && (
        <PasoSAT satRango={p.satRango} setSatRango={p.setSatRango} universidades={p.universidades}
          satSinRequisito={p.satSinRequisito} setSatSinRequisito={p.setSatSinRequisito} />
      )}
    </>
  );
}

/**
 * Cambiar una respuesta sin salir de los resultados: el paso se abre en una burbuja encima de la
 * lista (en celular, una hoja que sube desde abajo). Los cambios se aplican en vivo, abajo se ve
 * cuántas quedan, y se cierra con "Listo", tocando fuera, con Escape o con el "atrás" del celular
 * (App la abre como una entrada del historial). Antes llevaba de vuelta a los pasos y había que
 * volver a pasar por ellos.
 */
export function PasoEnBurbuja(props: PropsContenido & { encajan: number; onCerrar: () => void }) {
  const { paso, encajan, onCerrar, universidades } = props;
  /** El nombre corto de cada paso, para la cabecera de la burbuja. */
  const NOMBRES_PASO_BURBUJA = ['Carrera', 'Dónde', 'Presupuesto', 'SAT promedio'];
  const encajanAnimado = useNumeroAnimado(encajan);

  // Al abrir, el foco va a la pregunta (el lector de pantalla la anuncia); al cerrar, se devuelve
  // a lo que lo tenía antes (el chip que se tocó).
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    document.getElementById('paso-titulo')?.focus({ preventScroll: true });
    return () => antes?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const alEscape = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alEscape);
    return () => document.removeEventListener('keydown', alEscape);
  }, [onCerrar]);

  // Va directo en <body> (no dentro de #root): en la portada los hijos de #root tienen ancho
  // máximo de 1280px, y el fondo oscuro debe tapar toda la pantalla, también en monitores anchos.
  return createPortal(
    // Tocar el fondo (fuera de la burbuja) la cierra; los toques dentro no llegan al fondo.
    <div className="paso-burbuja-fondo" onClick={e => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className={`paso-burbuja${paso === 2 ? ' paso-burbuja-ancha' : ''}`} role="dialog" aria-modal="true" aria-labelledby="paso-titulo">
        {/* Cabecera fija: deja claro que es una ventana encima de los resultados (y no otra
            página), con la x siempre a mano aunque se baje dentro del paso. */}
        <div className="paso-burbuja-cabeza">
          <span className="paso-burbuja-asa" aria-hidden="true" />
          <p className="paso-burbuja-etiqueta">Cambiar tu respuesta · <strong>{NOMBRES_PASO_BURBUJA[paso - 1]}</strong></p>
          <button type="button" className="paso-burbuja-cerrar" onClick={onCerrar} aria-label="Cerrar">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        </div>
        <div className="paso-burbuja-cuerpo">
          <ContenidoPaso {...props} />
        </div>
        <div className="paso-burbuja-pie">
          <p className="flujo-cuenta" aria-hidden="true">
            <span className="flujo-cuenta-etiqueta">Encajan</span>
            <strong className="flujo-cuenta-numero numero">{encajanAnimado.toLocaleString('en-US')}</strong>
            <span className="flujo-cuenta-de">de {universidades.length.toLocaleString('en-US')}</span>
          </p>
          <p className="visualmente-oculto" aria-live="polite">Encajan {encajan.toLocaleString('en-US')} universidades.</p>
          <button type="button" className="boton-sol" onClick={onCerrar}>Listo</button>
        </div>
      </div>
    </div>
,
    document.body,
  );
}

/* ---------------------------------------------------------------- Paso 1 */

function PasoCarrera({ carreras, setCarreras, archivoCarreras }: { carreras: string[]; setCarreras: (c: string[]) => void; archivoCarreras: ArchivoSalarios | null }) {
  const [texto, setTexto] = useState('');

  // Cuántas universidades ofrecen cada carrera: el número de cada botón.
  const porCarrera = useMemo(() => {
    const conteo = new Map<string, number>();
    if (!archivoCarreras) return conteo;
    for (const filas of Object.values(archivoCarreras.universidades)) {
      for (const [cip] of filas) conteo.set(cip, (conteo.get(cip) ?? 0) + 1);
    }
    return conteo;
  }, [archivoCarreras]);
  // Para los botones de arriba: una universidad cuenta una vez aunque tenga los dos códigos de Computación.
  const conteoComunes = useMemo(() => CARRERAS_COMUNES.map(g => {
    if (!archivoCarreras) return null;
    let n = 0;
    for (const filas of Object.values(archivoCarreras.universidades)) if (filas.some(([cip]) => g.cips.includes(cip))) n++;
    return n;
  }), [archivoCarreras]);

  const elegida = (cips: string[]) => cips.every(c => carreras.includes(c));
  const alternar = (cips: string[]) => setCarreras(elegida(cips) ? carreras.filter(c => !cips.includes(c)) : [...new Set([...carreras, ...cips])]);

  // Buscar entre todas las carreras (en español, en inglés o por sinónimo: "programación").
  const buscada = minusculasSinTildes(texto.trim());
  const encontradas = useMemo(() => {
    if (!archivoCarreras || buscada.length < 2) return [];
    return Object.keys(archivoCarreras.carreras)
      .filter(cip => minusculasSinTildes(`${nombreCarrera(cip, archivoCarreras)} ${archivoCarreras.carreras[cip]} ${SINONIMOS_CARRERAS[cip] ?? ''}`).includes(buscada))
      .sort((a, b) => (porCarrera.get(b) ?? 0) - (porCarrera.get(a) ?? 0))
      .slice(0, 8);
  }, [archivoCarreras, buscada, porCarrera]);

  // Las elegidas desde el buscador (no son uno de los botones de arriba): se muestran para poder quitarlas.
  const sueltas = carreras.filter(c => !CARRERAS_COMUNES.some(g => g.cips.includes(c)));

  return (
    <section className="flujo-tarjeta" aria-labelledby="paso-titulo">
      <h1 id="paso-titulo" className="flujo-titulo" tabIndex={-1}>¿Qué quieres estudiar?</h1>
      <p className="flujo-subtitulo">Elige una o varias. Te mostraremos cuánto ganan sus egresados en cada universidad.</p>
      {/* El buscador va primero: debajo de las sugerencias, en celular quedaba fuera de la pantalla
          y parecía que solo se podía elegir entre esas seis. Lo encontrado aparece justo debajo. */}
      <label className="flujo-campo">
        Busca tu carrera
        <input type="search" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej.: Ingeniería, Medicina, Diseño…" />
      </label>
      {encontradas.length > 0 && (
        <div className="flujo-opciones">
          {encontradas.map(cip => (
            <button key={cip} type="button" className="flujo-pastilla" aria-pressed={carreras.includes(cip)}
              onClick={() => setCarreras(carreras.includes(cip) ? carreras.filter(c => c !== cip) : [...carreras, cip])}>
              {nombreCarrera(cip, archivoCarreras)}
              <span className="flujo-pastilla-numero numero">{(porCarrera.get(cip) ?? 0).toLocaleString('en-US')}</span>
            </button>
          ))}
        </div>
      )}
      {buscada.length >= 2 && archivoCarreras && encontradas.length === 0 && (
        <p className="flujo-nota">No encontramos “{texto.trim()}”. Prueba con otra palabra, en español o en inglés.</p>
      )}
      <p className="flujo-etiqueta-sugerencias">O elige una de las más comunes</p>
      <div className="flujo-opciones">
        {CARRERAS_COMUNES.map((g, i) => (
          <button key={g.nombre} type="button" className="flujo-pastilla" aria-pressed={elegida(g.cips)} onClick={() => alternar(g.cips)}>
            {g.nombre}
            {conteoComunes[i] != null && <span className="flujo-pastilla-numero numero">{conteoComunes[i]!.toLocaleString('en-US')}</span>}
          </button>
        ))}
        <button type="button" className="flujo-pastilla flujo-pastilla-nose" aria-pressed={carreras.length === 0} onClick={() => setCarreras([])}>Aún no sé</button>
      </div>
      {sueltas.length > 0 && (
        <div className="flujo-opciones">
          {sueltas.map(cip => (
            <button key={cip} type="button" className="flujo-pastilla" aria-pressed onClick={() => setCarreras(carreras.filter(c => c !== cip))}
              aria-label={`Quitar ${nombreCarrera(cip, archivoCarreras)}`}>
              {nombreCarrera(cip, archivoCarreras)} <span aria-hidden="true">✕</span>
            </button>
          ))}
        </div>
      )}
      <div className="flujo-notas">
        <p className="flujo-nota">El número: cuántas universidades ofrecen la carrera (bachiller). Las que no lo informan se quedan, al final.</p>
        {/* La nota de fuentes del pie, en corto: en los pasos no hay pie (la barra de abajo va pegada al borde). */}
        <p className="flujo-nota"><TextoFuentes corto /></p>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Paso 2 */

function PasoDonde({ estados, setEstados, excluidos, setExcluidos, conteo, universidades }: {
  estados: string[]; setEstados: (e: string[]) => void; excluidos: string[]; setExcluidos: (e: string[]) => void;
  conteo: Record<string, number>; universidades: Universidad[];
}) {
  // Dos modos que no se mezclan: elegir dónde (quedan esos) o descartar dónde no (quedan los demás).
  const [modo, setModo] = useState<'incluir' | 'excluir'>(excluidos.length > 0 ? 'excluir' : 'incluir');
  const excluir = modo === 'excluir';
  const marcados = excluir ? excluidos : estados;
  const setMarcados = excluir ? setExcluidos : setEstados;

  // La ficha muestra el estado bajo el mouse; si no hay ninguno, el último que se tocó.
  const [encima, setEncima] = useState<string | null>(null);
  const [ultimo, setUltimo] = useState<string | null>(marcados[marcados.length - 1] ?? null);
  const enFicha = encima ?? (ultimo && marcados.includes(ultimo) ? ultimo : marcados[marcados.length - 1] ?? null);

  // Al entrar a "no quiero", todos los cuadritos tiemblan una vez: avisa que el mapa cambió de modo.
  const [temblando, setTemblando] = useState(false);
  useEffect(() => {
    if (!temblando) return;
    const espera = setTimeout(() => setTemblando(false), 500);
    return () => clearTimeout(espera);
  }, [temblando]);

  const cambiarModo = (nuevo: 'incluir' | 'excluir') => {
    if (nuevo === modo) return;
    // Lo marcado en un modo no tiene sentido en el otro: se empieza de cero.
    setModo(nuevo);
    if (nuevo === 'excluir') { setExcluidos([]); setTemblando(true); } else setEstados([]);
    setUltimo(null);
  };
  const cambiar = (lista: string[], st: string) => {
    setMarcados(lista);
    setUltimo(st);
  };

  // En celular los cuadritos del noreste son chicos para el dedo: también se pueden buscar por nombre.
  const [texto, setTexto] = useState('');
  const buscado = minusculasSinTildes(texto.trim());
  const encontrados = buscado
    ? Object.entries(NOMBRES_ESTADOS)
      // Las islas sueltas no: se eligen juntas en "Otras islas" (buscar "Guam" lleva ahí).
      .filter(([st, nombre]) => conteo[st] != null && !OTRAS_ISLAS.has(st)
        && minusculasSinTildes(`${nombre} ${st}${st === 'IS' ? ' ' + [...OTRAS_ISLAS].map(i => NOMBRES_ESTADOS[i]).join(' ') : ''}`).includes(buscado))
      .slice(0, 6)
    : [];
  const alternar = (st: string) => cambiar(marcados.includes(st) ? marcados.filter(x => x !== st) : [...marcados, st], st);

  return (
    <div className="flujo-donde">
      <div className="flujo-donde-mapa">
        {/* El título y los dos modos en una fila: cada línea que se ahorra arriba es mapa más grande. */}
        <div className="flujo-donde-cabeza">
          <h1 id="paso-titulo" className="flujo-titulo" tabIndex={-1}>
            {excluir ? '¿Dónde no te gustaría estudiar?' : '¿Dónde te gustaría estudiar?'}
          </h1>
          <div className="flujo-modo" role="group" aria-label="Cómo elegir el lugar">
            <button type="button" aria-pressed={!excluir} onClick={() => cambiarModo('incluir')}>Dónde quiero</button>
            <button type="button" aria-pressed={excluir} onClick={() => cambiarModo('excluir')}>Dónde no quiero</button>
          </div>
        </div>
        <MapaCuadritos conteo={conteo} seleccion={marcados} foco={enFicha} onCambiar={cambiar} onEncima={setEncima}
          modo={modo} calor temblando={temblando} />
        <div className="flujo-donde-lista">
          <label className="flujo-campo">
            Busca un estado
            <input type="search" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ej.: Texas, Florida…" />
          </label>
          {encontrados.length > 0 && (
            <div className="flujo-opciones">
              {encontrados.map(([st, nombre]) => (
                <button key={st} type="button" className={`flujo-pastilla${excluir ? ' flujo-pastilla-excluir' : ''}`}
                  aria-pressed={marcados.includes(st)} onClick={() => alternar(st)}>
                  {nombre}
                  <span className="flujo-pastilla-numero numero">{(conteo[st] ?? 0).toLocaleString('en-US')}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <aside className="flujo-donde-ficha" aria-label="Ficha del estado">
        {/* Primero las cifras del estado (lo que se mira al pasar por el mapa); debajo, lo elegido. */}
        {enFicha ? (
          <FichaEstado estado={enFicha} universidades={universidades} />
        ) : (
          <>
            <h2 className="ficha-estado-titulo">Pasa por un estado del mapa</h2>
            <p className="flujo-nota">Aquí verás cuántas universidades tiene, cuánto cuestan y cuáles son las mejores.</p>
          </>
        )}
        {marcados.length > 0 && (
          <div className="flujo-marcados">
            <p className="flujo-marcados-titulo">
              {excluir ? `Descartaste ${marcados.length}` : `Elegiste ${marcados.length}`} {marcados.length === 1 ? 'estado' : 'estados'}
              <button type="button" className="boton-enlace" onClick={() => { setMarcados([]); setUltimo(null); }}>Quitar todos</button>
            </p>
            <div className="flujo-chips">
              {marcados.map(st => (
                <span key={st} className={`flujo-chip${excluir ? ' flujo-chip-excluido' : ''}${st === enFicha ? ' flujo-chip-activo' : ''}`}>
                  <button type="button" aria-pressed={st === enFicha} onClick={() => setUltimo(st)}>{NOMBRES_ESTADOS[st] ?? st}</button>
                  <button type="button" aria-label={`Quitar ${NOMBRES_ESTADOS[st] ?? st}`} onClick={() => cambiar(marcados.filter(x => x !== st), st)}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

/* ---------------------------------------------------------------- Paso 3 */

function PasoPresupuesto({ precio, setPrecio, masDeTope, setMasDeTope, universidades }: {
  precio: number; setPrecio: (p: number) => void; masDeTope: boolean; setMasDeTope: (v: boolean) => void; universidades: Universidad[];
}) {
  // Quién es: cambia el costo de las públicas de su estado (ya viene en COSTO_ANUAL, desde App) y,
  // sin ciudadanía, quita las academias militares. Se pregunta aquí porque es donde cambia el precio.
  const [perfil, setPerfil] = usePerfil();
  const ocultar = perfil.estatus !== 'ciudadano';
  const entran = useMemo(() => PRESUPUESTOS.map(p => universidades.filter(u =>
    u.COSTO_ANUAL != null && u.COSTO_ANUAL <= p && !(ocultar && soloCiudadanos(u))).length), [universidades, ocultar]);
  // La más cara, para el detalle de "Más de $80,000": así se ve que el tope real es más alto.
  const masCara = useMemo(() => Math.max(0, ...universidades.map(u => u.COSTO_ANUAL ?? 0)), [universidades]);
  const tope = PRESUPUESTOS[PRESUPUESTOS.length - 1];
  const pagaMatriculaDelEstado = !esInternacional(perfil) && perfil.viveEnEEUU && perfil.estado != null;
  const sinTope = precio >= PRECIO_MAXIMO_SLIDER;
  const elegir = (p: number, mas = false) => { setPrecio(p); setMasDeTope(mas); };
  return (
    <section className="flujo-tarjeta" aria-labelledby="paso-titulo">
      <h1 id="paso-titulo" className="flujo-titulo" tabIndex={-1}>¿Cuánto podría pagar tu familia al año?</h1>
      <p className="flujo-subtitulo">Sin presión: lo puedes cambiar cuando quieras, y en cada ficha verás cuánta beca suelen dar.</p>
      {/* Antes de los montos: de esto depende cuánto cuesta cada una para ti. */}
      <div className="flujo-perfil">
        <PreguntasPerfil perfil={perfil} setPerfil={setPerfil} />
      </div>
      <div className="flujo-presupuestos">
        {PRESUPUESTOS.map((p, i) => (
          <button key={p} type="button" className="flujo-caja" aria-pressed={precio === p} onClick={() => elegir(p)}>
            <span className="flujo-caja-titulo">Hasta {dinero(p)}</span>
            <span className="flujo-caja-detalle">{entran[i].toLocaleString('en-US')} entran</span>
          </button>
        ))}
        {/* Sin esta opción, "Hasta $80,000" parecía el máximo y dejaba fuera a ~170 (MIT, Harvard,
            Chicago…). Muestra todas, como "Aún no sé", pero cuenta como respuesta. */}
        <button type="button" className="flujo-caja" aria-pressed={sinTope && masDeTope} onClick={() => elegir(PRECIO_MAXIMO_SLIDER, true)}>
          <span className="flujo-caja-titulo">Más de {dinero(tope)}</span>
          <span className="flujo-caja-detalle">Entran todas (la más cara, ~{dinero(Math.round(masCara / 1000) * 1000)})</span>
        </button>
        <button type="button" className="flujo-caja" aria-pressed={sinTope && !masDeTope} onClick={() => elegir(PRECIO_MAXIMO_SLIDER)}>
          <span className="flujo-caja-titulo">Aún no sé</span>
          <span className="flujo-caja-detalle">Te mostramos todas</span>
        </button>
      </div>
      <p className="flujo-nota">
        Costo al año = matrícula + costo de vida, antes de becas (College Scorecard).{' '}
        {pagaMatriculaDelEstado
          ? `En las públicas de ${NOMBRES_ESTADOS[perfil.estado!] ?? perfil.estado} usamos la matrícula del estado; en las demás, la de fuera del estado.`
          : 'En las públicas usamos la matrícula de fuera del estado, la que pagas si no vives en ese estado.'}
        {' '}Las que no lo publican se quedan, al final.
      </p>
    </section>
  );
}

/* ---------------------------------------------------------------- Paso 4 */

/** Qué es el SAT, para quien nunca lo escuchó (la "?" del título del paso 4). */
const AYUDA_SAT = 'El SAT es un examen de matemática y de lectura y redacción, en inglés, que piden muchas universidades de EE. UU. para admitir estudiantes. El puntaje va de 400 a 1600 y se puede dar varias veces, también desde fuera de EE. UU. Hoy muchas universidades lo dejan opcional o no lo toman en cuenta.';

/** Extremos del deslizador del SAT y su paso. Con las dos manijas en los extremos = cualquier SAT. */
const SAT_MIN = 400, SAT_MAX = 1600, SAT_PASO = 10, SAT_SEPARACION = 50;

function PasoSAT({ satRango, setSatRango, universidades, satSinRequisito, setSatSinRequisito }: {
  satRango: [number, number] | null; setSatRango: (r: [number, number] | null) => void; universidades: Universidad[];
  satSinRequisito: boolean; setSatSinRequisito: (valor: boolean) => void;
}) {
  // Un deslizador con dos manijas (desde y hasta), sin cuadros ni campos: se arrastra y listo.
  const [desde, hasta] = satRango ?? [SAT_MIN, SAT_MAX];
  const promedios = useMemo(() => universidades.map(satPromedio).filter((p): p is number => p != null), [universidades]);
  const enRango = promedios.filter(p => p >= desde && p <= hasta).length;
  // Las que no publican SAT porque no lo piden: se suman con la casilla de al lado de la cuenta.
  const sinRequisito = useMemo(() => universidades.filter(u => satPromedio(u) == null && noPideSAT(u)).length, [universidades]);
  const todo = desde <= SAT_MIN && hasta >= SAT_MAX;
  const cambiar = (d: number, h: number) => setSatRango(d <= SAT_MIN && h >= SAT_MAX ? null : [d, h]);
  const pct = (v: number) => `${((v - SAT_MIN) / (SAT_MAX - SAT_MIN)) * 100}%`;

  return (
    <section className="flujo-tarjeta" aria-labelledby="paso-titulo">
      {/* La "?" va al lado del título y no dentro: dentro, el lector de pantalla leía el título
          con "Más información sobre el SAT" pegado. */}
      <div className="flujo-titulo-fila">
        <h1 id="paso-titulo" className="flujo-titulo" tabIndex={-1}>¿Qué SAT promedio buscas?</h1>
        <InfoTooltip sobre="el SAT" texto={AYUDA_SAT} />
      </div>
      <p className="flujo-subtitulo">El puntaje SAT promedio de los alumnos de cada universidad. También puedes sumar las que no piden el SAT.</p>

      <div className="sat-rango">
        <p className="sat-rango-valor" aria-live="polite">
          {todo ? <strong>Cualquier SAT</strong> : <><strong className="numero">{desde}</strong> a <strong className="numero">{hasta}</strong></>}
          <span className="sat-rango-cuenta">
            {(todo ? promedios.length : enRango).toLocaleString('en-US')} universidades publican un SAT promedio {todo ? '' : 'en este rango'}
          </span>
          {/* Al costado de la cuenta: con un rango elegido, sumar las que no piden el SAT. Sin rango no
              hace falta (ya se ven todas). */}
          {!todo && sinRequisito > 0 && (
            <label className={`sat-sin-requisito${satSinRequisito ? ' sat-sin-requisito-activo' : ''}`}>
              <input type="checkbox" checked={satSinRequisito} onChange={e => setSatSinRequisito(e.target.checked)} />
              Incluir {sinRequisito.toLocaleString('en-US')} que no piden el SAT
            </label>
          )}
        </p>
        <div className="sat-deslizante">
          <span className="sat-riel" aria-hidden="true" />
          <span className="sat-tramo" aria-hidden="true" style={{ left: pct(desde), width: `calc(${pct(hasta)} - ${pct(desde)})` }} />
          {/* Dos deslizadores encimados: cada uno mueve una manija y no puede pasar al otro. */}
          <input type="range" min={SAT_MIN} max={SAT_MAX} step={SAT_PASO} value={desde} aria-label="SAT promedio desde"
            onChange={e => cambiar(Math.min(Number(e.target.value), hasta - SAT_SEPARACION), hasta)} />
          <input type="range" min={SAT_MIN} max={SAT_MAX} step={SAT_PASO} value={hasta} aria-label="SAT promedio hasta"
            onChange={e => cambiar(desde, Math.max(Number(e.target.value), desde + SAT_SEPARACION))} />
        </div>
        <div className="sat-rango-extremos" aria-hidden="true"><span>{SAT_MIN}</span><span>{SAT_MAX}</span></div>
      </div>
      <p className="flujo-nota">SAT promedio de College Scorecard; si una universidad no lo publica, el punto medio de su rango de puntajes (25–75%).</p>
    </section>
  );
}
