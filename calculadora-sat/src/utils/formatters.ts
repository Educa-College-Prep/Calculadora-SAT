// $0 es un dato real (las academias militares no cobran matrícula ni alojamiento): solo null es
// "sin dato". Antes el 0 contaba como vacío y la ficha mostraba "Sin dato" o la palabra "null".
export const formatDinero = (valor: number | null | undefined): string | null =>
  valor != null ? `$${valor.toLocaleString()}` : null;

export const formatPorcentaje = (valor: number | null | undefined): string | null =>
  valor != null ? `${(valor * 100).toFixed(1)}%` : null;

/**
 * Política del SAT (ADMCON7) con las mismas palabras del filtro "¿Piden el SAT?", para que la
 * lista, la ficha y Mi lista digan lo mismo. null si no se sabe.
 */
export const formatPoliticaSAT = (politica: string | null | undefined): string | null => {
  if (politica === 'Requerido') return 'Obligatorio';
  if (politica === 'Considerado pero no requerido') return 'Opcional';
  if (politica === 'Ni requerido ni recomendado') return 'No lo toman en cuenta';
  if (politica === 'Recomendado') return 'Recomendado';
  return null;
};

/** La política del SAT como chip de la lista: "SAT obligatorio", "SAT opcional"… */
export const chipPoliticaSAT = (politica: string | null | undefined): string | null => {
  if (politica === 'Ni requerido ni recomendado') return 'No toman en cuenta el SAT';
  const texto = formatPoliticaSAT(politica);
  return texto ? `SAT ${texto.toLowerCase()}` : null;
};

/**
 * Para campos que vienen como CONTEO CRUDO en vez de fracción (ej. GT_THRESHOLD_1YR/5YR),
 * calcula el porcentaje real dividiendo el numerador (personas que cumplen la condición)
 * entre el denominador (tamaño total del cohorte).
 *
 * Devuelve null si falta cualquiera de los dos valores o si el cohorte es 0
 * (para evitar división entre cero o "Infinity%").
 */
/**
 * Igual que formatPorcentajeDesdeConteo, pero devuelve el número crudo (0-100)
 * en vez de un string formateado. Útil para pasarle datos a un gráfico.
 */
export const calcularPorcentajeDesdeConteo = (
  numerador: number | null | undefined,
  denominador: number | null | undefined
): number | null => {
  if (numerador == null || denominador == null || denominador === 0) return null;
  return (numerador / denominador) * 100;
};

export const formatPorcentajeDesdeConteo = (
  numerador: number | null | undefined,
  denominador: number | null | undefined
): string | null => {
  const pct = calcularPorcentajeDesdeConteo(numerador, denominador);
  return pct == null ? null : `${pct.toFixed(1)}%`;
};
/**
 * Nombres elegidos para mostrar en poco espacio: hasta 3 con "o" ("Biología o Psicología"); con
 * más, los 3 primeros y cuántos quedan ("Biología, Psicología, Enfermería y 8 más"). Una lista de
 * 11 carreras completa no cabía en la píldora de los resultados ni en la columna de la lista.
 */
export function resumirNombres(nombres: string[], maximo = 3): string {
  if (nombres.length <= maximo) return nombres.join(' o ');
  return `${nombres.slice(0, maximo).join(', ')} y ${nombres.length - maximo} más`;
}
