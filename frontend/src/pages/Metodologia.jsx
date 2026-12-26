// Planificación general: el calendario de conceptos por equipo (mes y
// semana) desde el que se programan las sesiones reales (ver
// pages/metodologia/Calendario.jsx), documentos de metodología (texto
// libre, ver pages/metodologia/Documentos.jsx) y plantillas de sesión
// para IMPRIMIR (ejercicios del banco + huecos en blanco para dibujar,
// ver pages/metodologia/CrearSesion.jsx — distinto del Diseño de sesión
// real, que se abre desde el Calendario o desde Sesiones). Mismo patrón
// de pestañas que Scout.jsx.
import { useState } from 'react';
import Calendario from './metodologia/Calendario';
import Documentos from './metodologia/Documentos';
import CrearSesion from './metodologia/CrearSesion';

function estiloPestana(activa) {
  return activa
    ? {}
    : { background: 'transparent', color: 'var(--color-texto)', border: '1px solid var(--color-borde)' };
}

export default function Metodologia() {
  const [pestana, setPestana] = useState('calendario');

  return (
    <div className="pantalla-metodologia-contenedor">
      <div className="barra-filtros" style={{ marginBottom: 20 }}>
        <button type="button" onClick={() => setPestana('calendario')} style={estiloPestana(pestana === 'calendario')}>
          📅 Calendario
        </button>
        <button type="button" onClick={() => setPestana('documentos')} style={estiloPestana(pestana === 'documentos')}>
          📚 Documentos
        </button>
        <button type="button" onClick={() => setPestana('sesion')} style={estiloPestana(pestana === 'sesion')}>
          🖨️ Plantillas para imprimir
        </button>
      </div>

      {pestana === 'calendario' && <Calendario />}
      {pestana === 'documentos' && <Documentos />}
      {pestana === 'sesion' && <CrearSesion />}
    </div>
  );
}
