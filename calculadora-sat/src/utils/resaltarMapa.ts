import type { Universidad } from '../types';

/**
 * Pasar por una fila de la lista la señala en el mapa. Va por fuera de React a propósito: si
 * pasara por el estado de App, mover el mouse volvería a pintar toda la portada.
 */
type Oyente = (uni: Universidad | null) => void;
const oyentes = new Set<Oyente>();

export function resaltarEnMapa(uni: Universidad | null) {
  oyentes.forEach(avisar => avisar(uni));
}

export function escucharResaltado(oyente: Oyente) {
  oyentes.add(oyente);
  return () => { oyentes.delete(oyente); };
}
