import { memo, useEffect, useMemo, useState } from 'react';
import type { Universidad } from '../types';
import { formatDinero, formatPorcentaje, chipPoliticaSAT, claseChipPoliticaSAT } from '../utils/formatters';
import { soloCiudadanos } from '../data/soloCiudadanos';
import { MarcaSoloCiudadanos } from './MarcaSoloCiudadanos';
import { BotonGuardar } from './BotonGuardar';
import { claveUniversidad } from '../utils/useMiLista';
import { posicionUSNews, textoPuesto, ayudaPuesto, nivelRanking, EDICION_USNEWS } from '../data/rankingUSNews';
import { alcanzable, clasificar, rangoSAT } from '../utils/nivelSAT';
import type { Nivel } from '../utils/nivelSAT';
import { EtiquetaNivel } from './EtiquetaNivel';
import { precargarFoto } from '../utils/fotos';
import { ORDEN_SALARIO_CARRERA } from '../utils/filtrosURL';
import { etiquetaControl } from '../utils/tipoControl';

interface Props {
  universidadesFiltradas: Universidad[];
  universidadesOrdenadas: Universidad[];
  /** id -> motivos por los que no se pudo evaluar con los filtros activos */
  faltantesPorId: Map<number, string[]>;
  /** Las que piden bastante más que el puntaje y por eso no están en los resultados. */
  muyPorEncima: Universidad[];
  onVerMuyPorEncima: () => void;
  ordenarPor: string;
  setOrdenarPor: (v: string) => void;
  ordenDireccion: 'asc' | 'desc';
  setOrdenDireccion: (v: 'asc' | 'desc') => void;
  onSeleccionar: (uni: Universidad) => void;
  /** Claves (claveUniversidad) de las universidades en "Mi lista". */
  guardadas: Set<string>;
  onAlternarGuardada: (uni: Universidad) => void;
  /** Tu puntaje SAT total (0 = sin puntaje): para la etiqueta Probabilidad alta / media / baja. */
  puntajeSAT: number;
  /** Texto del buscador: si no hay resultados por él, el vacío lo dice y ofrece borrarlo. */
  busqueda: string;
  onBorrarBusqueda: () => void;
  /**
   * La carrera elegida en los pasos: cada fila muestra lo que ganan sus egresados ahí, y la lista va
   * primero con las que lo publican. Las que no la ofrecen ya se descartaron en App. null = sin carrera.
   */
  carrera?: { etiqueta: string; nombreCompleto: string; salario: (uni: Universidad) => number | null } | null;
  /** Academias militares ocultas por no tener ciudadanía: se avisa, con un botón para cambiar la respuesta. */
  ocultasPorCiudadania?: number;
  onCambiarPerfil?: () => void;
}

const OPCIONES_POR_PAGINA = [25, 50, 100, 200];

/** Color de la etiqueta según el tipo de institución (mismo código en toda la web). */
function claseControl(control: string | null): string {
  return control === 'Pública' ? 'marca marca-publica' : 'marca marca-privada';
}

/** Datos que la fila no muestra pero por los que se puede ordenar: se agregan como cuarta columna. */
const DATO_ORDEN: Record<string, { etiqueta: string; valor: (u: Universidad) => string | null }> = {
  SAT_AVG: { etiqueta: 'SAT promedio', valor: u => (u.SAT_AVG != null ? String(u.SAT_AVG) : null) },
  MD_EARN_WNE_4YR: { etiqueta: 'salario a 4 años', valor: u => formatDinero(u.MD_EARN_WNE_4YR) },
};

/**
 * Cada tarjeta va memoizada: al cambiar de página o de orden, React solo
 * re-renderiza las filas cuyos datos cambiaron, no las 4300.
 */
