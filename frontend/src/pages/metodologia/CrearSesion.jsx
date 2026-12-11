// Planificación general › Crear sesión: plantillas de sesión de
// entrenamiento para IMPRIMIR (ver backend/src/routes/plantillasSesion.js
// y database/36_plantillas_sesion.sql). Una plantilla es una lista
// ordenada de huecos: o bien un ejercicio real del Banco de ejercicios
// (se imprime con su título/descripción/esquema), o bien un hueco en
// blanco con un título libre y un campo de fútbol en blanco y negro para
// que el entrenador dibuje a mano al imprimir (ver CampoFutbolBlanco.jsx).
// Mismo criterio de permisos que Metodología: todo el cuerpo técnico
// consulta e imprime, solo dirección deportiva/administrador/coordinador
// crea y edita plantillas.
import { useEffect, useState } from 'react';
import { api, urlMedia } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { colorEtiqueta } from '../../utils/colorEtiqueta';
import { BotonInforme, CabeceraInforme } from '../../components/Informe';
import CampoFutbolBlanco from '../../components/CampoFutbolBlanco';

let contador = 0;
function clavePropia() {
  contador += 1;
  return `nuevo-${contador}`;
}

export default function CrearSesion() {
  const { tieneRol } = useAuth();
  const puedeEditar = tieneRol('administrador', 'direccion_deportiva', 'coordinador');

  const [deportes, setDeportes] = useState([]);
  const [deporteId, setDeporteId] = useState('');
  const [plantillas, setPlantillas] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  const [construyendo, setConstruyendo] = useState(false);
  const [plantillaEditandoId, setPlantillaEditandoId] = useState(null);
  const [plantillaAbiertaId, setPlantillaAbiertaId] = useState(null);

  useEffect(() => {
    api.get('/deportes').then((lista) => {
      setDeportes(lista);
      if (lista[0]) setDeporteId(lista[0].id);
    }).catch((err) => setError(err.message));
  }, []);

  async function cargar() {
    if (!deporteId) return;
    setCargando(true);
    try {
      setPlantillas(await api.get(`/plantillas-sesion?deporteId=${deporteId}`));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deporteId]);

  async function eliminarPlantilla(id) {
    if (!confirm('¿Eliminar esta plantilla de sesión?')) return;
    await api.delete(`/plantillas-sesion/${id}`);
    if (plantillaAbiertaId === id) setPlantillaAbiertaId(null);
    cargar();
  }

  if (plantillaEditandoId !== undefined && construyendo) {
    return (
      <ConstructorSesion
        deportes={deportes}
        deporteIdInicial={deporteId}
        plantillaId={plantillaEditandoId}
        onGuardado={() => { setConstruyendo(false); setPlantillaEditandoId(null); cargar(); }}
        onCancelar={() => { setConstruyendo(false); setPlantillaEditandoId(null); }}
      />
    );
  }

  if (plantillaAbiertaId) {
    return (
      <VistaPlantilla
        plantillaId={plantillaAbiertaId}
        puedeEditar={puedeEditar}
        onVolver={() => { setPlantillaAbiertaId(null); cargar(); }}
        onEditar={() => { setPlantillaEditandoId(plantillaAbiertaId); setPlantillaAbiertaId(null); setConstruyendo(true); }}
        onEliminar={() => eliminarPlantilla(plantillaAbiertaId)}
      />
    );
  }

  return (
    <div className="pantalla-crear-sesion">
      <div className="cabecera">
        <h1>🗒️ Crear sesión</h1>
        {puedeEditar && (
          <button onClick={() => { setPlantillaEditandoId(null); setConstruyendo(true); }}>
            + Nueva plantilla
          </button>
        )}
      </div>
      <p className="nota">
        Monta una plantilla de sesión con ejercicios del banco y/o huecos en blanco (con un campo
        de fútbol para dibujar a mano), y luego imprímela o guárdala en PDF para dársela al
        entrenador en papel.
      </p>

      <div className="barra-filtros">
        <select value={deporteId} onChange={(e) => setDeporteId(e.target.value)}>
          {deportes.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
        </select>
      </div>

      {error && <p className="error">{error}</p>}

      {cargando ? (
        <p className="cargando">Cargando…</p>
      ) : plantillas.length === 0 ? (
        <p className="nota">Todavía no hay plantillas de sesión para este deporte.</p>
      ) : (
        <div className="tarjetas-dashboard">
          {plantillas.map((p) => (
            <div key={p.id} className="tarjeta tarjeta-dashboard tarjeta-metodologia">
              <span className="icono-metodologia">🗒️</span>
              <button className="boton-enlace titulo-tarjeta-ejercicio" onClick={() => setPlantillaAbiertaId(p.id)}>
                {p.titulo}
              </button>
              <span className="nota" style={{ fontSize: 12 }}>
                Actualizada el {new Date(p.actualizadoEn).toLocaleDateString('es-ES')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Constructor: crear o editar una plantilla (título + lista de huecos).
// ------------------------------------------------------------------
function ConstructorSesion({ deportes, deporteIdInicial, plantillaId, onGuardado, onCancelar }) {
  const [deporteId, setDeporteId] = useState(deporteIdInicial || (deportes[0] && deportes[0].id) || '');
  const [titulo, setTitulo] = useState('');
  const [items, setItems] = useState([]);
  const [cargando, setCargando] = useState(!!plantillaId);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const [ejerciciosDisponibles, setEjerciciosDisponibles] = useState([]);
  const [ejercicioSeleccionado, setEjercicioSeleccionado] = useState('');

  useEffect(() => {
    if (!plantillaId) return;
    (async () => {
      try {
        const p = await api.get(`/plantillas-sesion/${plantillaId}`);
        setDeporteId(p.deporteId);
        setTitulo(p.titulo);
        setItems(p.items.map((it) => ({
          clave: clavePropia(),
          tipo: it.tipo,
          ejercicioId: it.ejercicioId || '',
          tituloEjercicio: it.ejercicio ? it.ejercicio.titulo : '(ejercicio eliminado del banco)',
          tituloBlanco: it.tituloBlanco || '',
          notas: it.notas || '',
        })));
      } catch (err) {
        setError(err.message);
      } finally {
        setCargando(false);
      }
    })();
  }, [plantillaId]);

  useEffect(() => {
    if (!deporteId) return;
    api.get(`/ejercicios?deporteId=${deporteId}`).then(setEjerciciosDisponibles).catch(() => setEjerciciosDisponibles([]));
  }, [deporteId]);

  function anadirEjercicioBanco() {
    if (!ejercicioSeleccionado) return;
    const ejercicio = ejerciciosDisponibles.find((e) => e.id === ejercicioSeleccionado);
    if (!ejercicio) return;
    setItems((actuales) => [...actuales, {
      clave: clavePropia(), tipo: 'banco', ejercicioId: ejercicio.id, tituloEjercicio: ejercicio.titulo, tituloBlanco: '', notas: '',
    }]);
    setEjercicioSeleccionado('');
  }

  function anadirHuecoBlanco() {
    setItems((actuales) => [...actuales, {
      clave: clavePropia(), tipo: 'blanco', ejercicioId: '', tituloEjercicio: '', tituloBlanco: '', notas: '',
    }]);
  }

  function quitarItem(clave) {
    setItems((actuales) => actuales.filter((it) => it.clave !== clave));
  }

  function moverItem(clave, direccion) {
    setItems((actuales) => {
      const indice = actuales.findIndex((it) => it.clave === clave);
      const nuevoIndice = indice + direccion;
      if (nuevoIndice < 0 || nuevoIndice >= actuales.length) return actuales;
      const copia = [...actuales];
      [copia[indice], copia[nuevoIndice]] = [copia[nuevoIndice], copia[indice]];
      return copia;
    });
  }

  function actualizarHuecoBlanco(clave, campo, valor) {
    setItems((actuales) => actuales.map((it) => (it.clave === clave ? { ...it, [campo]: valor } : it)));
  }

  async function guardar(evento) {
    evento.preventDefault();
    if (!titulo || !deporteId) return;
    setError('');
    setGuardando(true);
    try {
      const cuerpo = {
        deporteId,
        titulo,
        items: items.map((it) => ({
          tipo: it.tipo,
          ejercicioId: it.tipo === 'banco' ? it.ejercicioId : undefined,
          tituloBlanco: it.tipo === 'blanco' ? it.tituloBlanco : undefined,
          notas: it.notas || undefined,
        })),
      };
      if (plantillaId) {
        await api.put(`/plantillas-sesion/${plantillaId}`, cuerpo);
      } else {
        await api.post('/plantillas-sesion', cuerpo);
      }
      onGuardado();
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  if (cargando) return <p className="cargando">Cargando…</p>;

  return (
    <div className="pantalla-crear-sesion">
      <button type="button" className="boton-enlace" onClick={onCancelar}>‹ Volver a crear sesión</button>
      <h1>{plantillaId ? 'Editar plantilla de sesión' : 'Nueva plantilla de sesión'}</h1>

      <form className="tarjeta formulario-usuario" onSubmit={guardar}>
        <label>
          Título de la sesión
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej: Sesión jueves - rondos y finalización" required />
        </label>
        <label>
          Deporte
          <select value={deporteId} onChange={(e) => setDeporteId(e.target.value)} disabled={!!plantillaId}>
            {deportes.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
          </select>
        </label>

        <h3 style={{ marginBottom: 4 }}>Huecos de la sesión</h3>
        {items.length === 0 && <p className="nota">Todavía no has añadido ningún hueco. Añade uno abajo.</p>}
        {items.map((it, i) => (
          <div key={it.clave} className="bloque-ficha" style={{ marginBottom: 10 }}>
            <div className="acciones-fila" style={{ justifyContent: 'space-between' }}>
              <strong>
                {i + 1}. {it.tipo === 'banco' ? `📋 ${it.tituloEjercicio}` : '✏️ Hueco en blanco'}
              </strong>
              <div className="acciones-fila">
                <button type="button" className="boton-enlace" onClick={() => moverItem(it.clave, -1)} disabled={i === 0}>↑</button>
                <button type="button" className="boton-enlace" onClick={() => moverItem(it.clave, 1)} disabled={i === items.length - 1}>↓</button>
                <button type="button" className="boton-enlace" onClick={() => quitarItem(it.clave)}>✕ Quitar</button>
              </div>
            </div>
            {it.tipo === 'blanco' && (
              <>
                <label>
                  Título del hueco (ej: "Rondo de calentamiento", a elegir por el entrenador)
                  <input
                    value={it.tituloBlanco}
                    onChange={(e) => actualizarHuecoBlanco(it.clave, 'tituloBlanco', e.target.value)}
                    placeholder="Título libre"
                  />
                </label>
              </>
            )}
            <label>
              Notas (opcional, se imprimen debajo)
              <textarea rows={2} value={it.notas} onChange={(e) => actualizarHuecoBlanco(it.clave, 'notas', e.target.value)} />
            </label>
          </div>
        ))}

        <div className="acciones-fila" style={{ marginBottom: 14 }}>
          <select value={ejercicioSeleccionado} onChange={(e) => setEjercicioSeleccionado(e.target.value)}>
            <option value="">Elegir ejercicio del banco…</option>
            {ejerciciosDisponibles.map((e) => <option key={e.id} value={e.id}>{e.titulo}</option>)}
          </select>
          <button type="button" onClick={anadirEjercicioBanco} disabled={!ejercicioSeleccionado}>+ Añadir ejercicio del banco</button>
          <button type="button" onClick={anadirHuecoBlanco}>+ Añadir hueco en blanco</button>
        </div>

        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar plantilla'}</button>
      </form>
    </div>
  );
}

// ------------------------------------------------------------------
// Vista de una plantilla ya guardada: para consultar y, sobre todo,
// para imprimir (BotonInforme -> window.print, ver components/Informe.jsx).
// ------------------------------------------------------------------
function VistaPlantilla({ plantillaId, puedeEditar, onVolver, onEditar, onEliminar }) {
  const [plantilla, setPlantilla] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setCargando(true);
    api.get(`/plantillas-sesion/${plantillaId}`)
      .then(setPlantilla)
      .catch((err) => setError(err.message))
      .finally(() => setCargando(false));
  }, [plantillaId]);

  if (cargando) return <p className="cargando">Cargando…</p>;
  if (error) return <p className="error">{error}</p>;
  if (!plantilla) return null;

  return (
    <div className="pantalla-crear-sesion pantalla-sesion-impresion">
      <button type="button" className="boton-enlace" onClick={onVolver}>‹ Volver a crear sesión</button>
      <CabeceraInforme titulo="Plantilla de sesión" subtitulo={plantilla.titulo} />

      <div className="cabecera">
        <h1>🗒️ {plantilla.titulo}</h1>
        <div className="acciones-fila">
          <BotonInforme titulo={`sesion ${plantilla.titulo}`} />
          {puedeEditar && (
            <>
              <button onClick={onEditar}>✎ Editar</button>
              <button className="boton-peligro" onClick={onEliminar}>Eliminar</button>
            </>
          )}
        </div>
      </div>
      <span className={`etiqueta-suave ${colorEtiqueta(plantilla.deporteNombre)}`}>{plantilla.deporteNombre}</span>

      {plantilla.items.length === 0 ? (
        <p className="nota" style={{ marginTop: 14 }}>Esta plantilla todavía no tiene ningún hueco.</p>
      ) : (
        <div className="lista-sesion-impresion" style={{ marginTop: 14 }}>
          {plantilla.items.map((it, i) => (
            <div key={it.id} className="bloque-ficha hueco-sesion-impresion">
              {it.tipo === 'banco' ? (
                it.ejercicio ? (
                  <>
                    <h2 style={{ marginTop: 0 }}>{i + 1}. {it.ejercicio.titulo}</h2>
                    <p className="nota">
                      {[it.ejercicio.tipologia, it.ejercicio.naturaleza, it.ejercicio.espacio,
                        it.ejercicio.numJugadores ? `${it.ejercicio.numJugadores} jugadores` : null,
                        it.ejercicio.duracionMin ? `${it.ejercicio.duracionMin} min` : null]
                        .filter(Boolean).join(' · ')}
                    </p>
                    {it.ejercicio.descripcion && <p>{it.ejercicio.descripcion}</p>}
                    {it.ejercicio.imagenUrl && (
                      <img src={urlMedia(it.ejercicio.imagenUrl)} alt="" className="esquema-ejercicio-grande" />
                    )}
                  </>
                ) : (
                  <p className="nota">{i + 1}. (este ejercicio se ha eliminado del banco)</p>
                )
              ) : (
                <>
                  <h2 style={{ marginTop: 0 }}>{i + 1}. {it.tituloBlanco || 'Hueco en blanco'}</h2>
                  <CampoFutbolBlanco />
                  <div className="lineas-para-escribir" aria-hidden="true">
                    <div />
                    <div />
                    <div />
                  </div>
                </>
              )}
              {it.notas && <p className="nota" style={{ marginTop: 8 }}>📝 {it.notas}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
