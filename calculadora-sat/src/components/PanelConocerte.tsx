import { useState } from 'react';
import type { TipoControl } from '../utils/tipoControl';
import { usePerfil } from '../utils/perfil';
import { InputTotalSAT } from './Filtros';
import { InfoTooltip } from './InfoTooltip';

interface Props {
  estado: string;
  setEstado: (v: string) => void;
  ciudad: string;
  setCiudad: (v: string) => void;
  estados: string[];
  ciudades: string[];
  nombresEstados: Record<string, string>;
  precioMaximo: number;
  setPrecioMaximo: (v: number) => void;
  precioTope: number;
  tipos: TipoControl[];
  setTipos: (v: TipoControl[]) => void;
  exigirSAT: string;
  setExigirSAT: (v: string) => void;
  puntajeTotal: number;
  setSoloTotal: (v: number) => void;
  onEscribirTotal: () => void;
  filtrosActivos: string[];
  onLimpiar: () => void;
}

const PRESUPUESTOS = [20000, 40000, 60000, 80000];
const dinero = (n: number) => `$${n.toLocaleString('en-US')}`;

/**
 * "Cuéntanos de ti": lo primero de la portada. El SAT es un dato más, y opcional: se puede
 * explorar por presupuesto, lugar o tipo sin haberlo rendido. Son preguntas y no un asistente
 * de varios pasos porque cada respuesta cambia los resultados al instante, justo debajo.
 */
export function PanelConocerte({ estado, setEstado, ciudad, setCiudad, estados, ciudades, nombresEstados, precioMaximo, setPrecioMaximo, precioTope, tipos, setTipos, exigirSAT, setExigirSAT, puntajeTotal, setSoloTotal, onEscribirTotal, filtrosActivos, onLimpiar }: Props) {
  const [perfil, setPerfil] = usePerfil();
  const [conMas, setConMas] = useState(false);
  const tipo = tipos.length === 1 ? tipos[0] : 'todas';
  // Un enlace puede traer un monto que no está entre las opciones: se muestra igual.
  const presupuestos = precioMaximo < precioTope && !PRESUPUESTOS.includes(precioMaximo)
    ? [...PRESUPUESTOS, precioMaximo].sort((a, b) => a - b) : PRESUPUESTOS;
  const otrosActivos = (exigirSAT !== 'todos' ? 1 : 0) + (ciudad !== 'todas' ? 1 : 0);

  return (
    <section className="conocerte" aria-labelledby="conocerte-titulo">
      <div className="conocerte-cabecera">
        <h2 id="conocerte-titulo" className="titulo-seccion">Cuéntanos de ti</h2>
        {filtrosActivos.length > 0 && (
          <button type="button" className="boton-limpiar boton-limpiar-enlace" onClick={onLimpiar}
            title={`Quita: ${filtrosActivos.join(', ')}`}>Empezar de nuevo</button>
        )}
      </div>

      <div className="conocerte-campos">
        <label className="campo">
          <span className="campo-etiqueta">Postulas desde</span>
          <select value={perfil.tipo} onChange={e => setPerfil(e.target.value === 'eeuu' ? { tipo: 'eeuu', estado: null } : { tipo: 'internacional' })}>
            <option value="internacional">Otro país</option>
            <option value="eeuu">EE. UU.</option>
          </select>
        </label>

        <label className="campo">
          <span className="campo-etiqueta">Presupuesto al año<InfoTooltip sobre="Presupuesto al año" texto="Matrícula y costo de vida, antes de becas. Usa la matrícula de fuera del estado." /></span>
          <select value={precioMaximo >= precioTope ? 'sin' : String(precioMaximo)}
            onChange={e => setPrecioMaximo(e.target.value === 'sin' ? precioTope : Number(e.target.value))}>
            <option value="sin">Sin límite</option>
            {presupuestos.map(p => <option key={p} value={p}>Hasta {dinero(p)}</option>)}
          </select>
        </label>

        <label className="campo">
          <span className="campo-etiqueta">Dónde estudiar</span>
          <select value={estado} onChange={e => { setEstado(e.target.value); setCiudad('todas'); }}>
            <option value="todos">Cualquier lugar</option>
            {estados.map(st => <option key={st} value={st}>{nombresEstados[st] ?? st}</option>)}
          </select>
        </label>

        <label className="campo">
          <span className="campo-etiqueta">Tipo</span>
          <select value={tipo} onChange={e => setTipos(e.target.value === 'todas' ? [] : [e.target.value as TipoControl])}>
            <option value="todas">Todas</option>
            <option value="publica">Públicas</option>
            <option value="privada">Privadas</option>
          </select>
        </label>

        <div className="campo conocerte-sat">
          <span className="campo-etiqueta">
            Tu SAT, si ya lo tienes
            <InfoTooltip sobre="Tu SAT" texto="Es opcional. Si lo escribes, te mostramos tu probabilidad en cada universidad comparándolo con el de sus admitidos." />
          </span>
          <InputTotalSAT enVivo id="sat-total" etiqueta="Tu SAT" total={puntajeTotal} setSoloTotal={setSoloTotal} onEscribir={onEscribirTotal} />
        </div>
      </div>

      <button type="button" className="conocerte-mas" aria-expanded={conMas} onClick={() => setConMas(!conMas)}>
        {conMas ? 'Menos filtros' : `Más filtros${otrosActivos > 0 ? ` (${otrosActivos})` : ''}`}
      </button>
      {conMas && (
        <div className="conocerte-campos conocerte-extra">
          <label className="campo">
            <span className="campo-etiqueta">Ciudad</span>
            <select value={ciudad} onChange={e => setCiudad(e.target.value)} disabled={estado === 'todos'}>
              <option value="todas">{estado === 'todos' ? 'Elige un estado primero' : 'Todas las ciudades'}</option>
              {ciudades.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="campo">
            <span className="campo-etiqueta">¿Piden el SAT?</span>
            <select value={exigirSAT} onChange={e => setExigirSAT(e.target.value)}>
              <option value="todos">Todas</option>
              <option value="requerido">Obligatorio</option>
              <option value="opcional">Opcional</option>
              <option value="no-considera">No lo toman en cuenta</option>
            </select>
          </label>
        </div>
      )}
    </section>
  );
}