const FilaUniversidad = memo(function FilaUniversidad({
  uni,
  faltantes,
  onSeleccionar,
  guardada,
  onAlternarGuardada,
  nivel,
  pideMasQue,
  ordenarPor,
  guardarConTexto,
  carrera,
}: {
  uni: Universidad;
  faltantes?: string[];
  onSeleccionar: (uni: Universidad) => void;
  guardada: boolean;
  onAlternarGuardada: (uni: Universidad) => void;
  nivel: Nivel | null;
  /** Con "Verlas": el puntaje que queda bastante por debajo de esta universidad, en vez de un nivel. */
  pideMasQue: number | null;
  /** El criterio de "Ordenar por": su dato se resalta (o se agrega) para que se vea por qué va aquí. */
  ordenarPor: string;
  /** "Guardar" con texto mientras Mi lista está vacía: así se entiende qué hace la estrella. */
  guardarConTexto: boolean;
  /** Salario de la carrera elegida en esta universidad (null = no lo publica); undefined = sin carrera. */
  carrera?: { etiqueta: string; nombreCompleto: string; salario: number | null };
}) {
  const incompleta = !!faltantes?.length;
  const ranking = posicionUSNews(uni);
  const rango = rangoSAT(uni);
  return (
    <li className={`fila${incompleta ? ' fila-incompleta' : ''}`}>
      <button
        type="button"
        className="fila-boton"
        onClick={() => onSeleccionar(uni)}
        // La foto de la ficha empieza a bajar al tocar (o al pasar el mouse), antes del clic.
        onPointerDown={() => precargarFoto(uni)}
        onPointerEnter={e => { if (e.pointerType === 'mouse') precargarFoto(uni); }}
        title={incompleta ? `No se pudo evaluar con los filtros activos: ${faltantes!.join(', ')}` : undefined}
      >
        <span className="fila-identidad">
          <span className="fila-nombre">{uni.INSTNM}</span>
          <span className="fila-lugar">{uni.CITY}, {uni.STABBR}</span>
          <span className="marcas">
            {nivel && <EtiquetaNivel nivel={nivel} />}
            {pideMasQue != null && <span className="marca">Pide bastante más que {pideMasQue}</span>}
            {ranking && (
              <span className={`marca marca-ranking marca-ranking-${nivelRanking(ranking.puesto)} marca-con-ayuda`} data-ayuda={ayudaPuesto(ranking)}>
                {textoPuesto(ranking)}
                <span className="visualmente-oculto"> ({ayudaPuesto(ranking)})</span>
              </span>
            )}
            {uni.CONTROL && <span className={claseControl(uni.CONTROL)}>{etiquetaControl(uni.CONTROL)}</span>}
            {soloCiudadanos(uni) && <MarcaSoloCiudadanos />}
            {chipPoliticaSAT(uni.ADMCON7) && (
              <span className={`marca ${claseChipPoliticaSAT(uni.ADMCON7)}`}>{chipPoliticaSAT(uni.ADMCON7)}</span>
            )}
          </span>
        </span>

        {/* Tres datos para comparar de un vistazo, siempre en la misma columna. */}
        <span className="fila-datos">
          <span className={`dato${ordenarPor === 'ADM_RATE' ? ' dato-orden' : ''}`}>
            <span className="dato-valor numero">{formatPorcentaje(uni.ADM_RATE) ?? '—'}</span>
            <span className="dato-etiqueta">admisión</span>
          </span>
          {/* El rango (percentiles 25 y 75) y no el promedio: es con lo que se decide
              si es de probabilidad alta, intermedia o baja, así la etiqueta y el número cuadran. */}
          <span className="dato" title="El 50% de los admitidos sacó un puntaje dentro de este rango">
            <span className="dato-valor numero">{rango ? `${rango[0]}–${rango[1]}` : '—'}</span>
            <span className="dato-etiqueta">rango SAT</span>
          </span>
          {/* Costo real al año (matrícula + vida), como el "Costo anual total" de la ficha.
              "~" = el costo de vida es estimado. */}
          <span className={`dato${ordenarPor === 'COSTO_ANUAL' ? ' dato-orden' : ''}`}
            title="Matrícula (out-of-state) más vivienda, comida y libros, antes de becas">
            <span className="dato-valor numero">
              {uni.COSTO_ANUAL != null ? `${uni.COSTO_ANUAL_ESTIMADO ? '~' : ''}${formatDinero(uni.COSTO_ANUAL)}` : '—'}
            </span>
            <span className="dato-etiqueta">costo al año</span>
          </span>
          {/* Con una carrera elegida, lo que ganan sus egresados aquí (resaltado si se ordena por eso). */}
          {carrera && carrera.salario != null && (
            <span className={`dato${ordenarPor === ORDEN_SALARIO_CARRERA ? ' dato-orden' : ''}`} title={`Salario mediano a los 4 años de graduarse (College Scorecard). Carreras: ${carrera.nombreCompleto}`}>
              <span className="dato-valor numero">{formatDinero(carrera.salario)}</span>
              <span className="dato-etiqueta">{carrera.etiqueta}</span>
            </span>
          )}
          {/* Ordenando por un dato que la fila no muestra, se agrega: así se ve por qué va aquí. */}
          {DATO_ORDEN[ordenarPor] && (
            <span className="dato dato-orden">
              <span className="dato-valor numero">{DATO_ORDEN[ordenarPor].valor(uni) ?? '—'}</span>
              <span className="dato-etiqueta">{DATO_ORDEN[ordenarPor].etiqueta}</span>
            </span>
          )}
        </span>

        {/* Datos faltantes para los filtros que el usuario activó */}
        {incompleta && (
          <span className="fila-faltantes">
            {faltantes!.map(motivo => (
              <span key={motivo} className="marca marca-aviso">{motivo}</span>
            ))}
          </span>
        )}
      </button>
      <BotonGuardar guardada={guardada} nombre={uni.INSTNM} onAlternar={() => onAlternarGuardada(uni)} etiqueta={guardarConTexto} />
    </li>
  );
});

