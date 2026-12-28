import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

/** Atajos de "Prueba con": nombres que el buscador reconoce (alias de utils/aliases incluidos). */
const EJEMPLOS = ['MIT', 'Stanford', 'UCLA', 'University of Michigan'];

interface Props {
  /** Cuántas universidades hay en la base (todas: el buscador las encuentra a todas). */
  total: number;
  /** El buscador grande (el mismo componente que el de la barra, con su estado en App). */
  children: ReactNode;
  /** Escribe un ejemplo en el buscador y abre sus sugerencias. */
  onProbar: (nombre: string) => void;
  /**
   * Avisa si el buscador grande se ve en pantalla. Mientras se ve, la barra de arriba esconde el
   * suyo: dos buscadores con el mismo texto a la vez confunden, y comparten las sugerencias.
   */
  onBuscadorVisible: (visible: boolean) => void;
}

/**
 * Portada de la vista principal: foto de un campus a todo el ancho, qué hace la herramienta y el
 * buscador como elemento principal (como Google al abrirlo). No ocupa toda la pantalla a propósito:
 * debajo se asoman los resultados, para que se entienda que hay más al bajar.
 * La foto es la del banner de educacollegeprep.com/pe/ (campus de UC Berkeley).
 */
export function PortadaInicio({ total, children, onProbar, onBuscadorVisible }: Props) {
  const buscadorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const caja = buscadorRef.current;
    if (!caja) return;
    // La barra fija tapa la parte de arriba de la pantalla: el buscador cuenta como "a la vista"
    // solo si asoma por debajo de ella.
    const alto = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--alto-barra'), 10) || 0;
    const observador = new IntersectionObserver(
      ([entrada]) => onBuscadorVisible(entrada.isIntersecting),
      { rootMargin: `-${alto}px 0px 0px 0px` },
    );
    observador.observe(caja);
    // Al salir de la vista principal (ficha, Mi lista) la barra vuelve a tener su buscador.
    return () => { observador.disconnect(); onBuscadorVisible(false); };
  }, [onBuscadorVisible]);

  const verResultados = () => {
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('resultados-inicio')?.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth' });
  };

  return (
    <section className="portada-inicio" aria-labelledby="portada-inicio-titulo">
      <div className="portada-inicio-in">
        <p className="portada-inicio-sello">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
          <span className="portada-inicio-sello-largo">Con datos oficiales del gobierno de EE. UU., en español</span>
          <span className="portada-inicio-sello-corto">Datos oficiales de EE. UU., en español</span>
        </p>
        <h1 id="portada-inicio-titulo" className="portada-inicio-titulo">Encuentra tu universidad en Estados Unidos</h1>
        <p className="portada-inicio-texto">
          {/* Mientras baja la base, sin cifra (no "entre 0 universidades"). */}
          {total > 0 ? `Busca entre ${total.toLocaleString('en-US')} universidades.` : 'Busca una universidad.'} Compara cuánto cuestan, qué tan difícil es
          entrar y qué puntaje SAT piden, y guarda tus favoritas para compararlas.
        </p>
        <div ref={buscadorRef} className="portada-inicio-buscador">{children}</div>
        <div className="portada-inicio-ejemplos">
          <span>Prueba con:</span>
          {EJEMPLOS.map(nombre => (
            <button key={nombre} type="button" className="portada-inicio-ejemplo" onClick={() => onProbar(nombre)}>{nombre}</button>
          ))}
        </div>
      </div>
      <button type="button" className="portada-inicio-bajar" onClick={verResultados}>
        O mira todas, más abajo
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    </section>
  );
}
