import type { Universidad } from '../types';

/**
 * Universidades que solo admiten ciudadanos de EE. UU.: las cinco academias federales de servicio.
 * La green card no alcanza. (Reciben unos pocos cadetes extranjeros, pero enviados por acuerdo
 * entre gobiernos, no postulando como cualquier estudiante.) College Scorecard no trae este dato,
 * por eso va aquí, a mano: son pocas y no cambian. Por UNITID, que no cambia aunque cambie el nombre.
 */
const SOLO_CIUDADANOS = new Set([
  128328, // United States Air Force Academy
  130624, // United States Coast Guard Academy
  164155, // United States Naval Academy
  197027, // United States Merchant Marine Academy
  197036, // United States Military Academy (West Point)
]);

export const soloCiudadanos = (u: Pick<Universidad, 'UNITID'>) => u.UNITID != null && SOLO_CIUDADANOS.has(u.UNITID);
