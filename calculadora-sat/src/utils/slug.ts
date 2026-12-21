/**
 * Dirección de cada universidad: /pe/educa-college-finder/university-of-california-los-angeles/.
 * La usan la app (al abrir una ficha) y vite.config.ts (que al publicar genera una carpeta por
 * universidad, para que el link funcione abierto directo y cada página tenga su título).
 * Por eso no importa nada de React ni del navegador.
 */

interface ConNombre {
  UNITID?: number | null;
  INSTNM: string;
  STABBR?: string | null;
  CITY?: string | null;
}

/** "University of California-Los Angeles" → "university-of-california-los-angeles". */
export function slugTexto(texto: string): string {
  return texto
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // sin tildes
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '') // "Saint Mary's" → "saint-marys", no "saint-mary-s"
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Una dirección única por universidad (por UNITID). Primero solo el nombre; si dos se llaman
 * igual (hay varios "Union College"), se les agrega el estado; si aun así coinciden, la ciudad;
 * y como último recurso el UNITID. Depende de toda la lista: siempre se calcula con la base entera.
 */
export function slugsUniversidades(lista: ConNombre[]): Map<number, string> {
  const pasos: ((u: ConNombre) => string)[] = [
    u => slugTexto(u.INSTNM),
    u => slugTexto(`${u.INSTNM} ${u.STABBR ?? ''}`),
    u => slugTexto(`${u.INSTNM} ${u.STABBR ?? ''} ${u.CITY ?? ''}`),
    u => slugTexto(`${u.INSTNM} ${u.STABBR ?? ''} ${u.CITY ?? ''} ${u.UNITID ?? ''}`),
  ];
  const resultado = new Map<number, string>();
  let pendientes = lista.filter(u => u.UNITID != null);
  for (const [i, paso] of pasos.entries()) {
    const cuenta = new Map<string, number>();
    for (const u of pendientes) cuenta.set(paso(u), (cuenta.get(paso(u)) ?? 0) + 1);
    const ultimo = i === pasos.length - 1;
    pendientes = pendientes.filter(u => {
      const s = paso(u);
      if (cuenta.get(s) === 1 || ultimo) { resultado.set(u.UNITID!, s); return false; }
      return true;
    });
  }
  return resultado;
}