/**
 * Criterios de "Ordenar por". Pocos y en palabras del estudiante: lo que de verdad compara al
 * elegir universidad. Cada uno trae su dirección natural (la que se aplica al elegirlo).
 */
const ORDENES: { valor: string; texto: string; direccion?: 'asc' | 'desc' }[] = [
  // El orden por defecto es el ranking (ver App): sin "Recomendado", que prometía un consejo de Educa.
  { valor: 'ninguno', texto: `Ranking U.S. News ${EDICION_USNEWS}` },
  { valor: 'ADM_RATE', texto: 'Tasa de admisión', direccion: 'desc' },
  { valor: 'SAT_AVG', texto: 'SAT promedio', direccion: 'desc' },
  { valor: 'COSTO_ANUAL', texto: 'Costo al año', direccion: 'asc' },
  { valor: 'MD_EARN_WNE_4YR', texto: 'Salario de egresados', direccion: 'desc' },
  { valor: 'INSTNM', texto: 'Nombre', direccion: 'asc' },
];

/** Qué dice el botón de dirección según el criterio: "Mayor primero", "A → Z", "#1 primero". */
function textoDireccion(orden: { valor: string }, direccion: 'asc' | 'desc'): string {
  if (orden.valor === 'INSTNM') return direccion === 'asc' ? 'A → Z' : 'Z → A';
  if (orden.valor === 'USNEWS_ORDEN') return direccion === 'asc' ? '#1 primero' : '#1 al final';
  return direccion === 'asc' ? 'Menor primero' : 'Mayor primero';
}

