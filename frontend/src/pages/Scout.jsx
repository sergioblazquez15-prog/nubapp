// Scout: análisis de vídeo (cortes de partidos, con marca de agua y
// descargas en segundo plano - ver utils/analisisVideoMotor.js) y
// jugadores destacados en equipos rivales (libreta compartida del
// cuerpo técnico - ver backend/src/routes/scout.js).
import { useState } from 'react';
import AnalisisVideo from './scout/AnalisisVideo';
import JugadoresRivales from './scout/JugadoresRivales';

function estiloPestana(activa) {
  return activa
    ? {}
    : { background: 'transparent', color: 'var(--color-texto)', border: '1px solid var(--color-borde)' };
}

export default function Scout() {
  const [pestana, setPestana] = useState('video');

  return (
    <div className="pantalla-scout">
      <div className="cabecera">
        <h1>🔎 Scout</h1>
      </div>

      <div className="barra-filtros" style={{ marginBottom: pestana === 'video' ? 0 : 20 }}>
        <button type="button" onClick={() => setPestana('video')} style={estiloPestana(pestana === 'video')}>
          🎥 Análisis de vídeo
        </button>
        <button type="button" onClick={() => setPestana('rivales')} style={estiloPestana(pestana === 'rivales')}>
          ⭐ Jugadores destacados en equipos rivales
        </button>
      </div>

      {pestana === 'video' && <AnalisisVideo />}
      {pestana === 'rivales' && <JugadoresRivales />}
    </div>
  );
}
