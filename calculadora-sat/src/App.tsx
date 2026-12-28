import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useDeferredValue, useRef } from 'react';
import type { Universidad } from './types';
import { NOMBRES_ESTADOS, OTRAS_ISLAS, CODIGO_ISLAS, enLugares } from './utils/estados';
import { usePerfil, esInternacional, cobraSegunEstado, pagaComoDelEstado, costosSegunPerfil } from './utils/perfil';
import { soloCiudadanos } from './data/soloCiudadanos';
import { crearIndiceBusqueda, buscarUniversidades } from './utils/busqueda';

import { Buscador } from './components/Buscador';
import { PortadaInicio } from './components/PortadaInicio';
import { Filtros } from './components/Filtros';
import { tipoControl } from './utils/tipoControl';
import { calcularCostoVida } from './utils/costos';
import { slugsUniversidades } from './utils/slug';
import { leerFiltrosDeURL, escribirFiltrosEnURL, PRECIO_MAXIMO_SLIDER, ORDEN_SALARIO_CARRERA, POLITICAS_SAT, politicaFiltra } from './utils/filtrosURL';
import type { FiltrosURL, PoliticaSAT } from './utils/filtrosURL';
import { posicionUSNews } from './data/rankingUSNews';
import { useMiLista, claveUniversidad, publicarCantidadMiLista } from './utils/useMiLista';
import type { TipoControl } from './utils/tipoControl';
import { ListaUniversidades } from './components/ListaUniversidades';
import { PasoEnBurbuja } from './components/FlujoPasos';
import { precargarListaFotos } from './utils/fotos';
import { CARRERAS_COMUNES, TITULOS_PASOS } from './data/pasos';
import { useArchivoCarreras, nombreCarrera } from './utils/salariosCarreras';
import { DetalleUniversidad } from './components/DetalleUniversidad';
import { ComparadorUniversidades } from './components/ComparadorUniversidades';
import type { AvisoLista } from './components/ComparadorUniversidades';
import { alcanzable, clasificar, noPideSAT, satPromedio, textoRangoSAT } from './utils/nivelSAT';
import type { Nivel } from './utils/nivelSAT';
import { AvisoFuentes } from './components/AvisoFuentes';
import { usePresencia } from './utils/usePresencia';
import { EVENTO_INICIO, EVENTO_MI_LISTA, EVENTO_VISTA, ID_BUSCADOR_BARRA } from './components/BarraEduca';
import { createPortal } from 'react-dom';
import { PRESUPUESTOS } from './data/pasos';

/** Opción del filtro "Política del SAT" → valor de ADMCON7 (política de puntajes de IPEDS). */
const POLITICA_SAT: Record<PoliticaSAT, string> = {
  requerido: 'Requerido',
  opcional: 'Considerado pero no requerido',
  'no-considera': 'Ni requerido ni recomendado',
};


/** Convierte "123" → 123; "PS" (Privacy Suppressed), vacío o texto raro → null. */
function aNumero(valor: unknown): number | null {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  if (typeof valor !== 'string' || valor.trim() === '') return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}


/**
 * Montos de costo que pueden venir en $0 en Scorecard (academias militares, Curtis, algunas
 * universidades en "Libros y materiales"). Decisión de Educa: no mostrar "$0" sino "Sin dato",
 * así que al cargar se pasan a null y toda la web (ficha, lista, Mi lista, filtros) los trata
 * igual que un dato faltante.
 */
const COSTOS_SIN_CERO = [
  'TUITIONFEE_IN', 'TUITIONFEE_OUT', 'ROOMBOARD_ON', 'OTHEREXPENSE_ON', 'BOOKSUPPLY',
  'COSTT4_A', 'NPT4_PUB', 'NPT4_PRIV',
  'NPT41_PUB', 'NPT42_PUB', 'NPT43_PUB', 'NPT44_PUB', 'NPT45_PUB',
  'NPT41_PRIV', 'NPT42_PRIV', 'NPT43_PRIV', 'NPT44_PRIV', 'NPT45_PRIV',
] as const;

function sinCerosEnCostos(uni: Universidad): Universidad {
  const copia: Record<string, unknown> = { ...uni };
  for (const campo of COSTOS_SIN_CERO) if (copia[campo] === 0) copia[campo] = null;
  return copia as unknown as Universidad;
}