export function ListaUniversidades({
  universidadesFiltradas,
  universidadesOrdenadas,
  faltantesPorId,
  muyPorEncima,
  onVerMuyPorEncima,
  ordenarPor,
  setOrdenarPor,
  ordenDireccion,
  setOrdenDireccion,
  onSeleccionar,
  guardadas,
  onAlternarGuardada,
  puntajeSAT,
  busqueda,
  onBorrarBusqueda,
  carrera = null,
  ocultasPorCiudadania = 0,
  onCambiarPerfil,
}: Props) {
  const [porPagina, setPorPagina] = useState<number>(50);
  const [pagina, setPagina] = useState<number>(1);
  // Con carreras elegidas se puede ordenar por lo que ganan sus egresados en cada universidad.
  // Es una opción que el estudiante elige, nunca el orden por defecto (no es el criterio de Educa).
  const ordenes = carrera
    ? [...ORDENES.slice(0, -1), { valor: ORDEN_SALARIO_CARRERA, texto: 'Salario de tu carrera', direccion: 'desc' as const }, ...ORDENES.slice(-1)]
    : ORDENES;
  const ordenActual = ordenes.find(o => o.valor === ordenarPor);

  const totalPaginas = Math.max(1, Math.ceil(universidadesOrdenadas.length / porPagina));

  // Al cambiar filtros u orden se vuelve al inicio del listado.
  useEffect(() => {
    setPagina(1);
  }, [universidadesOrdenadas, porPagina]);

  const paginaSegura = Math.min(pagina, totalPaginas);

  // Solo se pintan los resultados de la página actual, no los 3500 de golpe.
  const universidadesVisibles = useMemo(() => {
    const inicio = (paginaSegura - 1) * porPagina;
    return universidadesOrdenadas.slice(inicio, inicio + porPagina);
  }, [universidadesOrdenadas, paginaSegura, porPagina]);

  const primerResultado = universidadesOrdenadas.length === 0 ? 0 : (paginaSegura - 1) * porPagina + 1;
  const ultimoResultado = Math.min(paginaSegura * porPagina, universidadesOrdenadas.length);

  return (
    <section className="panel" aria-labelledby="titulo-resultados">
      <div className="panel-cabecera lista-cabecera">
        <div>
          <h2 id="titulo-resultados" className="titulo-seccion">Resultados</h2>
          <p className="ayuda">
            {universidadesOrdenadas.length > 0
              ? <>
                  Mostrando {primerResultado}–{ultimoResultado} de {universidadesOrdenadas.length.toLocaleString()}.
                  {/* En celular sobra: tocar una fila es lo natural, y cada línea arriba empuja la lista. */}
                  <span className="lista-toca"> Toca una universidad para ver su ficha.</span>
                </>
              : 'Sin resultados con estos filtros.'}
          </p>
        </div>

        <div className="orden">
          <label className="campo-etiqueta" htmlFor="ordenar-por">Ordenar por</label>
          <div className="orden-controles">
            <select id="ordenar-por" value={ordenarPor} onChange={(e) => {
              // Al elegir un criterio, la dirección natural: la matrícula más barata primero, el
              // salario más alto primero… Después se puede invertir con el botón.
              const criterio = ordenes.find(o => o.valor === e.target.value);
              setOrdenarPor(e.target.value);
              if (criterio?.direccion) setOrdenDireccion(criterio.direccion);
            }}>
              {ordenes.map(o => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
            </select>
            {ordenActual?.direccion && (
              <button
                type="button"
                className="boton"
                onClick={() => setOrdenDireccion(ordenDireccion === 'asc' ? 'desc' : 'asc')}
                aria-label={`${textoDireccion(ordenActual, ordenDireccion)}. Cambiar a ${textoDireccion(ordenActual, ordenDireccion === 'asc' ? 'desc' : 'asc').toLowerCase()}`}
              >
                {textoDireccion(ordenActual, ordenDireccion)}
              </button>
            )}
          </div>
          {ordenarPor === 'ninguno' && (
            <p className="ayuda orden-explicacion">
              Primero las del ranking, de la #1 hacia abajo; después, las que no están en él, por SAT promedio.
            </p>
          )}
        </div>
      </div>

      {/* Informativo, no alerta: que una universidad no publique SAT no es un error (muchas no
          lo piden y deciden por el resto del perfil). */}
      {faltantesPorId.size > 0 && (
        <p className="nota-info lista-aviso">
          {[...faltantesPorId.values()].every(f => f.length === 1 && f[0] === 'Sin datos SAT')
            ? `${faltantesPorId.size.toLocaleString('en-US')} no publican puntajes SAT: muchas no lo piden y deciden por tus notas, ensayos y actividades. Están al final de los resultados, marcadas.`
            : [...faltantesPorId.values()].every(f => f.length === 1 && f[0] === 'No pide el SAT')
            ? `${faltantesPorId.size.toLocaleString('en-US')} no piden el SAT y por eso no publican puntajes: deciden por tus notas, ensayos y actividades. Están al final de los resultados, marcadas.`
            : [...faltantesPorId.values()].every(f => f.length === 1 && f[0] === 'Sin datos de carreras')
            ? `${faltantesPorId.size.toLocaleString('en-US')} no reportan sus carreras a College Scorecard: puede que ofrezcan la que buscas. Están al final de los resultados, marcadas.`
            : `${faltantesPorId.size.toLocaleString('en-US')} no tienen alguno de los datos que piden tus filtros. Están al final de los resultados, marcadas.`}
        </p>
      )}

      {/* No se esconden en silencio: si no, parece que faltan (quien busca "West Point" no la encontraba). */}
      {ocultasPorCiudadania > 0 && (
        <p className="nota-info lista-aviso">
          {ocultasPorCiudadania === 1 ? 'Ocultamos 1 academia militar' : `Ocultamos ${ocultasPorCiudadania} academias militares`}: solo admiten ciudadanos de EE. UU.
          {onCambiarPerfil && <>{' '}<button type="button" className="boton-enlace" onClick={onCambiarPerfil}>Tengo ciudadanía o green card</button></>}
        </p>
      )}

      {universidadesFiltradas.length > 0 ? (
        <>
          <ul className="filas">
            {universidadesVisibles.map((uni, index) => (
              <FilaUniversidad
                key={uni._id ?? `${uni.INSTNM}-${uni.CITY}-${index}`}
                uni={uni}
                faltantes={uni._id != null ? faltantesPorId.get(uni._id) : undefined}
                onSeleccionar={onSeleccionar}
                guardada={guardadas.has(claveUniversidad(uni))}
                onAlternarGuardada={onAlternarGuardada}
                nivel={puntajeSAT > 0 && alcanzable(uni, puntajeSAT) !== false ? clasificar(uni, puntajeSAT) : null}
                pideMasQue={puntajeSAT > 0 && alcanzable(uni, puntajeSAT) === false ? puntajeSAT : null}
                ordenarPor={ordenarPor}
                guardarConTexto={guardadas.size === 0}
                carrera={carrera ? { etiqueta: carrera.etiqueta, nombreCompleto: carrera.nombreCompleto, salario: carrera.salario(uni) } : undefined}
              />
            ))}
          </ul>

          <nav className="paginacion" aria-label="Páginas de resultados">
            <button type="button" className="boton" onClick={() => setPagina(1)} disabled={paginaSegura === 1}>
              « Primera
            </button>
            <button type="button" className="boton" onClick={() => setPagina(p => Math.max(1, p - 1))} disabled={paginaSegura === 1}>
              ‹ Anterior
            </button>
            <span className="paginacion-estado numero">
              Página <strong>{paginaSegura}</strong> de {totalPaginas}
            </span>
            <button type="button" className="boton" onClick={() => setPagina(p => Math.min(totalPaginas, p + 1))} disabled={paginaSegura >= totalPaginas}>
              Siguiente ›
            </button>
            <button type="button" className="boton" onClick={() => setPagina(totalPaginas)} disabled={paginaSegura >= totalPaginas}>
              Última »
            </button>

            <label className="por-pagina">
              Por página
              <select value={porPagina} onChange={(e) => setPorPagina(Number(e.target.value))}>
                {OPCIONES_POR_PAGINA.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </nav>
        </>
      ) : (
        <div className="panel-cuerpo">
          {/* El vacío nombra la causa: primero si lo que se busca existe y pide mucho más; si no,
              si hay búsqueda, casi siempre es ella. */}
          {muyPorEncima.length > 0 ? (
            <p className="vacio">
              {muyPorEncima.length === 1
                ? `${muyPorEncima[0].INSTNM} pide bastante más que ${puntajeSAT}.`
                : `Las ${muyPorEncima.length.toLocaleString()} piden bastante más que ${puntajeSAT}.`}{' '}
              {muyPorEncima.length === 1
                ? <button type="button" className="boton" onClick={() => onSeleccionar(muyPorEncima[0])}>Ver su ficha</button>
                : <button type="button" className="boton" onClick={onVerMuyPorEncima}>Verlas</button>}
            </p>
          ) : busqueda.trim() ? (
            <p className="vacio">
              Ninguna universidad coincide con “{busqueda.trim()}” y tus filtros.{' '}
              <button type="button" className="boton" onClick={onBorrarBusqueda}>Borrar la búsqueda</button>
            </p>
          ) : (
            <p className="vacio">
              Ninguna universidad encaja con todos tus filtros. Prueba subir el costo máximo,
              quitar el estado o cambiar la política SAT.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
