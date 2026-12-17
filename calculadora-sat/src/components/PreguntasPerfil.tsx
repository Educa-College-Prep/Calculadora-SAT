import { useId } from 'react';
import type { Estatus, Perfil } from '../utils/perfil';
import { NOMBRES_ESTADOS } from '../utils/estados';
import { InfoTooltip } from './InfoTooltip';

/** Estados para elegir dónde vives, por nombre (sin los territorios chicos del Pacífico ni el grupo "Otras islas" del mapa). */
const ESTADOS = Object.entries(NOMBRES_ESTADOS)
  .filter(([sigla]) => !['AS', 'FM', 'GU', 'MH', 'MP', 'PW', 'IS'].includes(sigla))
  .sort((a, b) => a[1].localeCompare(b[1], 'es'));

const ESTATUS: { id: Estatus; texto: string }[] = [
  { id: 'ninguno', texto: 'No tengo' },
  { id: 'ciudadano', texto: 'Ciudadanía' },
  { id: 'residente', texto: 'Green card' },
];

const AYUDA_ESTATUS = 'Sin ciudadanía ni green card de EE. UU. postulas como estudiante internacional: la universidad tiene que poder darte el I-20, el documento para pedir la visa de estudiante, y no recibes ayuda del gobierno de EE. UU. Con ciudadanía o green card no necesitas visa. Las academias militares solo admiten ciudadanos.';
const AYUDA_VIVE = 'En las universidades públicas, la matrícula más barata (la del estado) es para quien vive en ese estado, en general desde hace al menos un año, no para quien tiene el pasaporte. Cada universidad decide quién cuenta como residente.';

/**
 * Las dos preguntas del perfil: "¿Tienes ciudadanía o green card de EE. UU.?" y "¿Dónde vives?".
 * Las usan el paso del presupuesto y Mi lista; cambian precios y qué universidades se muestran.
 */
export function PreguntasPerfil({ perfil, setPerfil }: { perfil: Perfil; setPerfil: (p: Perfil) => void }) {
  const id = useId();
  return (
    <div className="perfil-preguntas">
      <div className="perfil-pregunta">
        <span id={`${id}-estatus`} className="perfil-pregunta-titulo">
          ¿Tienes ciudadanía o green card de EE. UU.?
          <InfoTooltip sobre="ciudadanía o green card" texto={AYUDA_ESTATUS} />
        </span>
        <div className="segmento" role="radiogroup" aria-labelledby={`${id}-estatus`}>
          {ESTATUS.map(e => (
            <label key={e.id} className={perfil.estatus === e.id ? 'activo' : undefined}>
              <input type="radio" name={`${id}-estatus`} checked={perfil.estatus === e.id}
                onChange={() => setPerfil({ ...perfil, estatus: e.id })} />
              {e.texto}
            </label>
          ))}
        </div>
      </div>
      <div className="perfil-pregunta">
        <span id={`${id}-vive`} className="perfil-pregunta-titulo">
          ¿Dónde vives?
          <InfoTooltip sobre="dónde vives" texto={AYUDA_VIVE} />
        </span>
        <div className="perfil-vive">
          <div className="segmento" role="radiogroup" aria-labelledby={`${id}-vive`}>
            <label className={!perfil.viveEnEEUU ? 'activo' : undefined}>
              <input type="radio" name={`${id}-vive`} checked={!perfil.viveEnEEUU}
                onChange={() => setPerfil({ ...perfil, viveEnEEUU: false })} />
              Fuera de EE. UU.
            </label>
            <label className={perfil.viveEnEEUU ? 'activo' : undefined}>
              <input type="radio" name={`${id}-vive`} checked={perfil.viveEnEEUU}
                onChange={() => setPerfil({ ...perfil, viveEnEEUU: true })} />
              En EE. UU.
            </label>
          </div>
          {perfil.viveEnEEUU && (
            <span className="perfil-estado">
              <label htmlFor={`${id}-estado`} className="visualmente-oculto">Estado donde vives</label>
              <select id={`${id}-estado`} value={perfil.estado ?? ''} onChange={e => setPerfil({ ...perfil, estado: e.target.value || null })}>
                <option value="">Elige tu estado</option>
                {ESTADOS.map(([sigla, nombre]) => <option key={sigla} value={sigla}>{nombre}</option>)}
              </select>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
