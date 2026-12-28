import { useState } from 'react';
import type { Universidad } from '../types';
import { formatDinero } from '../utils/formatters';
import { calcularCostoVida } from '../utils/costos';
import { glosarioCampos } from '../utils/glosarioCampos';
import { InfoTooltip } from './InfoTooltip';
import { CostoVida } from './CostoVida';
import { MiniBarChart } from './MiniBarChart';
import { Pestanas } from './Pestanas';
import { useFuentesDatos } from '../utils/fuentesDatos';
import { usePerfil, esInternacional, pagaComoDelEstado } from '../utils/perfil';
import { NOMBRES_ESTADOS } from '../utils/estados';

type PerfilId = 'in' | 'out' | 'us' | 'intl';

interface Perfil {
  id: PerfilId;
  label: string;
  matricula: number | null;
  /** Costo después de becas, dato real (solo residentes del estado / EE.UU.). */
  netoReal: number | null;
  /** Precio neto por ingreso familiar, dato real; mismo caso que netoReal. */
  netoPorIngreso: { label: string; valor: number }[];
  /** Aclaración de qué recibe este perfil. */
  nota: string | null;
}

function porIngreso(uni: Universidad, suf: 'PUB' | 'PRIV') {
  return [
    { label: 'Hasta $30k', valor: suf === 'PUB' ? uni.NPT41_PUB : uni.NPT41_PRIV },
    { label: '$48k–$75k', valor: suf === 'PUB' ? uni.NPT43_PUB : uni.NPT43_PRIV },
    { label: 'Más de $110k', valor: suf === 'PUB' ? uni.NPT45_PUB : uni.NPT45_PRIV },
  ].filter((d): d is { label: string; valor: number } => d.valor != null);
}

/**
 * Costos y financiamiento por perfil de estudiante, en pestañas.
 * El gobierno de EE.UU. solo publica el "después de becas" para residentes del estado
 * (públicas) o para todos (privadas). Para otros estados e internacionales ese dato no
 * existe: se muestra el costo total sin becas y una nota.
 * Se abre en el perfil que el estudiante eligió (en Mi lista): sin ciudadanía ni
 * green card, "Internacional"; con una de las dos, el de su estado si vive en el de la universidad.
 */
