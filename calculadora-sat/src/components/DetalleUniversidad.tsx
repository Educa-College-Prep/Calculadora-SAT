import { useEffect, useMemo, useRef, useState } from 'react';
import { soloCiudadanos } from '../data/soloCiudadanos';
import { MarcaSoloCiudadanos } from './MarcaSoloCiudadanos';
import type { MouseEvent, ReactNode } from 'react';
import type { Universidad } from '../types';
import { formatDinero, formatPorcentaje, formatPoliticaSAT } from '../utils/formatters';
import { glosarioCampos } from '../utils/glosarioCampos';
import { calcularCostoVida } from '../utils/costos';
import { usePerfil, costosSegunPerfil, textoPerfil } from '../utils/perfil';
import { etiquetaSAT, etiquetaSelectividad } from '../utils/etiquetasNivel';
import type { EtiquetaNivel } from '../utils/etiquetasNivel';
import { similaresParaFicha } from '../utils/similares';
import { urlCalculadora, NOTA_CALCULADORA } from '../utils/enlacesUniversidad';
import { ALIASES } from '../utils/aliases';
import { InfoTooltip } from './InfoTooltip';
import { BotonGuardar } from './BotonGuardar';
import { FotoUniversidad, CreditoFoto } from './FotoUniversidad';
import { UniversidadesSimilares } from './UniversidadesSimilares';
import { posicionUSNews, nivelRanking, NOMBRE_LISTA, FUENTE_USNEWS, EDICION_USNEWS } from '../data/rankingUSNews';
import { RangosSAT } from './RangosSAT';
import { BuscadorFicha } from './BuscadorFicha';
import type { IndiceBusqueda } from '../utils/busqueda';
import { CierreEduca } from './CierreEduca';
import { DemografiaAdmision } from './DemografiaAdmision';
import { CostosFinanciamiento } from './CostosFinanciamiento';
import { SobreUniversidad, ContactoUniversidad } from './InfoUniversidad';
import { CONTACTO } from './BarraEduca';
import { VideosEduca } from './VideoUniversidad';
import { EVENTO_VER_TOUR, VIDEOS_UNIVERSIDADES, tieneVideos } from '../data/videosUniversidades';
import { FECHAS_POSTULACION } from '../data/fechasPostulacion';
import { SalarioPorCarrera } from './SalarioPorCarrera';
import { useSalariosCarreras } from '../utils/salariosCarreras';
import { useALaVista } from '../utils/useDesplazamiento';
import { etiquetaControl } from '../utils/tipoControl';

interface Props {
  uni: Universidad;
  onVolver: () => void;
  guardada: boolean;
  onAlternarGuardada: (uni: Universidad) => void;
  /** Todas las universidades, para buscar las similares. */
  universidades: Universidad[];
  onSeleccionar: (uni: Universidad) => void;
  /** El índice del buscador de la portada, para buscar otra universidad desde la ficha. */
  indiceBusqueda: IndiceBusqueda;
}

/**
 * Casilla de "Lo esencial": un dato clave con su explicación a un toque y, en admisión y SAT,
 * una etiqueta de nivel debajo del número ("Élite", "Top 1%"). Sin etiqueta no se dibuja nada.
 * `corta` es la etiqueta abreviada para celular ("SAT promedio").
 */
function Esencial({ etiqueta, corta, valor, ayuda, nivel }: {
  etiqueta: string; corta?: string; valor: string | null; ayuda?: string; nivel?: EtiquetaNivel | null;
}) {
  return (
    <div className="esencial">
      <dt className="esencial-etiqueta">
        {corta ? <><span className="solo-ancho">{etiqueta}</span><span className="solo-movil">{corta}</span></> : etiqueta}
        {ayuda && <InfoTooltip sobre={etiqueta} texto={ayuda} />}
      </dt>
      <dd className={`esencial-valor numero${valor == null ? ' esencial-vacio' : ''}`}>{valor ?? 'Sin dato'}</dd>
      {nivel && (
        <dd className="esencial-nivel">
          {/* El nivel nunca se dice solo con el color: el texto siempre está. */}
          <span className={`punto-nivel punto-nivel-${nivel.nivel}`} title={nivel.explicacion}>
            <i aria-hidden="true" />{nivel.nombre}
            {/* El title no llega con teclado ni con el dedo: el lector de pantalla oye la explicación. */}
            <span className="visualmente-oculto">: {nivel.explicacion}</span>
          </span>
        </dd>
      )}
    </div>
  );
}

