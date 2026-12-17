import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

/**
 * ¿Se ve el elemento en pantalla? Descuenta la barra de Educa, que está fija arriba y lo
 * taparía: un botón escondido debajo de ella no cuenta como visible.
 */
export function useALaVista(ref: RefObject<HTMLElement | null>): boolean {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const elemento = ref.current;
    if (!elemento) return;
    const altoBarra = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--alto-barra')) || 0;
    const observador = new IntersectionObserver(
      ([entrada]) => setVisible(entrada.isIntersecting),
      { rootMargin: `-${altoBarra}px 0px 0px 0px` }
    );
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [ref]);

  return visible;
}