export default function App() {
  const [datosUniversidades, setUniversidades] = useState<Universidad[]>([]);
  // Quién es el estudiante (ciudadanía o green card, y dónde vive): lo pregunta el paso del
  // presupuesto y lo comparten la ficha y Mi lista.
  const [perfil] = usePerfil();
  /**
   * Los datos con el costo al año de este perfil. COSTO_ANUAL viene con la matrícula de fuera
   * del estado (la que paga un internacional); con ciudadanía o green card y viviendo en un
   * estado, sus públicas usan la del estado. Solo se copian esas: el resto queda igual (mismo
   * objeto), así nada más se entera del cambio.
   */
  const universidades = useMemo(() => {
    if (esInternacional(perfil) || !perfil.viveEnEEUU || !perfil.estado) return datosUniversidades;
    return datosUniversidades.map(u => {
      if (!cobraSegunEstado(u) || !pagaComoDelEstado(u, perfil)) return u;
      return { ...u, COSTO_ANUAL: costosSegunPerfil(u, perfil).total };
    });
  }, [datosUniversidades, perfil]);
  // Sin ciudadanía ni green card no pueden postular: se ocultan (con aviso). Con green card se ven,
  // con la marca "Solo admiten ciudadanos": la green card no alcanza y eso lo dice la marca.
  const ocultarSoloCiudadanos = esInternacional(perfil);
  const [universidadSeleccionada, setUniversidadSeleccionada] = useState<Universidad | null>(null);

  // Los filtros se leen de la URL una sola vez, al abrir: así se pueden compartir, guardar en
  // marcadores y sobreviven a una recarga. Lo que no venga en la URL queda por defecto.
  const [inicial] = useState(() => leerFiltrosDeURL(window.location.search));

  const [busquedaNombre, setBusquedaNombre] = useState<string>(inicial.busqueda);
  const [mostrarSugerencias, setMostrarSugerencias] = useState<boolean>(false);
  /** El buscador grande de la portada se ve en pantalla: mientras tanto la barra no muestra el suyo. */
  const [buscadorEnPortada, setBuscadorEnPortada] = useState(false);

  const [estadoSeleccionado, setEstadoSeleccionado] = useState<string>(inicial.estado);
  /** Varios estados a la vez (desde los pasos o la burbuja del mapa). Con uno solo se usa estadoSeleccionado. */
  const [estadosVarios, setEstadosVarios] = useState<string[]>(inicial.estados);
  /** "Dónde no quiero estudiar": estados descartados; quedan todos los demás. */
  const [estadosExcluidos, setEstadosExcluidos] = useState<string[]>(inicial.excluidos);
  // En los resultados el panel de filtros empieza cerrado: los pasos ya preguntaron lo principal y,
  // abierto, en celular tapaba toda la lista. Se abre con "Más filtros".
  const [masFiltros, setMasFiltros] = useState(false);
  const [ciudadSeleccionada, setCiudadSeleccionada] = useState<string>(inicial.ciudad);
  /** Códigos CIP de las carreras que le interesan: quedan las que ofrecen alguna. */
  const [carreras, setCarreras] = useState<string[]>(inicial.carreras);
  /** "Aún no lo presento" en el paso del SAT: solo cambia cómo se resume, no filtra nada. */
  /** Rango de SAT promedio de las universidades (desde, hasta); null = cualquiera. Reemplaza al
   *  "¿Ya presentaste el SAT?" de la portada: ahora se filtra por el SAT de la universidad, no por
   *  el del estudiante (que solo queda en Mi lista). */
  const [satRango, setSatRango] = useState<[number, number] | null>(inicial.satRango);
  const [satSinRequisito, setSatSinRequisito] = useState(inicial.satSinRequisito);

  // La portada abre directo en los resultados, con la lista completa (como si se hubieran saltado
  // todos los pasos). Los pasos de "Cuéntanos de ti" quedan solo como la burbuja que se abre al
  // tocar una respuesta para cambiarla (PasoEnBurbuja); el recorrido de 4 pasos se quitó.

  const [puntajeMath, setPuntajeMath] = useState<number>(inicial.puntajeMath);
  const [puntajeLectura, setPuntajeLectura] = useState<number>(inicial.puntajeLectura);
  /** Total escrito directamente, para quien no recuerda sus dos secciones (0 = vacío). */
  const [puntajeSoloTotal, setPuntajeSoloTotal] = useState<number>(inicial.puntajeSoloTotal);

  /** "Política del SAT": políticas marcadas (las tres = todas). */
  const [politicasSAT, setPoliticasSAT] = useState<PoliticaSAT[]>(inicial.politicasSAT);
  /** "Tus posibilidades de entrar": niveles marcados (vacío = todos); solo con puntaje SAT. */
  const [nivelesSAT, setNivelesSAT] = useState<Nivel[]>(inicial.niveles);
  /** "Verlas": puntaje con el que se pidió ver las que piden bastante más (0 = no). Al cambiar el puntaje deja de valer solo. */
  const [verEncimaDe, setVerEncimaDe] = useState(0);
  const [tiposUniversidad, setTiposUniversidad] = useState<TipoControl[]>(inicial.tipos);
  const [precioMaximo, setPrecioMaximo] = useState<number>(inicial.precio);
  /** En el paso 3 eligió "Más de $80,000": sin tope (como "Aún no sé"), pero el chip lo dice. */
  const [masDeTope, setMasDeTope] = useState(false);
  /** El paso que se está cambiando en una burbuja encima de los resultados (null = ninguno). */
  const [pasoEnBurbuja, setPasoEnBurbuja] = useState<number | null>(null);
  /**
   * Al volver de una edición con "atrás", la entrada de los resultados tiene en la URL los filtros
   * de antes: se reescribe con los de ahora (cambiar este número vuelve a correr el efecto que la escribe).
   */
  const [reescribirURL, setReescribirURL] = useState(0);

  const miLista = useMiLista();
  const [viendoMiLista, setViendoMiLista] = useState(false);

  const [ordenarPor, setOrdenarPor] = useState<string>(inicial.ordenarPor);
  const [ordenDireccion, setOrdenDireccion] = useState<'asc' | 'desc'>(inicial.ordenDireccion);

  /** Vuelca unos filtros de la URL en los controles: se usa al volver con "atrás". */
  const aplicarFiltrosURL = useCallback((f: FiltrosURL) => {
    setBusquedaNombre(f.busqueda);
    setEstadoSeleccionado(f.estado);
    setEstadosVarios(f.estados);
    setEstadosExcluidos(f.excluidos);
    setCiudadSeleccionada(f.ciudad);
    setCarreras(f.carreras);
    setPuntajeMath(f.puntajeMath);
    setPuntajeLectura(f.puntajeLectura);
    setPuntajeSoloTotal(f.puntajeSoloTotal);
    setPoliticasSAT(f.politicasSAT);
    setSatRango(f.satRango);
    setSatSinRequisito(f.satSinRequisito);
    setNivelesSAT(f.niveles);
    setTiposUniversidad(f.tipos);
    setPrecioMaximo(f.precio);
    setOrdenarPor(f.ordenarPor);
    setOrdenDireccion(f.ordenDireccion);
  }, []);

  // La URL es el registro de los filtros: se reescribe al cambiar alguno, sin crear entradas
  // de historial. Con una pausa corta, para no escribir en cada tecla del buscador ni en cada
  // paso del deslizador de costo.
  useEffect(() => {
    const espera = setTimeout(() => escribirFiltrosEnURL({
      busqueda: busquedaNombre,
      estado: estadoSeleccionado,
      estados: estadosVarios,
      excluidos: estadosExcluidos,
      ciudad: ciudadSeleccionada,
      carreras,
      puntajeMath,
      puntajeLectura,
      puntajeSoloTotal,
      politicasSAT,
      satRango,
      satSinRequisito,
      niveles: nivelesSAT,
      tipos: tiposUniversidad,
      precio: precioMaximo,
      ordenarPor,
      ordenDireccion,
    }), 300);
    return () => clearTimeout(espera);
  }, [busquedaNombre, estadoSeleccionado, estadosVarios, estadosExcluidos, ciudadSeleccionada, carreras, puntajeMath, puntajeLectura,
      puntajeSoloTotal, politicasSAT, satRango, satSinRequisito, nivelesSAT, tiposUniversidad, precioMaximo, ordenarPor, ordenDireccion, reescribirURL]);

  // El texto que se usa para filtrar va "un paso atrás" del que se ve en el input.
  // Así el tecleo nunca se congela aunque el filtrado de 4300 registros tarde.
  const busquedaDiferida = useDeferredValue(busquedaNombre);

  // Búsqueda con alias ("MIT") y tolerancia a errores ("Hrvrd"). El índice se arma una sola vez.
  const indiceBusqueda = useMemo(() => crearIndiceBusqueda(universidades), [universidades]);
  const resultadoBusqueda = useMemo(
    () => buscarUniversidades(indiceBusqueda, busquedaDiferida),
    [indiceBusqueda, busquedaDiferida]
  );
  const sugerencias = useMemo(() => resultadoBusqueda?.ordenadas.slice(0, 8) ?? [], [resultadoBusqueda]);

  // Lo que se hace apenas llegan los datos: sumar las universidades de un enlace compartido
  // (se define más abajo, junto a Mi lista).
  const alCargarDatos = useRef<(cargadas: Universidad[]) => void>(() => {});

  useEffect(() => {
    // Un solo archivo con College Scorecard + IPEDS, unidos por UNITID. Lo genera
    // scripts/actualizar_datos.py (y cada semana el workflow actualizar-datos).
    fetch(`${import.meta.env.BASE_URL}universidades.json`)
      .then(r => r.json())
      .then((data: Universidad[]) => {
        // Se asigna un id estable una sola vez, al cargar.
        const cargadas: Universidad[] = data.map((original, indice) => {
          const uni = sinCerosEnCostos(original);
          const ranking = posicionUSNews(uni);
          // El mismo "Costo anual total" de la ficha: lo que de verdad paga una familia al año.
          const matricula = uni.TUITIONFEE_OUT ?? uni.TUITIONFEE_IN ?? null;
          const vida = calcularCostoVida(uni);
          return {
          ...uni,
          // Protección por si el colab vuelve a exportarlos como texto o con "PS" (dato suprimido).
          MD_EARN_WNE_4YR: aNumero(uni.MD_EARN_WNE_4YR),
          COUNT_WNE_4YR: aNumero(uni.COUNT_WNE_4YR),
          USNEWS_ORDEN: ranking ? ranking.puesto + (ranking.lista === 'liberal-arts' ? 1000 : 0) : null,
          COSTO_ANUAL: matricula != null && vida ? matricula + vida.valor : null,
          COSTO_ANUAL_ESTIMADO: vida?.estimado ?? false,
          _id: indice,
          };
        });
        setUniversidades(cargadas);
        // Un estado o una ciudad que vengan en la URL y no existan se limpian recién aquí: antes
        // de tener los datos no hay con qué comprobar.
        const estadoValido = inicial.estado === 'todos' || cargadas.some(u => u.STABBR === inicial.estado);
        const ciudadValida = estadoValido && (inicial.ciudad === 'todas' || cargadas.some(u =>
          u.CITY === inicial.ciudad && (inicial.estado === 'todos' || u.STABBR === inicial.estado)));
        if (!estadoValido) setEstadoSeleccionado('todos');
        if (!ciudadValida) setCiudadSeleccionada('todas');
        alCargarDatos.current(cargadas);
      })
      .catch(error => console.error("Error cargando la data:", error));
  }, [inicial]);

  // El archivo de carreras se baja recién al abrir los pasos o al elegir una carrera.
  // El archivo de carreras se pide al abrir el paso de la carrera (para buscarla) o si ya hay elegidas.
  const archivoCarreras = useArchivoCarreras(pasoEnBurbuja === 1 || carreras.length > 0);
  /**
   * UNITID → (CIP → salario: a 4 años si lo hay, si no a 1 año; null si no lo publica). Están
   * todas las carreras de bachiller que ofrece cada universidad, publiquen salario o no.
   */
  const carrerasPorUnitid = useMemo(() => {
    const mapa = new Map<number, Map<string, number | null>>();
    if (!archivoCarreras) return mapa;
    for (const [unitid, filas] of Object.entries(archivoCarreras.universidades)) {
      mapa.set(Number(unitid), new Map(filas.map(([cip, unAnio, cuatroAnios]) => [cip, cuatroAnios ?? unAnio])));
    }
    return mapa;
  }, [archivoCarreras]);

  const estadosUnicos = useMemo(
    () => Array.from(new Set(universidades.map(u => u.STABBR).filter(Boolean))).sort(),
    [universidades]
  );

  const ciudadesUnicas = useMemo(
    () => Array.from(new Set(
      universidades
        .filter(u => estadoSeleccionado === 'todos' || u.STABBR === estadoSeleccionado)
        .map(u => u.CITY)
        .filter(Boolean)
    )).sort(),
    [universidades, estadoSeleccionado]
  );

  // El total sale de las dos secciones o, si no las hay, del total escrito a mano. Con una
  // sola sección no hay total (ni filtro SAT): no se puede adivinar la otra.
  const puntajeTotal = puntajeMath > 0 && puntajeLectura > 0 ? puntajeMath + puntajeLectura : puntajeSoloTotal;

  // Los controles (deslizador, casillas) se actualizan al instante con los valores de
  // arriba. El filtrado y todo lo que se dibuja con él usan esta copia diferida: React
  // la procesa en segundo plano y, si el usuario sigue moviendo un filtro, descarta el
  // trabajo viejo en vez de trabarse en cada paso.
  const filtros = useDeferredValue(useMemo(() => ({
    estado: estadoSeleccionado,
    estados: estadosVarios,
    excluidos: estadosExcluidos,
    ciudad: ciudadSeleccionada,
    carreras,
    tipos: tiposUniversidad,
    precio: precioMaximo,
    politica: politicasSAT,
    satRango,
    satSinRequisito,
    // La portada ya no filtra ni clasifica por el puntaje del estudiante (probabilidad alta, media,
    // baja; "piden bastante más"): sat 0 apaga esa parte del filtro de abajo. El puntaje sigue
    // existiendo para Mi lista.
    sat: 0,
    niveles: [] as Nivel[],
  }), [estadoSeleccionado, estadosVarios, estadosExcluidos, ciudadSeleccionada, carreras, tiposUniversidad, precioMaximo, politicasSAT, satRango, satSinRequisito]));

  /** Salario de la carrera elegida en esta universidad (el mayor si eligió varias); null = no lo publica. */
  const salarioCarrera = useCallback((uni: Universidad): number | null => {
    const deUni = uni.UNITID != null ? carrerasPorUnitid.get(uni.UNITID) : undefined;
    if (!deUni) return null;
    let mayor: number | null = null;
    for (const cip of filtros.carreras) {
      const s = deUni.get(cip);
      if (s != null && (mayor == null || s > mayor)) mayor = s;
    }
    return mayor;
  }, [carrerasPorUnitid, filtros.carreras]);

  /**
   * ¿Ofrece alguna de las carreras elegidas? true / false / null = no se sabe.
   * Scorecard registra las carreras de bachiller según los graduados que reporta cada universidad:
   * - si le registra carreras pero ninguna de las elegidas, no la ofrece;
   * - si no le registra ninguna y su título más alto es asociado o certificado, no da
   *   bachiller: tampoco la ofrece (desde que se quitaron las de 2 años quedan muy pocas);
   * - si da bachiller o posgrado y aun así no le registra carreras (~20), no se sabe.
   */
  const ofreceCarrera = useCallback((uni: Universidad): boolean | null => {
    const deUni = uni.UNITID != null ? carrerasPorUnitid.get(uni.UNITID) : undefined;
    if (deUni) return filtros.carreras.some(cip => deUni.has(cip));
    return uni.HIGHDEG === 'Bachiller' || uni.HIGHDEG === 'Posgrado' ? null : false;
  }, [carrerasPorUnitid, filtros.carreras]);

  /**
   * Filtrado con manejo explícito de datos faltantes.
   *
   * Antes, una universidad sin SAT_AVG, sin matrícula o sin política de admisión
   * simplemente se colaba por todos esos filtros sin ser evaluada. Ahora cada
   * filtro activo distingue tres casos: cumple (se queda), no cumple (se descarta)
   * y no se puede saber (se queda, pero marcada y ordenada al final).
   */
  const { universidadesFiltradas, universidadesSinUbicacion, faltantesPorId, muyPorEncima, conteoPolitica } = useMemo(() => {
    const { estado, estados, excluidos, ciudad, tipos, precio, politica, sat, satRango, satSinRequisito } = filtros;
    // Un filtro solo "empuja al final" cuando el usuario realmente lo activó.
    const filtroSATActivo = sat > 0;
    // La carrera filtra por si la universidad la OFRECE, no por si publica su salario: si no,
    // "encajan 45" incluía a las que no la tienen. El salario solo ordena (universidadesOrdenadas).
    // Mientras baja el archivo de carreras no se filtra: el número se corrige cuando llega.
    const filtroCarreraActivo = filtros.carreras.length > 0 && carrerasPorUnitid.size > 0;
    const filtroPrecioActivo = precio < PRECIO_MAXIMO_SLIDER;
    const filtroPoliticaActivo = politicaFiltra(politica);

    const faltantes = new Map<number, string[]>();

    // El mapa nacional usa todas las que pasan los filtros MENOS estado/ciudad;
    // si no, al elegir un estado los demás quedan sin datos y no se pueden clickear.
    const sinUbicacion: Universidad[] = [];
    // Las que pasan todos los filtros menos "Política del SAT": con ellas se cuenta cuántas
    // quedarían con cada opción de ese filtro, antes de elegirla.
    const sinFiltroPolitica: Universidad[] = [];
    // Las que piden bastante más que el puntaje: no entran en los resultados, pero pasan por los
    // demás filtros para que el aviso de la portada cuente solo las del lugar y la búsqueda
    // elegidos. Los mismos tres grupos que arriba, para cuando se piden con "Verlas".
    const muyPorEncima: Universidad[] = [];
    const encimaSinUbicacion: Universidad[] = [];
    const encimaSinPolitica: Universidad[] = [];

    const lista = universidades.filter((uni) => {
      // Filtros duros: aquí no hay ambigüedad, el dato siempre existe.
      if (ocultarSoloCiudadanos && soloCiudadanos(uni)) return false;
      if (resultadoBusqueda && (uni._id == null || !resultadoBusqueda.posicion.has(uni._id))) return false;
      if (tipos.length > 0) {
        const tipo = tipoControl(uni.CONTROL);
        if (tipo == null || !tipos.includes(tipo)) return false;
      }

      const falta: string[] = [];

      // Quedan las de probabilidad alta, intermedia y baja; solo se apartan las prácticamente inalcanzables.
      let porEncima = false;
      if (filtroSATActivo) {
        const entra = alcanzable(uni, sat);
        if (entra == null) falta.push('Sin datos SAT');
        else porEncima = !entra;
      }

      // Rango de SAT promedio: se muestran solo las que lo publican y cae en el rango (decisión de
      // Educa: quien elige un rango quiere ver ese grupo). Las que no lo publican porque no lo piden
      // (no lo toman en cuenta u opcional) se suman con el botón, marcadas y al
      // final; las demás sin SAT (casi ninguna: huecos de datos) no se muestran.
      let ocultaSinSAT = false;
      if (satRango) {
        const promedio = satPromedio(uni);
        if (promedio == null) {
          if (!noPideSAT(uni)) return false;
          if (satSinRequisito) falta.push('No pide el SAT');
          else ocultaSinSAT = true;
        } else if (promedio < satRango[0] || promedio > satRango[1]) return false;
      }

      if (filtroPrecioActivo) {
        // Costo real al año (matrícula + vida), el mismo que muestra la fila.
        if (uni.COSTO_ANUAL == null) falta.push('Sin dato de costo');
        else if (uni.COSTO_ANUAL > precio) return false;
      }

      if (filtroCarreraActivo) {
        const ofrece = ofreceCarrera(uni);
        if (ofrece === false) return false;
        if (ofrece == null) falta.push('Sin datos de carreras');
      }

      // Las que no informan su política solo aparecen con las tres casillas marcadas: mostrarlas
      // bajo "Obligatorio" u "Opcional" haría creer que lo son.
      const cumplePolitica = !filtroPoliticaActivo || politica.some(p => uni.ADMCON7 === POLITICA_SAT[p]);

      if (cumplePolitica) (porEncima ? encimaSinUbicacion : sinUbicacion).push(uni);
      if (estado !== 'todos' && uni.STABBR !== estado) return false;
      // enLugares: el cuadrito "Otras islas" (IS) vale por las siete islas que agrupa.
      if (estados.length > 0 && !enLugares(estados, uni.STABBR)) return false;
      if (excluidos.length > 0 && enLugares(excluidos, uni.STABBR)) return false;
      if (ciudad !== 'todas' && uni.CITY !== ciudad) return false;
      (porEncima ? encimaSinPolitica : sinFiltroPolitica).push(uni);
      if (!cumplePolitica) return false;
      if (ocultaSinSAT) return false;

      if (falta.length > 0 && uni._id != null) faltantes.set(uni._id, falta);
      if (porEncima) muyPorEncima.push(uni);
      return !porEncima;
    });

    // Cuántas quedarían con cada opción de "Política del SAT" (con los niveles marcados, si hay).
    const contarPolitica = (lista: Universidad[]): Record<string, number> => {
      const conteo: Record<string, number> = {};
      for (const [opcion, valor] of Object.entries(POLITICA_SAT)) {
        conteo[opcion] = lista.filter(u => u.ADMCON7 === valor).length;
      }
      return conteo;
    };

    // Cuántas hay de cada nivel, contadas ANTES de elegir uno: así el menú
    // "Tus posibilidades de entrar" muestra cuántas hay de cada una.
    if (!filtroSATActivo) {
      return {
        universidadesFiltradas: lista, universidadesSinUbicacion: sinUbicacion, faltantesPorId: faltantes,
        conteoNiveles: null, sinCalcular: 0, muyPorEncima, viendoMuyPorEncima: false, conteoPolitica: contarPolitica(sinFiltroPolitica),
      };
    }
    const conteo: Record<Nivel, number> = { 'Probabilidad alta': 0, 'Probabilidad media': 0, 'Probabilidad baja': 0 };
    // Las que quedan en la lista sin nivel: no publican puntajes SAT o solo publican el promedio,
    // que no alcanza para compararte. Se cuentan aparte para que la portada explique el total.
    let sinCalcular = 0;
    for (const uni of lista) {
      const n = clasificar(uni, sat);
      if (n) conteo[n]++;
      else sinCalcular++;
    }
    // Con niveles marcados quedan solo los de esos niveles (las sin rango SAT no se pueden clasificar).
    const delNivel = (uni: Universidad) => {
      if (filtros.niveles.length === 0) return true;
      const n = clasificar(uni, sat);
      return n != null && filtros.niveles.includes(n);
    };
    const viendoMuyPorEncima = verEncimaDe === sat && muyPorEncima.length > 0;
    const finales = viendoMuyPorEncima ? muyPorEncima : lista.filter(delNivel);
    // El aviso de la lista dice que las marcadas "están al final": solo pueden contarse las que
    // de verdad están ahí, no las que quedaron fuera por un nivel marcado o por ser muy exigentes.
    const ids = new Set(finales.map(u => u._id));
    for (const id of faltantes.keys()) if (!ids.has(id)) faltantes.delete(id);
    return {
      universidadesFiltradas: finales,
      universidadesSinUbicacion: viendoMuyPorEncima ? encimaSinUbicacion : sinUbicacion.filter(delNivel),
      faltantesPorId: faltantes,
      conteoNiveles: conteo,
      sinCalcular,
      muyPorEncima,
      viendoMuyPorEncima,
      conteoPolitica: contarPolitica(viendoMuyPorEncima ? encimaSinPolitica : sinFiltroPolitica.filter(delNivel)),
    };
  }, [universidades, resultadoBusqueda, filtros, verEncimaDe, carrerasPorUnitid, ofreceCarrera, ocultarSoloCiudadanos]);

  /**
   * Cuántas academias militares se ocultaron por no tener ciudadanía, de las que estarían en el
   * lugar (y la búsqueda) elegidos: los resultados lo dicen, para que no parezca que faltan.
   */
  const ocultasPorCiudadania = useMemo(() => !ocultarSoloCiudadanos ? 0 : universidades.filter(u => soloCiudadanos(u)
    && (filtros.estado === 'todos' || u.STABBR === filtros.estado)
    && (filtros.estados.length === 0 || enLugares(filtros.estados, u.STABBR))
    && !(filtros.excluidos.length > 0 && enLugares(filtros.excluidos, u.STABBR))
    && (!resultadoBusqueda || (u._id != null && resultadoBusqueda.posicion.has(u._id)))).length,
  [ocultarSoloCiudadanos, universidades, filtros.estado, filtros.estados, filtros.excluidos, resultadoBusqueda]);


  // Filtros activos, con nombre para explicar qué quita "Limpiar" (el puntaje SAT y
  // estado+ciudad cuentan como uno cada uno).
  const filtrosActivos = ([
    [satRango != null, 'rango de SAT'],
    [estadoSeleccionado !== 'todos' || estadosVarios.length > 0 || estadosExcluidos.length > 0, 'estado'],
    [carreras.length > 0, 'carrera'],
    [politicaFiltra(politicasSAT), 'política del SAT'],
    // Marcar los tres tipos equivale a no filtrar.
    [tiposUniversidad.length === 1, 'tipo de universidad'],
    [precioMaximo < PRECIO_MAXIMO_SLIDER, 'costo máximo'],
    [busquedaNombre.trim() !== '', `búsqueda "${busquedaNombre.trim()}"`],
  ] as const).filter(([activo]) => activo).map(([, nombre]) => nombre);

  // Quitar los filtros también borra el puntaje: se puede deshacer unos segundos, como en Mi lista.
  const [filtrosAntes, setFiltrosAntes] = useState<FiltrosURL | null>(null);
  // El aviso "Quitaste tus filtros" queda un momento al cerrarse, para irse con un fundido.
  const [filtrosAntesVisible, avisoFiltrosSaliendo] = usePresencia(filtrosAntes, 150);
  useEffect(() => {
    if (!filtrosAntes) return;
    const espera = setTimeout(() => setFiltrosAntes(null), 8000);
    return () => clearTimeout(espera);
  }, [filtrosAntes]);
  const limpiarFiltros = () => {
    setFiltrosAntes({
      busqueda: busquedaNombre, estado: estadoSeleccionado, estados: estadosVarios, excluidos: estadosExcluidos, ciudad: ciudadSeleccionada, carreras,
      puntajeMath, puntajeLectura, puntajeSoloTotal, politicasSAT, satRango, satSinRequisito, niveles: nivelesSAT,
      tipos: tiposUniversidad, precio: precioMaximo, ordenarPor, ordenDireccion,
    });
    // El puntaje del estudiante no se borra: ya no es un filtro de la portada (vive en Mi lista).
    setBusquedaNombre('');
    setEstadoSeleccionado('todos');
    setEstadosVarios([]);
    setEstadosExcluidos([]);
    setCiudadSeleccionada('todas');
    setCarreras([]);
    setSatRango(null);
    setSatSinRequisito(false);
    setPoliticasSAT([...POLITICAS_SAT]);
    setNivelesSAT([]);
    setTiposUniversidad([]);
    setPrecioMaximo(PRECIO_MAXIMO_SLIDER);
    setMasDeTope(false);
  };
  const deshacerLimpiar = () => {
    if (filtrosAntes) aplicarFiltrosURL(filtrosAntes);
    setFiltrosAntes(null);
  };

  const universidadesOrdenadas = useMemo(() => {
    // Sin orden elegido pero con búsqueda activa, se ordena por relevancia (MIT antes que Smith College).
    const posicion = resultadoBusqueda?.posicion;

    const sinDato = (u: Universidad) => (u._id != null && faltantesPorId.has(u._id) ? 1 : 0);
    // Orden por defecto: el ranking U.S. News, un criterio público que cualquiera puede revisar.
    // No es "Recomendado": la app no conoce al estudiante como un asesor de Educa, y no prometemos
    // lo que no podemos asegurar (decisión de marketing). Tampoco se ordena por salario de la
    // carrera: no es el criterio de Educa. Las que no están en el ranking van después, por SAT
    // promedio, y al final las que tienen menos datos, así la lista no empieza llena de "—".
    const SIN_RANKING = 1e6;
    const datos = (u: Universidad) =>
      Number(u.ADM_RATE != null) + Number(u.SAT_AVG != null) + Number(u.COSTO_ANUAL != null);
    const porRanking = (a: Universidad, b: Universidad) =>
      (a.USNEWS_ORDEN ?? SIN_RANKING) - (b.USNEWS_ORDEN ?? SIN_RANKING)
      || (b.SAT_AVG ?? 0) - (a.SAT_AVG ?? 0)
      || datos(b) - datos(a);

    return [...universidadesFiltradas].sort((a, b) => {
      // Primero las que sí se pudieron evaluar; las incompletas al final.
      const diferencia = sinDato(a) - sinDato(b);
      if (diferencia !== 0) return diferencia;

      // Por el salario de la carrera elegida: las que no lo publican, al final. Sin carreras
      // elegidas (las quitó después de elegir este orden) vale el orden por defecto.
      if (ordenarPor === ORDEN_SALARIO_CARRERA) {
        if (filtros.carreras.length === 0) return porRanking(a, b);
        const sa = salarioCarrera(a), sb = salarioCarrera(b);
        if (sa == null || sb == null) return sa == null && sb == null ? porRanking(a, b) : sa == null ? 1 : -1;
        return (ordenDireccion === 'asc' ? sa - sb : sb - sa) || porRanking(a, b);
      }
      if (ordenarPor === 'ninguno') {
        // Buscando un nombre, manda la relevancia (MIT antes que Smith College).
        return posicion ? (posicion.get(a._id ?? -1) ?? 0) - (posicion.get(b._id ?? -1) ?? 0) : porRanking(a, b);
      }
      const valA = (a as any)[ordenarPor];
      const valB = (b as any)[ordenarPor];
      if (valA == null && valB == null) return 0;
      if (valA == null) return 1;
      if (valB == null) return -1;
      if (typeof valA === 'string' && typeof valB === 'string') {
        return ordenDireccion === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
      }
      return ordenDireccion === 'asc' ? Number(valA) - Number(valB) : Number(valB) - Number(valA);
    });
  }, [universidadesFiltradas, faltantesPorId, ordenarPor, ordenDireccion, resultadoBusqueda, filtros.carreras.length, salarioCarrera]);

  // Lo elegido en "¿Dónde?" como lista: varios estados, uno solo (con su ciudad) o ninguno.
  const seleccionEstados = useMemo(
    () => (estadosVarios.length > 0 ? estadosVarios : estadoSeleccionado !== 'todos' ? [estadoSeleccionado] : []),
    [estadosVarios, estadoSeleccionado],
  );
  /**
   * Fija la lista de estados: con uno solo se usa el filtro de siempre, así funcionan la ciudad y su
   * resumen. Elegir dónde borra los descartados: son dos modos que no se mezclan.
   */
  const elegirEstados = useCallback((lista: string[]) => {
    setCiudadSeleccionada('todas');
    setEstadosExcluidos([]);
    // "Otras islas" no es un estado: no tiene ciudades ni resumen, así que va siempre como lista.
    if (lista.length === 1 && lista[0] !== CODIGO_ISLAS) { setEstadoSeleccionado(lista[0]); setEstadosVarios([]); }
    else { setEstadoSeleccionado('todos'); setEstadosVarios(lista); }
  }, []);
  /** "Dónde no quiero estudiar": fija los descartados y borra lo elegido en el otro modo. */
  const excluirEstados = useCallback((lista: string[]) => {
    setCiudadSeleccionada('todas');
    setEstadoSeleccionado('todos');
    setEstadosVarios([]);
    setEstadosExcluidos(lista);
  }, []);
  // Universidades por estado con tus filtros (sin contar el lugar): el número de cada estado en la burbuja.
  const conteoPorEstado = useMemo(() => {
    const conteo: Record<string, number> = {};
    for (const u of universidadesSinUbicacion) {
      if (!u.STABBR) continue;
      conteo[u.STABBR] = (conteo[u.STABBR] ?? 0) + 1;
      // Las islas también suman en su cuadrito común.
      if (OTRAS_ISLAS.has(u.STABBR)) conteo[CODIGO_ISLAS] = (conteo[CODIGO_ISLAS] ?? 0) + 1;
    }
    return conteo;
  }, [universidadesSinUbicacion]);

  // Para "Por ahora encajan": de las que encajan (todas ofrecen la carrera, o no se sabe), cuántas publican su salario.
  const conDatoCarrera = useMemo(() => {
    if (filtros.carreras.length === 0 || carrerasPorUnitid.size === 0) return null;
    return universidadesFiltradas.filter(u => salarioCarrera(u) != null).length;
  }, [universidadesFiltradas, filtros.carreras, carrerasPorUnitid, salarioCarrera]);
  /** Las carreras elegidas, agrupando las de los botones ("Computación", "Biología", "Landscape Architecture"…). */
  const listaCarrerasElegidas = useMemo(
    () => [...new Set(carreras.map(c => CARRERAS_COMUNES.find(g => g.cips.includes(c))?.nombre ?? nombreCarrera(c, archivoCarreras)))],
    [carreras, archivoCarreras],
  );

  const listaRef = useRef<HTMLDivElement>(null);
  // Al cambiar el lugar (desde la burbuja del mapa o "Más filtros"), la lista entra suave, sin
  // volver a montarla: así conserva su página.
  const lugarFiltrado = [filtros.estado, ...filtros.estados, '-', ...filtros.excluidos].join(',');
  const lugarPrevio = useRef(lugarFiltrado);
  useEffect(() => {
    if (lugarPrevio.current === lugarFiltrado) return;
    lugarPrevio.current = lugarFiltrado;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    listaRef.current?.animate(
      [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [lugarFiltrado]);
  /**
   * Tocar una respuesta en los resultados: abre su paso en una burbuja encima de la lista. Es una
   * entrada del historial, así el "atrás" del celular (o del navegador) la cierra en vez de salir
   * de la web.
   */
  const editarPaso = useCallback((n: number) => {
    window.history.pushState({ editandoPaso: n }, '');
    setPasoEnBurbuja(n);
  }, []);
  /** "Listo", tocar fuera o Escape: lo mismo que el "atrás", para no dejar la entrada colgada. */
  const cerrarPasoEnBurbuja = useCallback(() => {
    if (window.history.state?.editandoPaso != null) window.history.back();
    else setPasoEnBurbuja(null);
  }, []);
  // El manejador de "atrás" se registra una vez: lee la burbuja abierta desde un ref.
  const burbujaRef = useRef(pasoEnBurbuja);
  useEffect(() => { burbujaRef.current = pasoEnBurbuja; }, [pasoEnBurbuja]);

  // El detalle se abre como una entrada del historial del navegador: así el botón
  // "atrás" vuelve a la lista (y "adelante" reabre la universidad) en vez de salir de la web.
  const scrollDeLista = useRef(0);
  const restaurarScroll = useRef(false);

  // Cada ficha tiene su dirección (/college-finder/university-of-california-los-angeles/), para
  // compartirla o guardarla. Se calcula con la base entera (ver utils/slug) al cargar los datos.
  const slugs = useRef(new Map<number, string>());
  const BASE = import.meta.env.BASE_URL;
  const urlFicha = useCallback((uni: Universidad) => {
    const s = uni.UNITID != null ? slugs.current.get(uni.UNITID) : undefined;
    return s ? `${BASE}${s}/` : undefined;
  }, [BASE]);
  // La dirección de la lista (con sus filtros), para volver a ella desde una ficha: la de la
  // ficha no lleva filtros.
  const urlLista = useRef(window.location.pathname === BASE ? window.location.pathname + window.location.search : BASE);
  const enLista = () => window.history.state?.detalleId == null && window.history.state?.vista == null;

  // "Prueba con" de la portada: escribe el ejemplo en el buscador grande y abre sus sugerencias.
  const probarBusqueda = useCallback((nombre: string) => {
    setBusquedaNombre(nombre);
    setMostrarSugerencias(true);
    document.getElementById('buscador-portada-universidad')?.focus();
  }, []);

  // En celular la lupa de la barra abre su buscador: mientras el de la portada se ve, se esconde (CSS).
  useEffect(() => {
    document.documentElement.classList.toggle('buscador-en-portada', buscadorEnPortada);
  }, [buscadorEnPortada]);

  const seleccionarUniversidad = useCallback((uni: Universidad) => {
    // Solo se recuerda el scroll de la lista principal, no el de otra ficha o de Mi lista.
    if (enLista()) {
      scrollDeLista.current = window.scrollY;
      urlLista.current = window.location.pathname + window.location.search;
    }
    window.history.pushState({ detalleId: uni._id }, '', urlFicha(uni));
    setUniversidadSeleccionada(uni);
    window.scrollTo(0, 0);
  }, [urlFicha]);

  // "Mi lista" también es una entrada del historial: "atrás" vuelve a donde estaba.
  const abrirMiLista = useCallback(() => {
    if (enLista()) {
      scrollDeLista.current = window.scrollY;
      urlLista.current = window.location.pathname + window.location.search;
    }
    // Desde una ficha, la dirección deja de ser la de esa universidad.
    window.history.pushState({ vista: 'mi-lista' }, '', urlLista.current);
    setUniversidadSeleccionada(null);
    setViendoMiLista(true);
    window.scrollTo(0, 0);
  }, []);

  const volverDeMiLista = useCallback(() => {
    if (window.history.state?.vista === 'mi-lista') window.history.back();
    else setViendoMiLista(false);
  }, []);

  // Las guardadas, en el orden en que se guardaron (las que ya no existen en la data se ignoran).
  const universidadesGuardadas = useMemo(() => {
    const porClave = new Map(universidades.map(u => [claveUniversidad(u), u]));
    return miLista.claves.map(c => porClave.get(c)).filter((u): u is Universidad => u != null);
  }, [universidades, miLista.claves]);

  // La barra de Educa muestra este contador. Antes de cargar los datos no se publica: daría 0.
  useEffect(() => {
    if (universidades.length > 0) publicarCantidadMiLista(universidadesGuardadas.length);
  }, [universidades.length, universidadesGuardadas.length]);

  // La estrella de la barra. Si ya se está en Mi lista no suma otra entrada al historial. Ojo: al
  // abrir una ficha desde Mi lista, viendoMiLista sigue en true debajo de la ficha; por eso también
  // cuenta si hay una universidad abierta (si no, el botón no hacía nada desde esa ficha).
  useEffect(() => {
    const alAbrir = () => { if (!viendoMiLista || universidadSeleccionada) abrirMiLista(); };
    window.addEventListener(EVENTO_MI_LISTA, alAbrir);
    return () => window.removeEventListener(EVENTO_MI_LISTA, alAbrir);
  }, [viendoMiLista, universidadSeleccionada, abrirMiLista]);

  // La barra de Educa vive fuera de React (#barra): se le dice en qué vista está, para que en la
  // ficha diga "Comparar Mi lista" (CSS con html[data-vista]) y esconda su buscador desplegado.
  const vistaActual = universidadSeleccionada ? 'ficha' : viendoMiLista ? 'mi-lista' : 'resultados';
  useEffect(() => {
    document.documentElement.dataset.vista = vistaActual;
    window.dispatchEvent(new Event(EVENTO_VISTA));
  }, [vistaActual, universidadSeleccionada]);

  // En los resultados es muy probable que abra una ficha: la lista de fotos se pide ya, cuando el
  // navegador está libre (no compite con la lista). Es una sola vez y pocos KB comprimida.
  useEffect(() => {
    if (vistaActual !== 'resultados') return;
    const pedir = () => precargarListaFotos();
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(pedir, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const espera = setTimeout(pedir, 1500);
    return () => clearTimeout(espera);
  }, [vistaActual]);

  // Un enlace compartido desde Mi lista (?lista=166683,170976, por UNITID): sus universidades se
  // suman a la lista de quien lo abre y se abre Mi lista, con un aviso para deshacerlo. El
  // parámetro se borra de la dirección, para que al recargar no se vuelvan a sumar.
  // Se arma en cada render (con la lista de ese momento) y la llama la carga de los datos, una vez.
  const [avisoEnlace, setAvisoEnlace] = useState<AvisoLista | null>(null);
  useEffect(() => {
    alCargarDatos.current = (cargadas: Universidad[]) => {
      slugs.current = slugsUniversidades(cargadas);
      // Llegó por el link de una ficha: abajo queda la lista (para que "Volver" funcione) y encima
      // se abre la universidad. Un link que no existe lleva a la lista.
      const pedido = decodeURIComponent(window.location.pathname.slice(BASE.length)).replace(/\/+$/, '');
      if (pedido) {
        const id = [...slugs.current].find(([, s]) => s === pedido)?.[0];
        const uni = id != null ? cargadas.find(u => u.UNITID === id) : undefined;
        window.history.replaceState(null, '', BASE + window.location.search);
        urlLista.current = BASE + window.location.search;
        if (uni) {
          window.history.pushState({ detalleId: uni._id }, '', urlFicha(uni));
          setUniversidadSeleccionada(uni);
        }
        return;
      }
      const parametro = new URLSearchParams(window.location.search).get('lista');
      if (!parametro) return;
      window.history.replaceState(null, '', import.meta.env.BASE_URL);
      const porId = new Map(cargadas.map(u => [u.UNITID, u]));
      // En el orden del enlace: así se ven como las ordenó quien las compartió.
      const delEnlace = parametro.split(',').map(id => porId.get(Number(id))).filter((u): u is Universidad => u != null).map(claveUniversidad);
      if (delEnlace.length === 0) return;
      const nuevas = delEnlace.filter(c => !miLista.guardadas.has(c)).length;
      setAvisoEnlace({
        texto: nuevas === 0 ? 'Las universidades del enlace ya estaban en tu lista.'
          : `Sumamos ${nuevas} ${nuevas === 1 ? 'universidad' : 'universidades'} del enlace que te compartieron.`,
        antes: nuevas > 0 ? miLista.claves : null,
        id: -1,
      });
      miLista.agregarVarias(delEnlace);
      abrirMiLista();
    };
  });

  // El botón "Volver" de la página hace lo mismo que el "atrás" del navegador.
  const volverDelDetalle = useCallback(() => {
    if (window.history.state?.detalleId != null) window.history.back();
    else setUniversidadSeleccionada(null);
  }, []);

  useEffect(() => {
    const alNavegar = (e: PopStateEvent) => {
      // "Atrás" con la burbuja de un paso abierta: se cierra y quedan los resultados con lo que
      // cambió (no con los filtros viejos que guardaba esa entrada de la URL).
      if (burbujaRef.current != null && e.state?.editandoPaso == null) {
        setPasoEnBurbuja(null);
        setReescribirURL(n => n + 1);
        return;
      }
      // "Adelante" hacia una burbuja: se vuelve a abrir.
      if (e.state?.editandoPaso != null) {
        setPasoEnBurbuja(e.state.editandoPaso);
        return;
      }
      // Los filtros también viajan en la URL: al volver atrás se reaplican tal como estaban.
      aplicarFiltrosURL(leerFiltrosDeURL(window.location.search));
      const id = e.state?.detalleId;
      if (id != null) {
        const uni = universidades.find(u => u._id === id);
        if (uni) {
          setUniversidadSeleccionada(uni);
          window.scrollTo(0, 0);
        }
      } else if (e.state?.vista === 'mi-lista') {
        setUniversidadSeleccionada(null);
        setViendoMiLista(true);
        window.scrollTo(0, 0);
      } else {
        restaurarScroll.current = true;
        setUniversidadSeleccionada(null);
        setViendoMiLista(false);
      }
    };
    window.addEventListener('popstate', alNavegar);
    return () => window.removeEventListener('popstate', alNavegar);
  }, [universidades, aplicarFiltrosURL]);

  // El logo y "College Finder" de la barra llevan a la vista principal (con los filtros
  // como estaban). Desde una ficha o Mi lista es una entrada nueva: "atrás" vuelve ahí.
  useEffect(() => {
    const alInicio = () => {
      const estado = window.history.state;
      if (estado?.detalleId != null || estado?.vista != null) window.history.pushState(null, '', urlLista.current);
      setUniversidadSeleccionada(null);
      setViendoMiLista(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener(EVENTO_INICIO, alInicio);
    return () => window.removeEventListener(EVENTO_INICIO, alInicio);
  }, []);

  // El título de la pestaña dice qué universidad se está viendo (también sirve al compartir el link).
  useEffect(() => {
    const titulo = 'US College Finder · Educa College Prep';
    document.title = universidadSeleccionada ? `${universidadSeleccionada.INSTNM} · ${titulo}` : titulo;
  }, [universidadSeleccionada]);

  // Al volver a la lista, se recupera la posición donde estaba el usuario.
  useLayoutEffect(() => {
    if (universidadSeleccionada == null && !viendoMiLista && restaurarScroll.current) {
      restaurarScroll.current = false;
      window.scrollTo(0, scrollDeLista.current);
    }
  }, [universidadSeleccionada, viendoMiLista]);

  // Contenido de la vista actual: ficha, Mi lista o la página principal.
  const vista = (() => {
    if (universidadSeleccionada) {
      return (
        <DetalleUniversidad
          uni={universidadSeleccionada}
          onVolver={volverDelDetalle}
          guardada={miLista.guardadas.has(claveUniversidad(universidadSeleccionada))}
          onAlternarGuardada={miLista.alternar}
          universidades={universidades}
          onSeleccionar={seleccionarUniversidad}
          indiceBusqueda={indiceBusqueda}
        />
      );
    }

    if (viendoMiLista) {
      return (
        <ComparadorUniversidades
          universidades={universidadesGuardadas}
          claves={miLista.claves}
          guardadas={miLista.guardadas}
          indiceBusqueda={indiceBusqueda}
          onSeleccionar={seleccionarUniversidad}
          onAgregar={miLista.alternar}
          onQuitar={miLista.quitar}
          onVaciar={miLista.vaciar}
          onRestaurar={miLista.restaurar}
          onVolver={volverDeMiLista}
          avisoInicial={avisoEnlace}
          onAvisoInicialVisto={() => setAvisoEnlace(null)}
        />
      );
    }

    // Las respuestas de los pasos y cómo cambiarlas: las usan los 4 pasos y la burbuja de un paso
    // que se abre desde los resultados.
    const respuestasPasos = {
      universidades,
      carreras, setCarreras, archivoCarreras,
      estados: seleccionEstados, setEstados: elegirEstados,
      excluidos: estadosExcluidos, setExcluidos: excluirEstados,
      conteoEstados: conteoPorEstado,
      precio: precioMaximo, setPrecio: setPrecioMaximo,
      masDeTope, setMasDeTope,
      satRango, setSatRango,
      satSinRequisito, setSatSinRequisito,
    };

    const verMuyPorEncima = () => {
      setVerEncimaDe(filtros.sat);
      setNivelesSAT([]);
      requestAnimationFrame(() => listaRef.current?.scrollIntoView({ block: 'start' }));
    };

    // Lo que contó en los pasos, en una frase por paso: cada una lleva de vuelta a su paso para cambiarla.
    const nombres = (lista: string[]) => lista.length > 3 ? `${lista.length} estados` : lista.map(st => NOMBRES_ESTADOS[st] ?? st).join(', ');
    const lugar = estadosExcluidos.length > 0 ? `Todo EE. UU. menos ${nombres(estadosExcluidos)}`
      : seleccionEstados.length === 0 ? 'Todo EE. UU.'
      : nombres(seleccionEstados) + (ciudadSeleccionada !== 'todas' ? ` (${ciudadSeleccionada})` : '');
    // Cada respuesta con lo que hace su "x": quitar ese filtro y volver a "cualquiera", como los
    // filtros de Airbnb. Las que ya están en "cualquiera" no llevan x (no hay nada que quitar).
    const lugarElegido = seleccionEstados.length > 0 || estadosExcluidos.length > 0;
    // El paso 1 (carrera) ya no se muestra: el filtro de carrera se quitó hasta tener un dato más
    // seguro de qué carreras ofrece cada universidad (Scorecard las deduce de los graduados de
    // años pasados: puede incluir carreras cerradas o no tener las nuevas). Queda para una mejora.
    // Orden de las píldoras: lugar, SAT, presupuesto y cómo postula (no es el orden de los pasos).
    // Cómo postula (paso 5, solo en burbuja): no es un filtro que se quite, es quién es; sin x.
    const textoPerfil = esInternacional(perfil) ? 'Internacional'
      : perfil.viveEnEEUU && perfil.estado ? `Residente de ${NOMBRES_ESTADOS[perfil.estado] ?? perfil.estado}`
      : 'Ciudadanía o green card';
    const respuestas: { paso: number; texto: string; quitar: (() => void) | null }[] = [
      { paso: 2, texto: lugar, quitar: lugarElegido ? () => elegirEstados([]) : null },
      { paso: 4, texto: satRango ? textoRangoSAT(satRango) : 'Cualquier SAT', quitar: satRango ? () => setSatRango(null) : null },
      {
        paso: 3,
        texto: precioMaximo < PRECIO_MAXIMO_SLIDER ? `Hasta $${precioMaximo.toLocaleString('en-US')} al año`
          : masDeTope ? `Más de $${PRESUPUESTOS[PRESUPUESTOS.length - 1].toLocaleString('en-US')} al año` : 'Cualquier presupuesto',
        quitar: precioMaximo < PRECIO_MAXIMO_SLIDER || masDeTope ? () => { setPrecioMaximo(PRECIO_MAXIMO_SLIDER); setMasDeTope(false); } : null,
      },
      { paso: 5, texto: textoPerfil, quitar: null },
    ];

    // Lo que solo se cambia en "Más filtros" (lo demás ya está en los chips de arriba).
    const extrasActivos = filtrosActivos.filter(f =>
      f === 'política del SAT' || f === 'tipo de universidad').length;

    return (
      <>
        <div className="portada portada-resultados">
          <PortadaInicio total={datosUniversidades.length} onProbar={probarBusqueda} onBuscadorVisible={setBuscadorEnPortada}>
            <Buscador
              busquedaNombre={busquedaNombre} setBusquedaNombre={setBusquedaNombre}
              mostrarSugerencias={mostrarSugerencias} setMostrarSugerencias={setMostrarSugerencias}
              sugerencias={sugerencias} sonAproximadas={resultadoBusqueda?.aproximado ?? false}
              onSeleccionar={seleccionarUniversidad}
              id="buscador-portada"
              etiqueta="Busca una universidad" etiquetaOculta
              placeholder="Busca una universidad"
              conservarTexto
              conBoton
            />
          </PortadaInicio>
          <section id="resultados-inicio" className="banda banda-blanco resultados-cabecera" aria-label="Tu búsqueda">
            <div className="in resultados-cabecera-in">
              <div className="resultados-cabecera-texto">
                <h2 className="resultados-titulo" aria-live="polite">
                  <span className="numero">{universidadesFiltradas.length.toLocaleString('en-US')}</span>{' '}
                  {universidadesFiltradas.length === 1 ? 'universidad encaja' : 'universidades encajan'} contigo
                </h2>
                <div className="resultados-respuestas">
                  {/* Tocar el texto lleva a su paso para cambiarlo; la x lo quita sin salir de aquí. */}
                  {respuestas.map(({ paso, texto, quitar }) => (
                    <span key={paso} className={`resultados-respuesta${quitar ? ' resultados-respuesta-activa' : ''}`}>
                      <button type="button" className="resultados-respuesta-editar" onClick={() => editarPaso(paso)}
                        aria-label={`Cambiar ${TITULOS_PASOS[paso - 1] ?? 'cómo postulas'}: ${texto}`}>
                        <span className="resultados-respuesta-texto">{texto}</span>
                        {!quitar && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>}
                      </button>
                      {quitar && (
                        <button type="button" className="resultados-respuesta-quitar" onClick={quitar} aria-label={`Quitar ${texto}`}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
                        </button>
                      )}
                    </span>
                  ))}
                  {/* La casilla para sumarlas está en la caja del SAT (al tocar su chip); aquí solo se ve
                      que están incluidas, con su x para quitarlas. */}
                  {satRango && satSinRequisito && (
                    <span className="resultados-respuesta resultados-respuesta-activa">
                      <span className="resultados-respuesta-editar resultados-sat-sin-texto">Con las que no piden el SAT</span>
                      <button type="button" className="resultados-respuesta-quitar" onClick={() => setSatSinRequisito(false)} aria-label="Quitar las que no piden el SAT">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
                      </button>
                    </span>
                  )}
                  <button type="button" className={`resultados-mas-filtros${masFiltros ? ' resultados-mas-filtros-abierto' : ''}`}
                    aria-expanded={masFiltros} aria-controls="hoja-filtros" onClick={() => setMasFiltros(m => !m)}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
                    {masFiltros ? 'Ocultar filtros' : 'Más filtros'}
                    {!masFiltros && extrasActivos > 0 && <span className="contador numero">{extrasActivos}</span>}
                  </button>
                  {filtrosActivos.length > 0 && (
                    <button type="button" className="boton-limpiar boton-limpiar-enlace" onClick={limpiarFiltros}
                      title={`Quita: ${filtrosActivos.join(', ')}`}>Quitar filtros</button>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="banda banda-blanco resultados-cuerpo" aria-label="Resultados">
            <div className={`in cuerpo${masFiltros ? '' : ' cuerpo-sin-hoja'}`}>
              {masFiltros && <div id="hoja-filtros" className="hoja-envoltorio"><Filtros
                estadoSeleccionado={estadoSeleccionado}
                // Elegir un estado en el panel reemplaza a los varios que vengan de los pasos.
                setEstadoSeleccionado={v => { setEstadosVarios([]); setEstadosExcluidos([]); setEstadoSeleccionado(v); }}
                ciudadSeleccionada={ciudadSeleccionada} setCiudadSeleccionada={setCiudadSeleccionada}
                estadosUnicos={estadosUnicos} ciudadesUnicas={ciudadesUnicas}
                puntajeMath={puntajeMath} setPuntajeMath={setPuntajeMath}
                puntajeLectura={puntajeLectura} setPuntajeLectura={setPuntajeLectura}
                puntajeSoloTotal={puntajeSoloTotal} setPuntajeSoloTotal={setPuntajeSoloTotal}
                puntajeTotal={puntajeTotal} politicasSAT={politicasSAT} setPoliticasSAT={setPoliticasSAT}
                tiposUniversidad={tiposUniversidad} setTiposUniversidad={setTiposUniversidad}
                precioMaximo={precioMaximo} setPrecioMaximo={setPrecioMaximo}
                nombresEstados={NOMBRES_ESTADOS}
                filtrosActivos={filtrosActivos} onLimpiar={limpiarFiltros}
                conteoPolitica={conteoPolitica}
                // El SAT ya está en los chips de arriba (y en su paso): aquí no se repite.
                conPuntaje={false}
                variosEstados={estadosVarios.length > 1 ? `${estadosVarios.length} estados: ${estadosVarios.map(st => NOMBRES_ESTADOS[st] ?? st).join(', ')}` : null}
                siempreAbierta
              /></div>}
              <main className="columna-principal">
                <div ref={listaRef} className="lista-ancla">
                <ListaUniversidades
                  universidadesFiltradas={universidadesFiltradas} universidadesOrdenadas={universidadesOrdenadas}
                  faltantesPorId={faltantesPorId}
                  muyPorEncima={muyPorEncima} onVerMuyPorEncima={verMuyPorEncima}
                  // Si quitó las carreras, el orden por su salario ya no existe: se ve el de por defecto.
                  ordenarPor={ordenarPor === ORDEN_SALARIO_CARRERA && filtros.carreras.length === 0 ? 'ninguno' : ordenarPor} setOrdenarPor={setOrdenarPor}
                  ordenDireccion={ordenDireccion} setOrdenDireccion={setOrdenDireccion}
                  onSeleccionar={seleccionarUniversidad}
                  guardadas={miLista.guardadas} onAlternarGuardada={miLista.alternar}
                  puntajeSAT={filtros.sat}
                  busqueda={busquedaNombre} onBorrarBusqueda={() => setBusquedaNombre('')}
                  carrera={filtros.carreras.length > 0 && conDatoCarrera != null
                    ? {
                        // Con una sola, su nombre; con varias, la fila muestra la mejor pagada de ellas.
                        etiqueta: listaCarrerasElegidas.length === 1 ? listaCarrerasElegidas[0] : 'tu carrera mejor pagada',
                        nombreCompleto: listaCarrerasElegidas.join(', '),
                        salario: salarioCarrera,
                      } : null}
                  ocultasPorCiudadania={ocultasPorCiudadania} onCambiarPerfil={() => editarPaso(5)}
                />
                </div>
              </main>
            </div>
          </section>

          {/* Vive siempre en la página (vacío): así el lector de pantalla lo anuncia al cambiar. */}
          <div className="aviso-lista-zona aviso-filtros" role="status" aria-live="polite">
            {filtrosAntesVisible && (
              <div className={`aviso-lista${avisoFiltrosSaliendo ? ' aviso-lista-saliendo' : ''}`}>
                <span>Quitaste tus filtros.</span>
                <button type="button" className="aviso-lista-deshacer" onClick={deshacerLimpiar}>Deshacer</button>
                <button type="button" className="aviso-lista-cerrar" onClick={() => setFiltrosAntes(null)} aria-label="Cerrar aviso">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Cambiar una respuesta sin salir de los resultados (se abre tocando su chip). */}
        {pasoEnBurbuja != null && (
          <PasoEnBurbuja {...respuestasPasos} paso={pasoEnBurbuja}
            encajan={universidadesFiltradas.length} onCerrar={cerrarPasoEnBurbuja} />
        )}
      </>
    );
  })();

  // El buscador de universidades va en la barra de arriba (fuera de #root: ver BarraEduca), en los
  // pasos y en los resultados. La ficha y Mi lista tienen su propio buscador.
  const huecoBuscador = typeof document !== 'undefined' ? document.getElementById(ID_BUSCADOR_BARRA) : null;
  // Mientras se ve el buscador grande de la portada, la barra no pone el suyo (vuelve al bajar).
  const conBuscadorArriba = !universidadSeleccionada && !viendoMiLista && !buscadorEnPortada;

  return (
    <>
      {vista}
      <AvisoFuentes />
      {huecoBuscador && conBuscadorArriba && createPortal(
        <Buscador
          busquedaNombre={busquedaNombre} setBusquedaNombre={setBusquedaNombre}
          mostrarSugerencias={mostrarSugerencias} setMostrarSugerencias={setMostrarSugerencias}
          sugerencias={sugerencias} sonAproximadas={resultadoBusqueda?.aproximado ?? false}
          onSeleccionar={seleccionarUniversidad}
          id="buscador-barra"
          etiqueta="¿Ya sabes a cuál quieres ir? Búscala" etiquetaOculta
          placeholder="¿Ya sabes a cuál quieres ir? Búscala"
          compacto
          conservarTexto
        />,
        huecoBuscador,
      )}
    </>
  );
}
