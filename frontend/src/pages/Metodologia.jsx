// Planificación general: documentos de metodología (texto libre, ver
// pages/metodologia/Documentos.jsx) y creación de sesiones imprimibles
// (plantillas con ejercicios del banco + huecos en blanco para dibujar,
// ver pages/metodologia/CrearSesion.jsx). Mismo patrón de pestañas que
// Scout.jsx.
import { useState } from 'react';
import Documentos from './metodologia/Documentos';
import CrearSesion from './metodologia/CrearSesion';

function estiloPestana(activa) {
  return activa
    ? {}
    : { background: 'transparent', color: 'var(--color-texto)', border: '1px solid var(--color-borde)' };
}

export default function Metodologia() {
  const [pestana, setPestana] = useState('documentos');

  return (
    <div className="pantalla-metodologia-contenedor">
      <div className="barra-filtros" style={{ marginBottom: 20 }}>
        <button type="button" onClick={() => setPestana('documentos')} style={estiloPestana(pestana === 'documentos')}>
          📚 Documentos
        </button>
        <button type="button" onClick={() => setPestana('sesion')} style={estiloPestana(pestana === 'sesion')}>
          🗒️ Crear sesión
        </button>
      </div>

      {pestana === 'documentos' && <Documentos />}
      {pestana === 'sesion' && <CrearSesion />}
    </div>
  );
}
