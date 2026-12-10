// Scout · Jugadores destacados en equipos rivales. Libreta del cuerpo
// técnico (ver backend/src/routes/scout.js): administración y dirección
// deportiva ven todas las fichas del club; coordinador y entrenador solo
// ven las suyas propias o las de sus equipos. Al borrar: administración
// y dirección deportiva la borran de verdad (para todos); coordinador y
// entrenador solo dejan de vérsela ellos, nunca se la quitan a los demás.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';

const POSICIONES = [
  { value: '', label: 'Sin especificar' },
  { value: 'portero', label: 'Portero' },
  { value: 'defensa', label: 'Defensa' },
  { value: 'centrocampista', label: 'Centrocampista' },
  { value: 'delantero', label: 'Delantero' },
  { value: 'varias', label: 'Varias posiciones' },
];
const PIES = [
  { value: '', label: 'Sin especificar' },
  { value: 'diestro', label: 'Diestro' },
  { value: 'zurdo', label: 'Zurdo' },
  { value: 'ambidiestro', label: 'Ambidiestro' },
];

function Estrellas({ valor }) {
  if (!valor) return <span className="nota" style={{ margin: 0 }}>Sin valorar</span>;
  return <span title={`${valor}/5`}>{'★'.repeat(valor)}{'☆'.repeat(5 - valor)}</span>;
}

function SelectorEstrellas({ valor, onChange }) {
  return (
    <div className="acciones-fila" style={{ gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className="boton-enlace"
          style={{ fontSize: 18, padding: '2px 4px' }}
          onClick={() => onChange(valor === n ? 0 : n)}
          title={`${n}/5`}
        >
          {n <= valor ? '★' : '☆'}
        </button>
      ))}
    </div>
  );
}

const FICHA_VACIA = {
  nombre: '', dorsal: '', equipoRival: '', categoria: '', posicion: '', pieDominante: '',
  valoracion: 0, fortalezas: '', aTenerEnCuenta: '', notas: '', videoUrl: '', vistoEnPartidoId: '',
};