/**
 * Banda de la ficha: ocupa todo el ancho de la pantalla, con el contenido centrado (máx. 1280px).
 * Las bandas alternan gris y blanco para separar secciones sin bordes; "marca" es la azul de
 * Experiencia Educa. Con `id`, la barra de pestañas puede saltar a ella.
 */
function Banda({ id, fondo, titulo, subtitulo, children }: {
  id?: string; fondo: 'gris' | 'blanco' | 'marca'; titulo?: string; subtitulo?: ReactNode; children: ReactNode;
}) {
  return (
    <section id={id} className={`banda banda-${fondo}`}>
      <div className="in">
        {titulo && (
          <header className="banda-cabecera">
            <h2 className="banda-titulo">{titulo}</h2>
            {subtitulo && <p className="banda-subtitulo">{subtitulo}</p>}
          </header>
        )}
        {children}
      </div>
    </section>
  );
}

/** Panel con fondo gris claro y bordes redondeados, dentro de una banda blanca o gris. */
function Panel({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: ReactNode }) {
  return (
    <div className="ficha-panel">
      {/* La ayuda va junto al título, no dentro: así el título no se lee "… Más información". */}
      <div className="titulo-con-ayuda">
        <h3 className="ficha-panel-titulo">{titulo}</h3>
        {ayuda && <InfoTooltip sobre={titulo} texto={ayuda} />}
      </div>
      {children}
    </div>
  );
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Lista de plazos de postulación, con un bloque de fecha (día grande y mes) a la izquierda. */
function FechasPostulacion({ unitid }: { unitid: number }) {
  const fechas = FECHAS_POSTULACION[unitid];
  return (
    <>
      <ul className="fechas">
        {fechas.plazos.map(p => {
          // Sin pasar por Date, que con la zona horaria podría correr el día.
          const [, mes, dia] = p.fecha.split('-').map(Number);
          return (
            <li key={p.nombre}>
              <span className="fecha-bloque" aria-hidden="true">
                <span className="fecha-dia">{dia}</span>
                <span className="fecha-mes">{MESES_CORTOS[mes - 1]}</span>
              </span>
              <span>
                <strong>{p.nombre}</strong>
                <span className="visualmente-oculto">: {dia} de {MESES_CORTOS[mes - 1]}.</span>
                <span className="fecha-descripcion">{p.descripcion}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="fuente">Ciclo {fechas.ciclo}. Fuente: web de admisión de la universidad. Confírmalas antes de postular.</p>
    </>
  );
}

/** Secciones de la barra de pestañas, en el orden de la página. */
const SECCIONES = [
  { id: 'resumen', texto: 'Resumen' },
  { id: 'experiencia', texto: 'Experiencia Educa' },
  { id: 'admision', texto: 'Admisión' },
  { id: 'costos', texto: 'Costos' },
  { id: 'contacto', texto: 'Contacto' },
];

/**
 * La pestaña activa es la de la sección que cruza una franja en el centro de la pantalla
 * (entre el 40% y el 45% de la altura): así cambia cuando la sección ya ocupa la vista, no
 * apenas asoma su borde.
 */
function useSeccionActiva(ids: string[]): string {
  const [activa, setActiva] = useState(ids[0]);
  const clave = ids.join(',');
  useEffect(() => {
    const observador = new IntersectionObserver(
      entradas => entradas.forEach(e => { if (e.isIntersecting) setActiva(e.target.id); }),
      { rootMargin: '-40% 0px -55% 0px' }
    );
    clave.split(',').forEach(id => { const s = document.getElementById(id); if (s) observador.observe(s); });
    return () => observador.disconnect();
  }, [clave]);
  return activa;
}

/**
 * Lleva a una sección sin cambiar la URL. Un enlace "#costos" normal agregaría una entrada al
 * historial y el navegador avisaría "popstate", que la app entiende como "atrás": cerraría la
 * ficha. El href queda para que el enlace siga siendo un enlace (teclado, lector de pantalla).
 */
function irASeccion(e: MouseEvent<HTMLAnchorElement>, id: string) {
  e.preventDefault();
  const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById(id)?.scrollIntoView({ behavior: suave ? 'smooth' : 'auto' });
}

const claseControl = (control: string | null) =>
  control === 'Pública' ? 'marca marca-publica' : 'marca marca-privada';

export function DetalleUniversidad({ uni, onVolver, guardada, onAlternarGuardada, universidades, onSeleccionar, indiceBusqueda }: Props) {
  // Lo que cuesta un año según quién eres (lo preguntan los pasos y Mi lista): la matrícula del
  // estado si tienes ciudadanía o green card y vives en el de la universidad; si no, la de fuera.
  // Antes era siempre la de fuera: con green card en California, UCLA decía $53,331 en vez de $15,729.
  const [perfil] = usePerfil();
  const costos = costosSegunPerfil(uni, perfil);
  const matricula = costos.matricula;
  const costoVida = calcularCostoVida(uni);
  const costoTotal = costos.total;
  const ayudaMatricula = costos.tipoMatricula === 'estado' ? glosarioCampos.TUITIONFEE_IN
    : costos.tipoMatricula === 'fuera' ? glosarioCampos.TUITIONFEE_OUT : glosarioCampos.TUITIONFEE_UNICA;
  const ayudaTotal = `Matrícula ${costos.tipoMatricula === 'estado' ? 'del estado' : costos.tipoMatricula === 'fuera' ? 'para alumnos de otros estados y del extranjero' : 'anual'} + costo de vida, antes de becas. Calculado para: ${textoPerfil(perfil)}. Abajo, en "Costos y financiamiento", lo ves con más detalle.`;
  const aprox = costoVida?.estimado ? '~' : '';
  const ranking = posicionUSNews(uni);
  const similares = useMemo(() => similaresParaFicha(uni, universidades), [uni, universidades]);
  const salariosCarreras = useSalariosCarreras(uni.UNITID);
  const videos = uni.UNITID != null ? VIDEOS_UNIVERSIDADES[uni.UNITID] : undefined;
  const conVideos = tieneVideos(videos);
  const conFechas = uni.UNITID != null && FECHAS_POSTULACION[uni.UNITID] != null;
  const calculadora = urlCalculadora(uni.NPCURL);
  // Admisión: la probabilidad alta/media/baja se quitó de la ficha (18/12/2026); quedan los
  // puntajes de los admitidos y, al lado, postulantes y fechas.
  const hayIzquierda = uni.APPLCN != null || conFechas;
  const conSalarios = salariosCarreras != null
    && (salariosCarreras.length > 0 || uni.MD_EARN_WNE_1YR != null || uni.MD_EARN_WNE_4YR != null);
  // Nombre corto para la barra de pestañas: la sigla conocida ("NYU", "MIT") o el nombre entero.
  const nombreCorto = ALIASES[uni.INSTNM]?.find(a => a.length <= 8 && a === a.toUpperCase()) ?? uni.INSTNM;

  // Sin videos no hay banda Experiencia Educa, así que tampoco su pestaña.
  const secciones = SECCIONES.filter(s => s.id !== 'experiencia' || conVideos);
  const activa = useSeccionActiva(secciones.map(s => s.id));

  // El nombre corto aparece en la barra recién cuando el hero salió de pantalla (la barra
  // ya está pegada arriba y el nombre grande no se ve).
  const heroRef = useRef<HTMLElement>(null);
  const heroALaVista = useALaVista(heroRef);

  // En celular las pestañas se deslizan de lado: la activa se centra sola.
  const pestanasRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const caja = pestanasRef.current;
    const a = caja?.querySelector<HTMLElement>(`[data-s="${activa}"]`);
    if (caja && a && caja.scrollWidth > caja.clientWidth) {
      const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      caja.scrollTo({ left: a.offsetLeft - caja.clientWidth / 2 + a.clientWidth / 2, behavior: suave ? 'smooth' : 'auto' });
    }
  }, [activa]);

  // "Guardar" vive en el hero y, al bajar, en la barra de pestañas pegada: así siempre se ve
  // si la universidad está en Mi lista. "Comparar Mi lista" ya no va aquí ni flotando: es el botón
  // de la barra de arriba, que en la ficha dice "Comparar Mi lista". Al guardar, ese botón
  // aparecía junto a la estrella y la corría de lugar.
  const guardar = <BotonGuardar guardada={guardada} nombre={uni.INSTNM} onAlternar={() => onAlternarGuardada(uni)} conTexto />;

  return (
    <main className="ficha">
      {/* Migas de pan: "← Resultados" vuelve a la lista con los filtros y la posición de antes
          (onVolver usa el historial, igual que el "atrás" del navegador). El href es la página
          principal, por si se abre en otra pestaña. */}
      <div className="migas">
        <div className="in">
          <nav className="migas-ruta" aria-label="Ruta">
            <a href={import.meta.env.BASE_URL} onClick={e => { e.preventDefault(); onVolver(); }}>
              <span aria-hidden="true">←</span> Resultados
            </a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{uni.INSTNM}</span>
          </nav>
          {/* Para saltar a otra universidad sin volver a la lista. Se dibuja en la barra de
              arriba (ver BuscadorFicha); la key lo limpia al cambiar de ficha. */}
          <BuscadorFicha key={uni._id} indice={indiceBusqueda} onSeleccionar={onSeleccionar} />
        </div>
      </div>

      {/* HERO: la foto a todo el ancho es la protagonista. Solo la franja de abajo, donde va el
          texto, se oscurece con un degradado neutro que no tiñe la foto. */}
      <header className="hero" ref={heroRef}>
        <FotoUniversidad uni={uni} />
        <div className="in hero-contenido">
          <div className="marcas">
            {uni.CONTROL && <span className={claseControl(uni.CONTROL)}>{etiquetaControl(uni.CONTROL)}</span>}
            {uni.ADMCON7 === 'Requerido' && <span className="marca marca-sat-requerido">SAT obligatorio</span>}
            {soloCiudadanos(uni) && <MarcaSoloCiudadanos />}
          </div>
          {ranking && (
            // Chip con trofeo, del color de su nivel (escala de azules: 1–10, 11–25, 26–50). El número siempre está:
            // el color nunca es la única señal.
            <p className={`chip-ranking chip-ranking-${nivelRanking(ranking.puesto)}`} title={`Fuente: ${FUENTE_USNEWS}`}>
              <span className="chip-ranking-icono" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" />
                  <path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
                </svg>
              </span>
              <span><b>#{ranking.puesto}</b> en {NOMBRE_LISTA[ranking.lista]}</span>
              <small>U.S. News {EDICION_USNEWS}</small>
            </p>
          )}
          <h1 className="hero-nombre">{uni.INSTNM}</h1>
          <p className="hero-lugar">
            {[`${uni.CITY}, ${uni.STABBR}`, uni.LOCALE, uni.UGDS ? `${uni.UGDS.toLocaleString('en-US')} alumnos de pregrado` : null]
              .filter(Boolean).join(' · ')}
          </p>
          <div className="hero-acciones">
            {/* Baja a la banda y deja el tour sonando: un clic y ya se está viendo. */}
            {videos?.tour && <a className="boton-sol" href="#experiencia" onClick={e => {
              irASeccion(e, 'experiencia');
              window.dispatchEvent(new Event(EVENTO_VER_TOUR));
            }}>▶ Ver campus tour</a>}
            {guardar}
          </div>
        </div>
        <CreditoFoto uni={uni} />
      </header>

      {/* BARRA DE PESTAÑAS: pegada debajo de la barra de Educa al bajar. */}
      <nav className={`pestanas-ficha${heroALaVista ? '' : ' pegada'}`} aria-label="Secciones de la ficha">
        <div className="in">
          {/* El nombre, que aparece al bajar, lleva de vuelta al inicio de la ficha. Mientras se ve
              el hero no hace falta: el CSS lo oculta (y así tampoco recibe el foco). */}
          <button type="button" className="pestanas-nombre" title="Volver arriba"
            onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>
            {nombreCorto}<span className="visualmente-oculto">: volver arriba</span>
          </button>
          <div className="pestanas-lista" ref={pestanasRef}>
            {secciones.map(s => (
              <a key={s.id} href={`#${s.id}`} data-s={s.id} className={s.id === activa ? 'activa' : undefined}
                onClick={e => irASeccion(e, s.id)}
                aria-current={s.id === activa ? 'location' : undefined}>
                {s.texto}
              </a>
            ))}
          </div>
          {/* Aparece con la barra pegada (el CSS lo oculta mientras se ve el hero, y así
              tampoco recibe el foco). En celular, solo la estrella. */}
          <div className="pestanas-guardar">{guardar}</div>
        </div>
      </nav>

      {/* RESUMEN: lo esencial en cinco casillas y "Sobre la universidad". */}
      <Banda id="resumen" fondo="gris">
        <dl className="esenciales" aria-label="Lo esencial">
          <Esencial etiqueta="Tasa de admisión" valor={formatPorcentaje(uni.ADM_RATE)}
            nivel={etiquetaSelectividad(uni.ADM_RATE)} />
          <Esencial etiqueta="Puntaje SAT promedio" corta="SAT promedio" valor={uni.SAT_AVG != null ? String(uni.SAT_AVG) : null}
            nivel={etiquetaSAT(uni.SAT_AVG, uni.ADMCON7)} />
          <Esencial etiqueta="Matrícula anual" valor={formatDinero(matricula)} ayuda={ayudaMatricula} />
          <Esencial etiqueta="Costo de vida al año" valor={costoVida?.valor ? `${aprox}${formatDinero(costoVida.valor)}` : null}
            ayuda={costoVida?.estimado ? glosarioCampos.COSTO_VIDA_ESTIMADO : glosarioCampos.COSTO_VIDA} />
          <Esencial etiqueta="Costo anual total" valor={costoTotal ? `${aprox}${formatDinero(costoTotal)}` : null}
            ayuda={ayudaTotal} />
        </dl>
        <SobreUniversidad uni={uni} />
      </Banda>

      {/* EXPERIENCIA EDUCA: campus tour y testimonios. Sin videos, no hay banda ni pestaña. */}
      {conVideos && (
        <Banda id="experiencia" fondo="marca" titulo={`La experiencia Educa en ${uni.INSTNM}`}
          subtitulo="Recorre el campus y escucha a estudiantes que llegaron con Educa College Prep.">
          <VideosEduca key={uni.UNITID} videos={videos} />
        </Banda>
      )}

      {/* ADMISIÓN: rango SAT y política, fechas de postulación (si se cargaron) y postulantes. */}
      <Banda id="admision" fondo="blanco" titulo="Datos de admisión" subtitulo="Cuántos postulan, qué porcentaje logra ingresar y qué puntajes SAT suelen tener los admitidos.">
        {/* En escritorio, dos columnas: a la izquierda tu probabilidad y, debajo, postulantes y
            fechas; a la derecha, a todo el alto, los puntajes SAT (la prueba de tu probabilidad,
            a la misma altura). En el código el orden es probabilidad → puntajes → el resto: así
            se apila en celular y así lo recorren el teclado y el lector de pantalla. Si falta la
            columna izquierda, los puntajes van solos a todo el ancho. */}
        <div className={`admision admision-sin-prob${hayIzquierda ? '' : ' admision-una-columna'}`}>
          <div className="admision-sat">
            <Panel titulo="Puntajes y política SAT">
              {(uni.SAT_AVG || uni.SATVR25 || uni.SATMT25)
                ? <RangosSAT uni={uni} />
                : <p className="ayuda">
                    {/* Si no usa el SAT, se dice también: explica por qué no hay barras. */}
                    {uni.ADMCON7 === 'Ni requerido ni recomendado'
                      ? 'Esta universidad no toma en cuenta el SAT para admitir y no publica puntajes de sus admitidos.'
                      : 'Esta universidad no publica puntajes SAT de sus admitidos.'}
                  </p>}
              {formatPoliticaSAT(uni.ADMCON7) && (
                <dl className="datos ficha-bloque">
                  {formatPoliticaSAT(uni.ADMCON7) && (
                    <div className="dato-fila">
                      <dt>Política SAT<InfoTooltip sobre="Política SAT" texto={glosarioCampos.ADMCON7} /></dt>
                      <dd>{formatPoliticaSAT(uni.ADMCON7)}</dd>
                    </div>
                  )}
                </dl>
              )}
            </Panel>
          </div>
          {hayIzquierda && (
            <div className="admision-resto">
              {uni.APPLCN != null && (
                <Panel titulo="Postulantes, admitidos y matriculados">
                  <DemografiaAdmision uni={uni} soloAdmision />
                </Panel>
              )}
              {conFechas && (
                <Panel titulo="Fechas de postulación">
                  <FechasPostulacion unitid={uni.UNITID!} />
                </Panel>
              )}
            </div>
          )}
        </div>
        {/* Al final de Admisión, el siguiente paso con Educa: es donde el estudiante ve qué piden
            para entrar. Mismo bloque que "Calcula cuánto te costaría" en Costos y la misma página
            de contacto que el cierre de la ficha. */}
        <div className="bloque-sol">
          <p>¿Quisieras tener más oportunidades de ingresar? <strong>Contáctanos.</strong></p>
          <a className="boton-marino" href={CONTACTO} target="_blank" rel="noopener noreferrer">
            Contacta a Educa College Prep
            <span className="visualmente-oculto"> (se abre en otra pestaña)</span>
          </a>
        </div>
      </Banda>

      {/* COSTOS Y RETORNO: costos por perfil, salarios de egresados y la calculadora. */}
      <Banda id="costos" fondo="gris" titulo="Costos y retorno" subtitulo="Cuánto cuesta un año, cuánto pagarías y cuánto ganan sus egresados.">
        <div className="panel ficha-seccion">
          <CostosFinanciamiento uni={uni} />
        </div>
        {/* La calculadora de precio neto es de la universidad (otra web): va justo debajo de los
            costos, que es de lo que habla, en un panel blanco con botón secundario y la flecha de
            "sale de la web". El amarillo queda para lo que lleva a Educa (como el bloque de
            Admisión), para no confundir a dónde lleva cada botón. */}
        {calculadora && (
          <div className="bloque-externo">
            <div className="bloque-externo-texto">
              {/* Ícono de calculadora (trazos de Lucide, licencia ISC): el color del bloque está
                  aquí y en el botón, no en el fondo, que es blanco como los paneles de al lado. */}
              <span className="bloque-externo-icono" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="2" width="16" height="20" rx="2" />
                  <path d="M8 6h8M16 14v4M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01" />
                </svg>
              </span>
              <p>El precio de lista no es lo que pagas. <strong>Calcula tu costo real con ayuda financiera.</strong></p>
            </div>
            <a className="boton-enlace boton-externo" href={calculadora} target="_blank" rel="noopener noreferrer">
              Calcula cuánto te costaría
              {/* Flecha "sale de la web" (Lucide arrow-up-right). */}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 7h10v10M7 17 17 7" />
              </svg>
              <span className="visualmente-oculto"> (web de la universidad, se abre en otra pestaña)</span>
            </a>
            <p className="bloque-externo-nota">{NOTA_CALCULADORA}</p>
          </div>
        )}
        {/* El de toda la universidad y, si College Scorecard lo publica (~1,800), el de cada
            carrera. Espera a que cargue el archivo por carrera para no saltar de forma. La key
            reinicia la búsqueda al pasar a otra universidad. */}
        {conSalarios && (
          <div className="panel ficha-seccion">
            <h3 className="ficha-panel-titulo">Salarios de egresados</h3>
            <SalarioPorCarrera key={uni.UNITID} uni={uni} carreras={salariosCarreras} />
          </div>
        )}
      </Banda>

      {/* CONTACTO */}
      <Banda id="contacto" fondo="blanco" titulo="Contacto" subtitulo="Dónde está y cómo comunicarte con la universidad.">
        <ContactoUniversidad uni={uni} />
      </Banda>

      {/* EL SIGUIENTE PASO con Educa, según tu probabilidad: lo último que se lee con atención. */}
      <CierreEduca uni={uni} puntaje={0} nombre={nombreCorto} />

      {/* Al final, sin pestaña: para seguir explorando. */}
      {similares.length > 0 && (
        <Banda fondo="gris" titulo="Universidades similares">
          <UniversidadesSimilares uni={uni} similares={similares} onSeleccionar={onSeleccionar} />
        </Banda>
      )}
    </main>
  );
}
