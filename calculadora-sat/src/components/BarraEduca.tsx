import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import logoEduca from '../assets/educa-logo.png';
import { useCantidadMiLista } from '../utils/useMiLista';

/** Página de contacto de Educa: la usan la barra y el cierre de la ficha. */
export const CONTACTO = 'https://educacollegeprep.com/pe/contactanos/';

/** Lo escucha App: vuelve a la vista principal sin recargar (se conservan los filtros). */
export const EVENTO_INICIO = 'college-finder:inicio';

/** Lo escucha App: abre Mi lista desde la estrella de la barra. */
export const EVENTO_MI_LISTA = 'college-finder:mi-lista';

/**
 * Lo lanza App al cambiar de vista con pushState (que no dispara popstate): la barra esconde su
 * buscador desplegado en celular, por ejemplo al elegir una universidad.
 */
export const EVENTO_VISTA = 'college-finder:vista';

/** Id del hueco de la barra donde App pone el buscador de universidades (con un portal). */
export const ID_BUSCADOR_BARRA = 'barra-buscador';

/** Clic normal → se queda en la app. Con Cmd/Ctrl (nueva pestaña) se deja al navegador. */
function irAlInicio(e: MouseEvent<HTMLAnchorElement>) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  window.dispatchEvent(new Event(EVENTO_INICIO));
}

/**
 * Barra de Educa College Prep: logo, nombre de la herramienta, el buscador de universidades (para
 * quien ya sabe a cuál quiere ir: antes ocupaba una franja entera en los pasos) y "Mi lista y
 * comparar", en el lugar del botón de "Contáctanos" (que pasó al pie). Queda fija arriba al bajar.
 * Va fuera de #root (ver main.tsx) para ocupar todo el ancho; por eso el buscador lo pone App con
 * un portal en el hueco #barra-buscador (solo en los pasos y los resultados: la ficha tiene el suyo).
 */
export function BarraEduca() {
  const ref = useRef<HTMLElement>(null);
  const cantidad = useCantidadMiLista();

  // En celular el buscador no ocupa una fila fija (empujaba todo lo demás hacia abajo): es una
  // lupa al lado de "Mi lista" que lo despliega, y una x que lo vuelve a esconder. En escritorio
  // siempre está a la vista (el CSS ignora este estado).
  const [buscando, setBuscando] = useState(false);
  const abrirBuscador = () => {
    setBuscando(true);
    // Después del render que lo muestra: el teclado del celular sale solo.
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`#${ID_BUSCADOR_BARRA} input`)?.focus());
  };
  useEffect(() => {
    if (!buscando) return;
    const alEscape = (e: KeyboardEvent) => { if (e.key === 'Escape') setBuscando(false); };
    // Al elegir una universidad la página cambia (pushState o atrás): el buscador se vuelve a esconder.
    const alCambiarVista = () => setBuscando(false);
    document.addEventListener('keydown', alEscape);
    window.addEventListener('popstate', alCambiarVista);
    window.addEventListener(EVENTO_VISTA, alCambiarVista);
    return () => {
      document.removeEventListener('keydown', alEscape);
      window.removeEventListener('popstate', alCambiarVista);
      window.removeEventListener(EVENTO_VISTA, alCambiarVista);
    };
  }, [buscando]);

  // Su altura cambia según la pantalla: se publica para que lo que se desplaza hasta un
  // punto de la página (o se queda pegado arriba) no termine escondido debajo de la barra.
  useLayoutEffect(() => {
    const barra = ref.current;
    if (!barra) return;
    const publicar = () => document.documentElement.style.setProperty('--alto-barra', `${barra.offsetHeight}px`);
    publicar();
    const observador = new ResizeObserver(publicar);
    observador.observe(barra);
    return () => observador.disconnect();
  }, []);

  const inicio = import.meta.env.BASE_URL;
  return (
    <header ref={ref} className={`barra-educa${buscando ? ' barra-educa-buscando' : ''}`}>
      <div className="barra-educa-interior">
        <a className="barra-educa-marca" href={inicio} onClick={irAlInicio} aria-label="Educa College Finder: ir al inicio">
          <img src={logoEduca} alt="" width="210" height="40" />
        </a>
        <a className="barra-educa-producto" href={inicio} onClick={irAlInicio} tabIndex={-1} aria-hidden="true">
          US College Finder
        </a>
        <div id={ID_BUSCADOR_BARRA} className="barra-educa-buscador" />
        {/* Solo en celular (CSS): la lupa abre el buscador y, abierto, se vuelve una x que lo esconde. */}
        <button type="button" className="barra-educa-buscar" aria-expanded={buscando} aria-controls={ID_BUSCADOR_BARRA}
          aria-label={buscando ? 'Cerrar el buscador' : 'Buscar una universidad'}
          onClick={() => (buscando ? setBuscando(false) : abrirBuscador())}>
          {buscando
            ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
            : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>}
        </button>
        {/* La misma estrella que "Guardar" en cada universidad: es donde terminan las guardadas. En la
            ficha dice "Comparar Mi lista" (lo cambia el CSS según la vista): reemplaza al botón que
            iba sobre la foto y a la barra flotante de "Comparar". */}
        <button type="button" className="barra-educa-lista" onClick={() => window.dispatchEvent(new Event(EVENTO_MI_LISTA))}
          aria-label={`Mi lista y comparar: ${cantidad} ${cantidad === 1 ? 'universidad guardada' : 'universidades guardadas'}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8L12 3.2z" /></svg>
          <span className="barra-educa-lista-texto"><span className="barra-educa-lista-comparar">Comparar </span><span className="barra-educa-lista-nombre">Mi lista</span><span className="barra-educa-lista-largo"> y comparar</span></span>
          {/* La key reinicia la animación: como la barra siempre se ve, guardar se nota al instante. */}
          <span key={cantidad} className="contador numero">{cantidad}</span>
        </button>
      </div>
    </header>
  );
}
