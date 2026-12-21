/**
 * Marca de las academias militares: solo admiten ciudadanos de EE. UU. (la green card no alcanza).
 * Se muestra siempre que aparecen (resultados, ficha y Mi lista); a quien no tiene ciudadanía ni
 * green card ya no le aparecen en los resultados.
 */
export function MarcaSoloCiudadanos() {
  return (
    <span className="marca marca-aviso" title="Las academias militares solo admiten ciudadanos de EE. UU.: la green card no alcanza.">
      Solo admiten ciudadanos de EE. UU.
    </span>
  );
}