export function CostosFinanciamiento({ uni }: { uni: Universidad }) {
  const cv = calcularCostoVida(uni);
  const anios = useFuentesDatos();
  const anioCostos = anios?.scorecard.anios.matricula_y_costo_de_vida;
  const anioNeto = anios?.scorecard.anios.precio_neto;
  const matIn = uni.TUITIONFEE_IN ?? null;
  const matOut = uni.TUITIONFEE_OUT ?? null;
  const matUS = matOut ?? matIn; // privadas/sin distinción: la matrícula que haya
  const hayDistincionEstado = matIn != null && matOut != null && matIn !== matOut;

  const notaIntl = 'Los internacionales no reciben ayuda del gobierno de EE.UU. Algunas universidades dan becas a extranjeros: consúltalo con su oficina de ayuda financiera.';

  // Con el nombre del estado ("Residente de California"): así se entiende de qué estado hay que ser.
  const residenteDe = uni.STABBR && NOMBRES_ESTADOS[uni.STABBR] ? `Residente de ${NOMBRES_ESTADOS[uni.STABBR]}` : 'Residente del estado';

  const perfiles: Perfil[] = hayDistincionEstado
    ? [
        { id: 'in', label: residenteDe, matricula: matIn, netoReal: uni.NPT4_PUB ?? null, netoPorIngreso: porIngreso(uni, 'PUB'), nota: null },
        { id: 'out', label: 'Otro estado (EE.UU.)', matricula: matOut, netoReal: null, netoPorIngreso: [], nota: 'Los alumnos de otros estados pagan la matrícula más alta y no reciben becas estatales.' },
        { id: 'intl', label: 'Internacional', matricula: matOut, netoReal: null, netoPorIngreso: [], nota: null },
      ]
    : [
        { id: 'us', label: 'EE.UU.', matricula: matUS, netoReal: uni.NPT4_PRIV ?? uni.NPT4_PUB ?? null, netoPorIngreso: porIngreso(uni, 'PRIV').length ? porIngreso(uni, 'PRIV') : porIngreso(uni, 'PUB'), nota: null },
        { id: 'intl', label: 'Internacional', matricula: matUS, netoReal: null, netoPorIngreso: [], nota: null },
      ];

  const [perfilElegido] = usePerfil();
  const [activo, setActivo] = useState<PerfilId>(() => {
    if (esInternacional(perfilElegido)) return 'intl';
    if (!hayDistincionEstado) return 'us';
    return pagaComoDelEstado(uni, perfilElegido) ? 'in' : 'out';
  });
  const p = perfiles.find((x) => x.id === activo) ?? perfiles[0];

  const total = p.matricula != null && cv != null ? p.matricula + cv.valor : null;

  return (
    <div>
      <p className="ficha-intro">Elige cómo postularías: los dos cuadros cambian según tu perfil.</p>
      <Pestanas
        etiqueta="Perfil de estudiante"
        idBase="costos"
        activa={p.id}
        onCambio={setActivo}
        opciones={perfiles.map((x) => ({ id: x.id, label: x.label }))}
      />

      <div id="costos-panel" role="tabpanel" aria-labelledby={`costos-tab-${p.id}`} className="costos-grillas">

        {/* Cuadrícula 1: el precio de lista del año */}
        <div className="costos-columna">
          <h3 className="subtitulo">Lo que cuesta al año</h3>
          {p.matricula != null && (
            <div className="dato-fila">
              <span>Matrícula</span>
              <span className="numero"><strong>{formatDinero(p.matricula)}</strong></span>
            </div>
          )}
          <CostoVida uni={uni} />
          {total != null && (
            <div className="dato-fila costo-total">
              <span className="con-ayuda">Costo total anual
                <InfoTooltip sobre="Costo total anual" texto={glosarioCampos.COSTO_TOTAL_ANUAL} />
              </span>
              <span className="numero">{cv?.estimado && '~'}{formatDinero(total)}</span>
            </div>
          )}
          <p className="fuente">{anioCostos && `Año ${anioCostos}. `}Fuente: College Scorecard</p>
        </div>

        {/* Cuadrícula 2: lo que pagarías. Solo el precio neto oficial, y solo en los perfiles que
            ese dato representa (residentes del estado en públicas; alumnos de EE.UU. en privadas).
            La beca promedio de la universidad (IPEDS) se quitó: no distingue a los internacionales
            ni a los de otro estado, así que restarla daba una cifra que no se les aplica. */}
        <div className="costos-columna costos-pagarias">
          <div>
            <h3 className="subtitulo">Lo que pagarías</h3>
            {p.netoReal != null ? (
              <div className="cifra-destacada">
                <span className="cifra-destacada-valor numero">{formatDinero(p.netoReal)}</span>
                <span className="cifra-destacada-texto">
                  al año en promedio, después de becas y ayudas
                  <InfoTooltip sobre="el precio neto" texto={glosarioCampos.NPT4_PUB} />
                </span>
                {/* Igual que la fuente del otro cuadro: con otras palabras parecía otra fuente. */}
                <p className="fuente">{anioNeto && `Año ${anioNeto}. `}Fuente: College Scorecard</p>
              </div>
            ) : p.id === 'out' || p.id === 'intl' ? (
              <>
                <p className="ayuda">El gobierno de EE.UU. no publica un precio después de becas para este perfil.</p>
                {/* Texto normal y no aviso: no es una advertencia, simplemente no reciben esa ayuda. */}
                {p.id === 'intl' && <p className="ayuda">{notaIntl}</p>}
              </>
            ) : (
              <p className="ayuda">No hay un costo después de becas publicado para esta universidad.</p>
            )}
          </div>

          {p.nota && <p className="nota-alerta costos-nota">{p.nota}</p>}

          {/* Precio neto por ingreso: solo donde hay dato real */}
          {p.netoPorIngreso.length > 0 && (
            <div className="ficha-bloque">
              <p className="con-ayuda"><strong>Precio neto según ingreso familiar</strong>
                <InfoTooltip sobre="Precio neto según ingreso familiar" texto={glosarioCampos.NPT_INGRESO} />
              </p>
              <MiniBarChart datos={p.netoPorIngreso} color="#2a3f8f" formato="dinero" pisoCero />
              {/* Mismo año que el precio neto promedio (NPT41–45 y NPT4 vienen del mismo ciclo de IPEDS). */}
              <p className="fuente">{anioNeto && `Año ${anioNeto}. `}Fuente: College Scorecard</p>
            </div>
          )}

          {/* La calculadora de la universidad va debajo, en el bloque amarillo de la banda
              Costos (components/DetalleUniversidad). */}
        </div>
      </div>
    </div>
  );
}
