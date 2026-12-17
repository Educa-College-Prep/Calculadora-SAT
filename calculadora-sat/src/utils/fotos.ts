import { useEffect, useState } from 'react';
import type { Universidad } from '../types';

/**
 * Fotos de las universidades: public/fotos_universidades.json (lo genera
 * scripts/fotos_universidades.py). Son fotos libres de Wikimedia Commons; se muestran
 * siempre con su autor y licencia, como piden esas licencias.
 *
 * El archivo se pide recién cuando alguien abre una ficha, y una sola vez.
 */
export interface Foto {
  /** Nombre del archivo en Commons. */
  f: string;
  /** Autor (puede venir vacío). */
  a: string;
  /** Licencia corta: "CC BY-SA 4.0", "Public domain"... */
  l: string;
}

let fotos: Promise<Record<string, Foto>> | null = null;

function cargarFotos() {
  fotos ??= fetch(`${import.meta.env.BASE_URL}fotos_universidades.json`)
    .then(r => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return fotos;
}

/** Miniatura de Commons del ancho pedido (Commons la genera y la guarda en caché). */
export const urlFoto = (foto: Foto, ancho: number) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(foto.f)}?width=${ancho}`;

/**
 * Los tamaños de la foto grande de la ficha. Los usan la ficha y la precarga: si piden lo mismo,
 * el navegador elige el mismo archivo y la ficha lo encuentra ya descargado.
 */
export const srcSetFoto = (foto: Foto) => `${urlFoto(foto, 640)} 640w, ${urlFoto(foto, 1280)} 1280w, ${urlFoto(foto, 1920)} 1920w`;
export const SIZES_FOTO = '(max-width: 1320px) 100vw, 1280px';

/**
 * Pide la lista de fotos (una vez) sin esperar a que se abra una ficha. App la llama cuando se
 * ven los resultados y el navegador está libre: así, al tocar una universidad, ya se sabe cuál
 * es su foto y se gana un viaje.
 */
export function precargarListaFotos() {
  void cargarFotos();
}

const precargadas = new Set<string>();
/**
 * Empieza a bajar la foto de la ficha en cuanto el dedo toca la fila (o el mouse pasa encima),
 * antes de que se abra: para cuando la ficha se dibuja, la foto ya viene en camino. Solo la de
 * esa universidad: bajar todas por adelantado serían cientos de MB de datos del celular.
 */
export function precargarFoto(uni: Pick<Universidad, 'INSTNM' | 'CITY' | 'STABBR'>) {
  const clave = `${uni.INSTNM}|${uni.CITY}|${uni.STABBR}`;
  if (precargadas.has(clave)) return;
  precargadas.add(clave);
  void cargarFotos().then(todas => {
    const foto = todas[clave];
    if (!foto) return;
    const img = new Image();
    img.sizes = SIZES_FOTO;
    img.srcset = srcSetFoto(foto);
    img.src = urlFoto(foto, 1280);
  });
}

/** Página de la foto en Commons, con el detalle del autor y la licencia. */
export const paginaFoto = (foto: Foto) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(foto.f)}`;

/** undefined mientras carga; null si la universidad no tiene foto. */
export function useFoto(uni: Pick<Universidad, 'INSTNM' | 'CITY' | 'STABBR'>): Foto | null | undefined {
  const clave = `${uni.INSTNM}|${uni.CITY}|${uni.STABBR}`;
  const [resultado, setResultado] = useState<{ clave: string; foto: Foto | null } | null>(null);

  useEffect(() => {
    let vigente = true;
    cargarFotos().then(todas => { if (vigente) setResultado({ clave, foto: todas[clave] ?? null }); });
    return () => { vigente = false; };
  }, [clave]);

  return resultado?.clave === clave ? resultado.foto : undefined;
}
