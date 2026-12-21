import { useId } from 'react';
import type { Perfil } from '../utils/perfil';
import { NOMBRES_ESTADOS } from '../utils/estados';
import { InfoTooltip } from './InfoTooltip';

/** Estados para elegir dónde vives, por nombre (sin los territorios chicos del Pacífico ni el grupo "Otras islas" del mapa). */
const ESTADOS = Object.entries(NOMBRES_ESTADOS)
  .filter(([sigla]) => !['AS', 'FM', 'GU', 'MH', 'MP', 'PW', 'IS'].includes(sigla))
  .sort((a, b) => a[1].localeCompare(b[1], 'es'));

const AYUDA_ESTATUS = 'Sin ciudadanía ni green card de EE. UU. postulas como estudiante internacional: la universidad tiene que poder darte el I-20, el documento para pedir la visa de estudiante, y no recibes ayuda del gobierno de EE. UU. Con ciudadanía o green card no necesitas visa. Las academias militares solo admiten ciudadanos: la green card no alcanza.';
const AYUDA_VIVE = 'En las universidades públicas, la matrícula más barata (la del estado) es para quien vive en ese estado, en general desde hace al menos un año, no para quien tiene el pasaporte. Cada universidad decide quién cuenta como residente.';

/**
 * El perfil en una sola pregunta de dos respuestas: "¿Tienes ciudadanía o green card de EE. UU.?".
 * Con "Sí tengo" aparece dónde vive (fuera de EE. UU. o su estado), que decide la matrícula de las
 * públicas. Antes eran dos preguntas que se cruzaban (tres estatus × dónde vive) y costaba entender
 * qué combinación elegir; ciudadanía y green card cambian lo mismo salvo las academias militares,
 * que se muestran con la marca "Solo admiten ciudadanos" (data/soloCiudadanos).
 * La usan el paso del presupuesto y Mi lista; cambia precios y qué universidades se muestran.
 */
export function PreguntasPerfil({ perfil, setPerfil }: { perfil: Perfil; setPerfil: (p: Perfil) => void }) {
  const id = useId();
  const tiene = perfil.estatus !== 'ninguno';
  // "" = fuera de EE. UU. Si dijo que vive en EE. UU. sin elegir estado, cuenta como fuera: sin
  // estado no hay matrícula del estado que mostrar.
  const dondeVive = perfil.viveEnEEUU && perfil.estado ? perfil.estado : '';
  return (
    <div className="perfil-preguntas">
      <div className="perfil-pregunta perfil-pregunta-estatus">
        <span id={`${id}-estatus`} className="perfil-pregunta-titulo">
          ¿Tienes ciudadanía o green card de EE. UU.?
          <InfoTooltip sobre="ciudadanía o green card" texto={AYUDA_ESTATUS} />
        </span>
        <div className="segmento" role="radiogroup" aria-labelledby={`${id}-estatus`}>
          <label className={!tiene ? 'activo' : undefined}>
            <input type="radio" name={`${id}-estatus`} checked={!tiene}
              onChange={() => setPerfil({ ...perfil, estatus: 'ninguno' })} />
            No tengo
          </label>
          <label className={tiene ? 'activo' : undefined}>
            <input type="radio" name={`${id}-estatus`} checked={tiene}
              onChange={() => setPerfil({ ...perfil, estatus: 'ciudadano' })} />
            Sí tengo
          </label>
        </div>
      </div>
      {tiene && (
        <div className="perfil-pregunta perfil-pregunta-vive">
          <label htmlFor={`${id}-vive`} className="perfil-pregunta-titulo">
            ¿Dónde vives?
            <InfoTooltip sobre="dónde vives" texto={AYUDA_VIVE} />
          </label>
          <span className="perfil-estado">
            <select id={`${id}-vive`} value={dondeVive}
              onChange={e => setPerfil({ ...perfil, viveEnEEUU: e.target.value !== '', estado: e.target.value || null })}>
              <option value="">Fuera de EE. UU.</option>
              {ESTADOS.map(([sigla, nombre]) => <option key={sigla} value={sigla}>{nombre}</option>)}
            </select>
          </span>
        </div>
      )}
    </div>
  );
}
