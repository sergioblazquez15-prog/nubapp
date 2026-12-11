// Campo de fútbol en blanco y negro, solo líneas, pensado para IMPRIMIR
// dentro de una plantilla de sesión (ver pages/metodologia/CrearSesion.jsx)
// y que el entrenador dibuje encima a mano (jugadas, desplazamientos,
// rondos...). Proporciones reales de un campo de 105x68m, a escala x10.
// Sin colores ni relleno — todo trazo negro fino, para que se vea bien
// en una impresora en blanco y negro y deje sitio para dibujar encima.
export default function CampoFutbolBlanco({ className = '', alto = 300 }) {
  const trazo = { stroke: '#000', strokeWidth: 3, fill: 'none' };
  return (
    <svg
      className={`campo-futbol-blanco ${className}`}
      viewBox="0 0 1050 680"
      style={{ width: '100%', maxWidth: 560, height: alto, display: 'block', margin: '0 auto' }}
      role="img"
      aria-label="Campo de fútbol en blanco para dibujar"
    >
      {/* Línea de banda y de fondo */}
      <rect x="10" y="10" width="1030" height="660" {...trazo} />
      {/* Línea de medio campo */}
      <line x1="525" y1="10" x2="525" y2="670" {...trazo} />
      {/* Círculo central + punto */}
      <circle cx="525" cy="340" r="91.5" {...trazo} />
      <circle cx="525" cy="340" r="4" fill="#000" />

      {/* Área grande izquierda */}
      <rect x="10" y="138.5" width="165" height="403" {...trazo} />
      {/* Área pequeña izquierda */}
      <rect x="10" y="248.4" width="55" height="183.2" {...trazo} />
      {/* Punto de penalti izquierdo */}
      <circle cx="120" cy="340" r="4" fill="#000" />
      {/* Arco del área izquierda (solo la parte fuera del área) */}
      <path d="M 175 274 A 91.5 91.5 0 0 1 175 406" {...trazo} />
      {/* Portería izquierda (marco hacia fuera del campo) */}
      <rect x="-6" y="310" width="16" height="60" {...trazo} />

      {/* Área grande derecha */}
      <rect x="875" y="138.5" width="165" height="403" {...trazo} />
      {/* Área pequeña derecha */}
      <rect x="985" y="248.4" width="55" height="183.2" {...trazo} />
      {/* Punto de penalti derecho */}
      <circle cx="930" cy="340" r="4" fill="#000" />
      {/* Arco del área derecha */}
      <path d="M 875 274 A 91.5 91.5 0 0 0 875 406" {...trazo} />
      {/* Portería derecha */}
      <rect x="1040" y="310" width="16" height="60" {...trazo} />

      {/* Arcos de córner (las 4 esquinas) */}
      <path d="M 10 35 A 25 25 0 0 0 35 10" {...trazo} />
      <path d="M 1015 10 A 25 25 0 0 0 1040 35" {...trazo} />
      <path d="M 1040 645 A 25 25 0 0 0 1015 670" {...trazo} />
      <path d="M 35 670 A 25 25 0 0 0 10 645" {...trazo} />
    </svg>
  );
}