export default function JugadoresRivales() {
  const { tieneRol } = useAuth();
  const veTodo = tieneRol('administrador', 'direccion_deportiva');
  const [jugadores, setJugadores] = useState([]);
  const [partidos, setPartidos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [formulario, setFormulario] = useState(null); // null = cerrado; {} = nuevo; ficha = editar

  async function cargar() {
    setCargando(true);
    try {
      setJugadores(await api.get('/scout/jugadores-rivales'));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
    api.get('/partidos').then(setPartidos).catch(() => setPartidos([]));
  }, []);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const lista = q
      ? jugadores.filter((j) => j.nombre.toLowerCase().includes(q) || j.equipoRival.toLowerCase().includes(q))
      : jugadores;
    const porEquipo = new Map();
    for (const j of lista) {
      if (!porEquipo.has(j.equipoRival)) porEquipo.set(j.equipoRival, []);
      porEquipo.get(j.equipoRival).push(j);
    }
    return [...porEquipo.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [jugadores, busqueda]);

  async function guardar(datos) {
    const cuerpo = {
      ...datos,
      dorsal: datos.dorsal ? Number(datos.dorsal) : null,
      valoracion: datos.valoracion || null,
      vistoEnPartidoId: datos.vistoEnPartidoId || null,
    };
    if (datos.id) await api.put(`/scout/jugadores-rivales/${datos.id}`, cuerpo);
    else await api.post('/scout/jugadores-rivales', cuerpo);
    setFormulario(null);
    cargar();
  }

  async function eliminar(id) {
    const aviso = veTodo
      ? '¿Borrar esta ficha de scouting? Desaparece para todo el club y no se puede deshacer.'
      : 'Esto no borra la ficha para los demás, solo deja de salirte a ti. ¿Seguro?';
    if (!confirm(aviso)) return;
    await api.delete(`/scout/jugadores-rivales/${id}`);
    cargar();
  }

  return (
    <div>
      <p className="nota">
        Apunta aquí cualquier jugador rival que te haya llamado la atención (en un partido vuestro, en un
        vídeo suelto, viéndolo en directo...) para tenerlo a mano antes del próximo cruce con su equipo.
        {veTodo
          ? ' Ves las fichas de todo el club, las haya apuntado quien las haya apuntado.'
          : ' Ves las que has apuntado tú y las de los equipos donde entrenas; al borrar una, solo deja de salirte a ti.'}
      </p>

      <div className="cabecera" style={{ marginTop: 0 }}>
        <input
          type="text"
          placeholder="Buscar por jugador o equipo rival…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          style={{ maxWidth: 320 }}
        />
        <button onClick={() => setFormulario(formulario ? null : { ...FICHA_VACIA })}>
          {formulario ? 'Cancelar' : '+ Nuevo jugador'}
        </button>
      </div>

      {error && <p className="error">{error}</p>}

      {formulario && (
        <FormularioJugador
          ficha={formulario}
          partidos={partidos}
          onGuardar={guardar}
          onCancelar={() => setFormulario(null)}
        />
      )}

      {cargando ? (
        <p className="cargando">Cargando…</p>
      ) : filtrados.length === 0 ? (
        <p className="nota">Todavía no hay ningún jugador rival apuntado.</p>
      ) : (
        filtrados.map(([equipoRival, lista]) => (
          <div key={equipoRival} style={{ marginBottom: 20 }}>
            <h3 style={{ marginBottom: 8 }}>{equipoRival}</h3>
            <div className="tarjetas-dashboard">
              {lista.map((j) => (
                <div key={j.id} className="tarjeta tarjeta-dashboard">
                  <h3 style={{ margin: 0 }}>
                    {j.nombre}{j.dorsal ? ` · #${j.dorsal}` : ''}
                  </h3>
                  <div className="etiquetas-roles" style={{ margin: '4px 0' }}>
                    {j.categoria && <span className="etiqueta-suave">{j.categoria}</span>}
                    {j.posicion && <span className="etiqueta-suave">{POSICIONES.find((p) => p.value === j.posicion)?.label}</span>}
                    {j.pieDominante && <span className="etiqueta-suave">{PIES.find((p) => p.value === j.pieDominante)?.label}</span>}
                  </div>
                  <Estrellas valor={j.valoracion} />
                  {j.fortalezas && <p style={{ margin: '6px 0 0' }}><b>Fortalezas:</b> {j.fortalezas}</p>}
                  {j.aTenerEnCuenta && <p style={{ margin: '4px 0 0' }}><b>A tener en cuenta:</b> {j.aTenerEnCuenta}</p>}
                  {j.notas && <p className="nota" style={{ margin: '4px 0 0' }}>{j.notas}</p>}
                  {j.videoUrl && (
                    <p style={{ margin: '4px 0 0' }}>
                      <a href={j.videoUrl} target="_blank" rel="noreferrer">🎥 Ver vídeo</a>
                    </p>
                  )}
                  {j.vistoEnPartido && (
                    <p className="nota" style={{ margin: '4px 0 0' }}>
                      Visto en: {j.vistoEnPartido.equipoNombre} vs {j.vistoEnPartido.rival} · {j.vistoEnPartido.fecha?.slice(0, 10)}
                    </p>
                  )}
                  <p className="nota" style={{ margin: '8px 0 0', fontSize: 12 }}>
                    Apuntado por {j.creadoPor}
                  </p>
                  <div className="acciones-fila" style={{ marginTop: 8 }}>
                    <button onClick={() => setFormulario({ ...j, dorsal: j.dorsal || '', valoracion: j.valoracion || 0, vistoEnPartidoId: j.vistoEnPartidoId || '' })}>
                      Editar
                    </button>
                    <button className="boton-peligro" onClick={() => eliminar(j.id)}>Borrar</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function FormularioJugador({ ficha, partidos, onGuardar, onCancelar }) {
  const [datos, setDatos] = useState(ficha);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  function campo(nombre) {
    return { value: datos[nombre] ?? '', onChange: (e) => setDatos((d) => ({ ...d, [nombre]: e.target.value })) };
  }

  async function manejarEnvio(e) {
    e.preventDefault();
    if (!datos.nombre.trim() || !datos.equipoRival.trim()) {
      setError('El nombre del jugador y el equipo rival son obligatorios');
      return;
    }
    setError(''); setEnviando(true);
    try {
      await onGuardar(datos);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="tarjeta formulario-usuario" onSubmit={manejarEnvio} style={{ maxWidth: 640 }}>
      <label>Nombre del jugador<input {...campo('nombre')} required /></label>
      <div className="acciones-fila">
        <label style={{ flex: 1 }}>Equipo rival<input {...campo('equipoRival')} required /></label>
        <label style={{ width: 90 }}>Dorsal<input type="number" min="0" max="99" {...campo('dorsal')} /></label>
      </div>
      <div className="acciones-fila">
        <label style={{ flex: 1 }}>Categoría<input placeholder="Ej: Cadete, Infantil…" {...campo('categoria')} /></label>
        <label style={{ flex: 1 }}>
          Posición
          <select {...campo('posicion')}>
            {POSICIONES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </label>
        <label style={{ flex: 1 }}>
          Pie dominante
          <select {...campo('pieDominante')}>
            {PIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </label>
      </div>
      <label>
        Valoración
        <SelectorEstrellas valor={Number(datos.valoracion) || 0} onChange={(n) => setDatos((d) => ({ ...d, valoracion: n }))} />
      </label>
      <label>Fortalezas<textarea rows={2} {...campo('fortalezas')} /></label>
      <label>A tener en cuenta (puntos débiles, cómo defenderlo…)<textarea rows={2} {...campo('aTenerEnCuenta')} /></label>
      <label>Notas<textarea rows={2} {...campo('notas')} /></label>
      <label>Enlace a un vídeo (opcional)<input type="url" placeholder="https://…" {...campo('videoUrl')} /></label>
      {partidos.length > 0 && (
        <label>
          Visto en este partido (opcional)
          <select {...campo('vistoEnPartidoId')}>
            <option value="">— Sin enlazar —</option>
            {partidos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.equipoNombre} vs {p.rival} · {p.fecha ? p.fecha.slice(0, 10) : 'sin fecha'}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <div className="acciones-fila">
        <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="boton-enlace" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}
