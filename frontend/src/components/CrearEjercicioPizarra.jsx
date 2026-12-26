// Crear un ejercicio nuevo al vuelo, dibujando su esquema en una pizarra
// básica, para usarlo enseguida como tarea de una sesión — sin tener que
// salir al Banco de ejercicios. El ejercicio se da de alta de verdad
// (POST /ejercicios + la imagen dibujada como esquema), así que luego
// aparece también en el banco como cualquier otro.
import { useRef, useState } from 'react';
import { api } from '../api/client';
import { NATURALEZAS, TIPOLOGIAS_SUGERIDAS } from '../utils/catalogoEjercicios';
import PizarraBasica from './PizarraBasica';

export default function CrearEjercicioPizarra({ deporteId, onCreado, onCancelar }) {
  const pizarraRef = useRef(null);
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [naturaleza, setNaturaleza] = useState('');
  const [tipologia, setTipologia] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  async function guardar() {
    if (!titulo.trim()) { setError('Ponle un título al ejercicio.'); return; }
    setGuardando(true);
    setError('');
    try {
      const { id } = await api.post('/ejercicios', { titulo, descripcion, naturaleza, tipologia, deporteId });
      if (!pizarraRef.current.vacia()) {
        const blob = await pizarraRef.current.exportarPNG();
        const formData = new FormData();
        formData.append('imagen', blob, 'esquema.png');
        await api.postFile(`/ejercicios/${id}/imagen`, formData);
      }
      const ejercicio = await api.get(`/ejercicios/${id}`);
      onCreado(ejercicio);
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="tarjeta crear-ejercicio-pizarra">
      <h3 style={{ marginTop: 0 }}>✏️ Dibujar un ejercicio nuevo</h3>
      <p className="nota">Dibuja el esquema sobre el campo y rellena los datos — se da de alta en el banco de ejercicios y se añade a esta sesión.</p>
      <label>
        Título
        <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej: Rondo 4 contra 2" />
      </label>
      <label>
        Descripción
        <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} rows={2} />
      </label>
      <div className="acciones-fila">
        <select value={naturaleza} onChange={(e) => setNaturaleza(e.target.value)}>
          <option value="">Bloque (opcional)</option>
          {NATURALEZAS.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <input
          list="tipologias-sugeridas-pizarra" placeholder="Contenido (ej: Pase)"
          value={tipologia} onChange={(e) => setTipologia(e.target.value)}
        />
        <datalist id="tipologias-sugeridas-pizarra">
          {TIPOLOGIAS_SUGERIDAS.map((t) => <option key={t} value={t} />)}
        </datalist>
      </div>

      <PizarraBasica ref={pizarraRef} alto={360} />

      {error && <p className="error">{error}</p>}
      <div className="acciones-fila" style={{ marginTop: 10 }}>
        <button type="button" onClick={onCancelar} disabled={guardando}>Cancelar</button>
        <button type="button" className="boton-primario" onClick={guardar} disabled={guardando}>
          {guardando ? 'Guardando…' : '✓ Crear y añadir a la sesión'}
        </button>
      </div>
    </div>
  );
}
