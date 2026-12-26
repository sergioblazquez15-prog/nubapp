// Pizarra básica: un campo de fútbol en blanco (mismas proporciones que
// CampoFutbolBlanco.jsx) sobre el que se dibuja a mano con el ratón o el
// dedo — pensada para crear sobre la marcha el esquema de un ejercicio
// nuevo desde el Diseño de sesión, sin salir a otra pantalla. El propio
// padre pide la imagen final (pitch + trazos) ya lista para subir como
// imagenUrl de un ejercicio nuevo, con el método exportarPNG() expuesto
// por ref.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

const ANCHO = 700;
const ALTO = Math.round((ANCHO * 680) / 1050); // misma proporción que CampoFutbolBlanco (105x68m)
const COLORES = ['#16140f', '#c9342e', '#1f5fae', '#1f8a4c', '#e8c547'];

function dibujarCampo(ctx) {
  const e = ANCHO / 1050; // escala: mismas coordenadas que CampoFutbolBlanco, a este tamaño
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.strokeStyle = '#9a9a9a';
  ctx.lineWidth = 2;
  const r = (x, y, w, h) => ctx.strokeRect(x * e, y * e, w * e, h * e);
  const linea = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1 * e, y1 * e); ctx.lineTo(x2 * e, y2 * e); ctx.stroke(); };
  const circulo = (cx, cy, radio) => { ctx.beginPath(); ctx.arc(cx * e, cy * e, radio * e, 0, Math.PI * 2); ctx.stroke(); };

  r(10, 10, 1030, 660); // línea de banda/fondo
  linea(525, 10, 525, 670); // medio campo
  circulo(525, 340, 91.5);
  r(10, 138.5, 165, 403); // área grande izq
  r(10, 248.4, 55, 183.2); // área pequeña izq
  r(875, 138.5, 165, 403); // área grande dcha
  r(985, 248.4, 55, 183.2); // área pequeña dcha
  ctx.restore();
}

const PizarraBasica = forwardRef(function PizarraBasica({ alto }, ref) {
  const canvasRef = useRef(null);
  const trazos = useRef([]); // [[{x,y}, ...], ...]
  const trazoActual = useRef(null);
  const [color, setColor] = useState(COLORES[0]);
  const [grosor, setGrosor] = useState(3);
  const [, forzarRedibujo] = useState(0);

  function redibujar() {
    const ctx = canvasRef.current.getContext('2d');
    dibujarCampo(ctx);
    for (const trazo of trazos.current) {
      if (trazo.puntos.length < 2) continue;
      ctx.strokeStyle = trazo.color;
      ctx.lineWidth = trazo.grosor;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(trazo.puntos[0].x, trazo.puntos[0].y);
      trazo.puntos.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.stroke();
    }
  }

  useEffect(() => { redibujar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function posicion(ev) {
    const rect = canvasRef.current.getBoundingClientRect();
    const cliente = ev.touches ? ev.touches[0] : ev;
    return {
      x: ((cliente.clientX - rect.left) / rect.width) * ANCHO,
      y: ((cliente.clientY - rect.top) / rect.height) * ALTO,
    };
  }

  function empezar(ev) {
    ev.preventDefault();
    trazoActual.current = { color, grosor, puntos: [posicion(ev)] };
  }
  function mover(ev) {
    if (!trazoActual.current) return;
    ev.preventDefault();
    trazoActual.current.puntos.push(posicion(ev));
    const ctx = canvasRef.current.getContext('2d');
    const pts = trazoActual.current.puntos;
    ctx.strokeStyle = color;
    ctx.lineWidth = grosor;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[pts.length - 2].x, pts[pts.length - 2].y);
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    ctx.stroke();
  }
  function terminar() {
    if (trazoActual.current) {
      trazos.current.push(trazoActual.current);
      trazoActual.current = null;
      forzarRedibujo((n) => n + 1);
    }
  }

  function deshacer() {
    trazos.current.pop();
    redibujar();
    forzarRedibujo((n) => n + 1);
  }

  function limpiar() {
    trazos.current = [];
    redibujar();
    forzarRedibujo((n) => n + 1);
  }

  useImperativeHandle(ref, () => ({
    exportarPNG: () => new Promise((resolve) => canvasRef.current.toBlob((blob) => resolve(blob), 'image/png')),
    vacia: () => trazos.current.length === 0,
  }));

  return (
    <div className="pizarra-basica">
      <div className="pizarra-controles">
        <div className="pizarra-colores">
          {COLORES.map((c) => (
            <button
              key={c} type="button"
              className={`pizarra-color${color === c ? ' activo' : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
            />
          ))}
        </div>
        <select value={grosor} onChange={(e) => setGrosor(Number(e.target.value))}>
          <option value={2}>Trazo fino</option>
          <option value={3}>Trazo medio</option>
          <option value={6}>Trazo grueso</option>
        </select>
        <button type="button" onClick={deshacer}>↩ Deshacer</button>
        <button type="button" onClick={limpiar}>🗑️ Limpiar</button>
      </div>
      <canvas
        ref={canvasRef}
        width={ANCHO}
        height={ALTO}
        className="pizarra-lienzo"
        style={{ height: alto || 'auto' }}
        onPointerDown={empezar}
        onPointerMove={mover}
        onPointerUp={terminar}
        onPointerLeave={terminar}
      />
    </div>
  );
});

export default PizarraBasica;
