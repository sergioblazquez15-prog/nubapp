// Banco de ejercicios: independiente por deporte, con vídeo propio (los
// paquetes importados, ver POST /ejercicios/importar-paquete) o vídeos
// vinculados (Instagram/TikTok, el camino manual de siempre). Compartido
// entre todo el cuerpo técnico: cualquiera con rol técnico puede
// consultarlo y aportar; editar/borrar uno de otro compañero es solo
// para dirección deportiva/administrador/coordinador. "Naturaleza" son
// los bloques del paquete de Sergio (Activación/Técnica/Táctica/
// Preparación física/Vuelta a la calma) - antes eran fisica/tecnica/
// tactica, se amplían aquí para que el filtro cuadre con el paquete real.
import { useEffect, useState } from 'react';
import { api, urlMedia } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { colorEtiqueta } from '../utils/colorEtiqueta';
import { BotonInforme, CabeceraInforme } from '../components/Informe';
import { NATURALEZAS, TIPOLOGIAS_SUGERIDAS } from '../utils/catalogoEjercicios';

export default function Ejercicios() {
  const { tieneRol } = useAuth();
  const esDireccion = tieneRol('administrador', 'direccion_deportiva');

  const [deportes, setDeportes] = useState([]);
  const [deporteId, setDeporteId] = useState('');
  const [tipologia, setTipologia] = useState('');
  const [naturaleza, setNaturaleza] = useState('');
  const [q, setQ] = useState('');
  const [soloDestacados, setSoloDestacados] = useState(false);

  const [ejercicios, setEjercicios] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [ejercicioAbiertoId, setEjercicioAbiertoId] = useState(null);

  const [importando, setImportando] = useState(false);
  const [resultadoImport, setResultadoImport] = useState(null);

  useEffect(() => {
    api.get('/deportes').then((lista) => {
      setDeportes(lista);
      if (lista.length > 0) setDeporteId(lista[0].id);
    }).catch((err) => setError(err.message));
  }, []);

  async function cargar() {
    if (!deporteId) return;
    setCargando(true);
    try {
      const parametros = new URLSearchParams({ deporteId });
      if (tipologia) parametros.set('tipologia', tipologia);
      if (naturaleza) parametros.set('naturaleza', naturaleza);
      if (q) parametros.set('q', q);
      if (soloDestacados) parametros.set('destacado', 'true');
      setEjercicios(await api.get(`/ejercicios?${parametros.toString()}`));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    const temporizador = setTimeout(cargar, 250);
    return () => clearTimeout(temporizador);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deporteId, tipologia, naturaleza, q, soloDestacados]);

  async function crearEjercicio(datos) {
    await api.post('/ejercicios', { ...datos, deporteId });
    setMostrarFormulario(false);
    cargar();
  }

  async function eliminarEjercicio(id) {
    if (!confirm('¿Eliminar este ejercicio del banco?')) return;
    await api.delete(`/ejercicios/${id}`);
    if (ejercicioAbiertoId === id) setEjercicioAbiertoId(null);
    cargar();
  }

  async function alternarDestacado(id, destacadoActual) {
    await api.put(`/ejercicios/${id}/destacado`, { destacado: !destacadoActual });
    cargar();
  }

  // "Vaciar banco": pensado para usarse UNA sola vez, justo antes de
  // importar un paquete que sustituye entero el banco de este deporte -
  // ver nota de aviso junto al botón en la propia pantalla.
  async function vaciarBanco() {
    const deporte = deportes.find((d) => d.id === deporteId)?.nombre || 'este deporte';
    if (!confirm(`¿Vaciar TODO el banco de ejercicios de ${deporte}? Se borran todos los ejercicios de este deporte sin posibilidad de deshacerlo.`)) return;
    if (!confirm('Confirmación final: esto no se puede deshacer. ¿Seguro que quieres continuar?')) return;
    try {
      const resultado = await api.delete(`/ejercicios/vaciar?deporteId=${deporteId}`);
      setResultadoImport(null);
      setError('');
      alert(`Banco vaciado: se han borrado ${resultado.borrados} ejercicios.`);
      cargar();
    } catch (err) {
      setError(err.message);
    }
  }

  async function importarPaquete(archivo) {
    setImportando(true);
    setResultadoImport(null);
    setError('');
    try {
      const formData = new FormData();
      formData.append('zip', archivo);
      formData.append('deporteId', deporteId);
      const resultado = await api.postFile('/ejercicios/importar-paquete', formData);
      setResultadoImport(resultado);
      cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setImportando(false);
    }
  }

  if (ejercicioAbiertoId) {
    return (
      <DetalleEjercicio
        ejercicioId={ejercicioAbiertoId}
        onVolver={() => { setEjercicioAbiertoId(null); cargar(); }}
        onEliminar={() => eliminarEjercicio(ejercicioAbiertoId)}
      />
    );
  }

  return (
    <div className="pantalla-ejercicios">
      <div className="cabecera">
        <h1>Banco de ejercicios</h1>
        <button onClick={() => setMostrarFormulario((v) => !v)}>
          {mostrarFormulario ? 'Cancelar' : '+ Nuevo ejercicio'}
        </button>
      </div>
      <CabeceraInforme titulo="Banco de ejercicios" subtitulo={deportes.find((d) => d.id === deporteId)?.nombre} />

      <div className="acciones-fila" style={{ margin: '4px 0 12px' }}>
        <button className={soloDestacados ? 'boton-enlace' : ''} onClick={() => setSoloDestacados(false)}>
          Banco completo
        </button>
        <button className={soloDestacados ? '' : 'boton-enlace'} onClick={() => setSoloDestacados(true)}>
          🐯 Destacados
        </button>
      </div>

      <div className="barra-filtros">
        <select value={deporteId} onChange={(e) => setDeporteId(e.target.value)}>
          {deportes.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
        </select>
        <select value={naturaleza} onChange={(e) => setNaturaleza(e.target.value)}>
          <option value="">Cualquier bloque</option>
          {NATURALEZAS.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <input
          list="tipologias-sugeridas" placeholder="Contenido (ej: Pase)"
          value={tipologia} onChange={(e) => setTipologia(e.target.value)}
        />
        <datalist id="tipologias-sugeridas">
          {TIPOLOGIAS_SUGERIDAS.map((t) => <option key={t} value={t} />)}
        </datalist>
        <input type="search" placeholder="Buscar por título o descripción…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {error && <p className="error">{error}</p>}

      {esDireccion && (
        <div className="tarjeta" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>📦 Importar paquete de ejercicios</h3>
          <p className="nota">
            Sube el .zip de un bloque (tal como lo exportas: ejercicios.json + carpeta medios/) para dar de
            alta o actualizar esos ejercicios de golpe, con su vídeo, PDF e imagen. Si un ejercicio ya existe
            (mismo identificador de origen) se actualiza en vez de duplicarse.
          </p>
          <label className="boton-enlace" style={{ cursor: 'pointer' }}>
            {importando ? 'Importando…' : '📦 Elegir .zip e importar'}
            <input
              type="file" accept=".zip" style={{ display: 'none' }} disabled={importando}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) importarPaquete(f); e.target.value = ''; }}
            />
          </label>
          {resultadoImport && (
            <p className="nota" style={{ marginTop: 8 }}>
              {resultadoImport.creados} creados, {resultadoImport.actualizados} actualizados de {resultadoImport.total}.
              {resultadoImport.errores?.length > 0 && (
                <> {resultadoImport.errores.length} con error: {resultadoImport.errores.join(' · ')}</>
              )}
            </p>
          )}
          <p className="nota" style={{ marginTop: 12, fontSize: 12 }}>
            ⚠️ Antes de importar por primera vez el paquete que sustituye TODO el banco actual de este
            deporte, puedes vaciarlo con el botón de abajo. Úsalo solo la primera vez: si lo pulsas entre un
            bloque y otro, borrarías los bloques que ya hubieras importado.
          </p>
          <button className="boton-peligro" onClick={vaciarBanco}>🗑️ Vaciar banco de este deporte</button>
        </div>
      )}

      {mostrarFormulario && <FormularioEjercicio onCrear={crearEjercicio} />}

      {cargando ? (
        <p className="cargando">Cargando…</p>
      ) : ejercicios.length === 0 ? (
        <p className="nota">No hay ejercicios en el banco de este deporte con estos filtros.</p>
      ) : (
        <div className="tarjetas-dashboard">
          {ejercicios.map((e) => (
            <div key={e.id} className="tarjeta tarjeta-dashboard tarjeta-ejercicio">
              {e.imagenUrl && (
                <button className="boton-enlace" style={{ padding: 0, display: 'block' }} onClick={() => setEjercicioAbiertoId(e.id)}>
                  <img src={urlMedia(e.imagenUrl)} alt="" className="miniatura-esquema-ejercicio" />
                </button>
              )}
              {(e.pdfUrl || e.videoUrl || e.imagenUrl) && (
                <div className="etiquetas-media-ejercicio">
                  {e.pdfUrl && (
                    <a
                      href={urlMedia(e.pdfUrl)} target="_blank" rel="noreferrer"
                      className="etiqueta-media-ejercicio pdf" onClick={(ev) => ev.stopPropagation()}
                    >
                      📄 Ficha PDF
                    </a>
                  )}
                  {e.videoUrl && (
                    <BotonVerVideo
                      videoUrl={e.videoUrl} titulo={e.titulo}
                      className="etiqueta-media-ejercicio video" etiqueta="🎥 Vídeo"
                    />
                  )}
                  {e.imagenUrl && <span className="etiqueta-media-ejercicio esquema">📐 Esquema</span>}
                </div>
              )}
              <div className="acciones-fila" style={{ justifyContent: 'space-between' }}>
                <button className="boton-enlace titulo-tarjeta-ejercicio" onClick={() => setEjercicioAbiertoId(e.id)}>
                  {e.titulo}
                </button>
                {e.destacado && !esDireccion && <span title="Ejercicio destacado">🐯</span>}
                {esDireccion && (
                  <button
                    className="boton-enlace" title={e.destacado ? 'Quitar de destacados' : 'Marcar como destacado'}
                    onClick={() => alternarDestacado(e.id, e.destacado)}
                  >
                    {e.destacado ? '🐯 Quitar' : '☆ Destacar'}
                  </button>
                )}
              </div>
              <div className="etiquetas-roles" style={{ margin: '4px 0' }}>
                {e.tipologia && <span className={`etiqueta-suave ${colorEtiqueta(e.tipologia)}`}>{e.tipologia}</span>}
                {e.naturaleza && <span className={`etiqueta-suave ${colorEtiqueta(e.naturaleza)}`}>{e.naturaleza}</span>}
                {e.categoriaEdad && <span className={`etiqueta-suave ${colorEtiqueta(e.categoriaEdad)}`}>{e.categoriaEdad}</span>}
              </div>
              {e.descripcion && <p className="nota descripcion-tarjeta-ejercicio">{e.descripcion}</p>}
              <p className="nota" style={{ margin: '4px 0 0' }}>
                {[e.espacio, e.numJugadores ? `${e.numJugadores} jugadores` : null, e.duracionMin ? `${e.duracionMin} min` : null]
                  .filter(Boolean).join(' · ') || 'Sin más detalles'}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FormularioEjercicio({ onCrear }) {
  const [campos, setCampos] = useState({
    titulo: '', descripcion: '', tipologia: '', naturaleza: '',
    categoriaEdad: '', espacio: '', numJugadores: '', duracionMin: '',
  });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  function actualizar(campo, valor) {
    setCampos((actuales) => ({ ...actuales, [campo]: valor }));
  }

  async function manejarEnvio(evento) {
    evento.preventDefault();
    if (!campos.titulo) return;
    setError('');
    setEnviando(true);
    try {
      await onCrear({
        ...campos,
        duracionMin: campos.duracionMin ? Number(campos.duracionMin) : undefined,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="tarjeta formulario-usuario" onSubmit={manejarEnvio}>
      <label>
        Título
        <input value={campos.titulo} onChange={(e) => actualizar('titulo', e.target.value)} required />
      </label>
      <label>
        Descripción
        <input value={campos.descripcion} onChange={(e) => actualizar('descripcion', e.target.value)} />
      </label>
      <label>
        Naturaleza
        <select value={campos.naturaleza} onChange={(e) => actualizar('naturaleza', e.target.value)}>
          <option value="">Sin indicar</option>
          {NATURALEZAS.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label>
        Tipología
        <input
          list="tipologias-sugeridas" value={campos.tipologia}
          onChange={(e) => actualizar('tipologia', e.target.value)}
        />
      </label>
      <label>
        Categoría de edad (ej: +U11)
        <input value={campos.categoriaEdad} onChange={(e) => actualizar('categoriaEdad', e.target.value)} />
      </label>
      <label>
        Espacio (ej: Medio campo)
        <input value={campos.espacio} onChange={(e) => actualizar('espacio', e.target.value)} />
      </label>
      <label>
        Nº de jugadores (ej: 11-19)
        <input value={campos.numJugadores} onChange={(e) => actualizar('numJugadores', e.target.value)} />
      </label>
      <label>
        Duración (minutos)
        <input type="number" min="0" value={campos.duracionMin} onChange={(e) => actualizar('duracionMin', e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <button type="submit" disabled={enviando}>{enviando ? 'Creando…' : 'Crear ejercicio'}</button>
    </form>
  );
}

// Corrige los datos de un ejercicio YA creado — el deporte al que
// pertenece no se puede cambiar aquí a propósito (es la clave por la que
// se organiza el banco de ejercicios de cada disciplina).
function FormularioEditarEjercicio({ ejercicio, onGuardar }) {
  const [campos, setCampos] = useState({
    titulo: ejercicio.titulo || '',
    descripcion: ejercicio.descripcion || '',
    tipologia: ejercicio.tipologia || '',
    naturaleza: ejercicio.naturaleza || '',
    categoriaEdad: ejercicio.categoriaEdad || '',
    espacio: ejercicio.espacio || '',
    numJugadores: ejercicio.numJugadores || '',
    duracionMin: ejercicio.duracionMin || '',
  });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  function actualizar(campo, valor) {
    setCampos((actuales) => ({ ...actuales, [campo]: valor }));
  }

  async function manejarEnvio(evento) {
    evento.preventDefault();
    if (!campos.titulo) return;
    setError('');
    setEnviando(true);
    try {
      await onGuardar({
        ...campos,
        duracionMin: campos.duracionMin ? Number(campos.duracionMin) : null,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="tarjeta formulario-usuario" onSubmit={manejarEnvio} style={{ marginBottom: 16 }}>
      <label>
        Título
        <input value={campos.titulo} onChange={(e) => actualizar('titulo', e.target.value)} required />
      </label>
      <label>
        Descripción
        <input value={campos.descripcion} onChange={(e) => actualizar('descripcion', e.target.value)} />
      </label>
      <label>
        Naturaleza
        <select value={campos.naturaleza} onChange={(e) => actualizar('naturaleza', e.target.value)}>
          <option value="">Sin indicar</option>
          {NATURALEZAS.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label>
        Tipología
        <input
          list="tipologias-sugeridas" value={campos.tipologia}
          onChange={(e) => actualizar('tipologia', e.target.value)}
        />
      </label>
      <label>
        Categoría de edad (ej: +U11)
        <input value={campos.categoriaEdad} onChange={(e) => actualizar('categoriaEdad', e.target.value)} />
      </label>
      <label>
        Espacio (ej: Medio campo)
        <input value={campos.espacio} onChange={(e) => actualizar('espacio', e.target.value)} />
      </label>
      <label>
        Nº de jugadores (ej: 11-19)
        <input value={campos.numJugadores} onChange={(e) => actualizar('numJugadores', e.target.value)} />
      </label>
      <label>
        Duración (minutos)
        <input type="number" min="0" value={campos.duracionMin} onChange={(e) => actualizar('duracionMin', e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar cambios'}</button>
    </form>
  );
}

function DetalleEjercicio({ ejercicioId, onVolver, onEliminar }) {
  const { tieneRol } = useAuth();
  const esDireccion = tieneRol('administrador', 'direccion_deportiva');
  const [ejercicio, setEjercicio] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [editando, setEditando] = useState(false);

  async function cargar() {
    setCargando(true);
    try {
      setEjercicio(await api.get(`/ejercicios/${ejercicioId}`));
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
  }, [ejercicioId]);

  async function anadirVideo(datos) {
    await api.post(`/ejercicios/${ejercicioId}/videos`, datos);
    cargar();
  }

  async function eliminarVideo(videoId) {
    if (!confirm('¿Quitar este vídeo del ejercicio?')) return;
    await api.delete(`/ejercicios/videos/${videoId}`);
    cargar();
  }

  async function subirEsquema(archivo) {
    const formData = new FormData();
    formData.append('imagen', archivo);
    await api.postFile(`/ejercicios/${ejercicioId}/imagen`, formData);
    cargar();
  }

  async function subirMiniaturaVideo(videoId, archivo) {
    const formData = new FormData();
    formData.append('miniatura', archivo);
    await api.postFile(`/ejercicios/videos/${videoId}/miniatura`, formData);
    cargar();
  }

  // Corrige los datos de un ejercicio ya creado (p.ej. un typo en el
  // título o la duración) — por si te equivocas al darlo de alta.
  async function guardarEdicionEjercicio(datos) {
    await api.put(`/ejercicios/${ejercicioId}`, datos);
    setEditando(false);
    cargar();
  }

  async function alternarDestacado() {
    await api.put(`/ejercicios/${ejercicioId}/destacado`, { destacado: !ejercicio.destacado });
    cargar();
  }

  if (cargando) return <p className="cargando">Cargando…</p>;
  if (error) return <p className="error">{error}</p>;
  if (!ejercicio) return null;

  const d = ejercicio.detalle || {};
  const listaConTitulo = (titulo, lista) => lista?.length > 0 && (
    <div className="bloque-ficha">
      <h3 style={{ marginTop: 0 }}>{titulo}</h3>
      <ul className="lista-dashboard">
        {lista.map((item, i) => <li key={i}>{item}</li>)}
      </ul>
    </div>
  );

  return (
    <div className="pantalla-ejercicio-detalle">
      <button className="boton-enlace" onClick={onVolver}>‹ Volver al banco de ejercicios</button>
      <CabeceraInforme titulo="Ejercicio" subtitulo={ejercicio.titulo} />

      <div className="cabecera">
        <h1>{ejercicio.titulo} {ejercicio.destacado && <span title="Ejercicio destacado">🐯</span>}</h1>
        <div className="acciones-fila">
          <BotonInforme titulo={`ejercicio ${ejercicio.titulo}`} />
          {esDireccion && (
            <button onClick={alternarDestacado}>{ejercicio.destacado ? '🐯 Quitar destacado' : '☆ Marcar destacado'}</button>
          )}
          <button onClick={() => setEditando((v) => !v)}>{editando ? 'Cancelar' : '✎ Editar datos'}</button>
          <button className="boton-peligro" onClick={onEliminar}>Eliminar ejercicio</button>
        </div>
      </div>

      {editando && <FormularioEditarEjercicio ejercicio={ejercicio} onGuardar={guardarEdicionEjercicio} />}

      {ejercicio.descripcion && <p>{ejercicio.descripcion}</p>}
      <p className="nota">
        {ejercicio.deporteNombre}
        {ejercicio.naturaleza && ` · ${ejercicio.naturaleza}`}
        {ejercicio.tipologia && ` · ${ejercicio.tipologia}`}
        {ejercicio.categoriaEdad && ` · ${ejercicio.categoriaEdad}`}
        {ejercicio.espacio && ` · ${ejercicio.espacio}`}
        {ejercicio.numJugadores && ` · ${ejercicio.numJugadores} jugadores`}
        {ejercicio.duracionMin && ` · ${ejercicio.duracionMin} min`}
        {d.series && ` · Series: ${d.series}`}
        {d.intensidad && ` · Intensidad: ${d.intensidad}`}
      </p>
      <p className="nota">
        {[d.enfoque, d.especificidad, d.momento, d.modalidad, d.sistema, d.parteSesion].filter(Boolean).join(' · ')}
      </p>

      {ejercicio.pdfUrl && (
        <div className="bloque-ficha">
          <h2>📄 Ficha del ejercicio</h2>
          <iframe
            className="pdf-ficha-ejercicio"
            src={urlMedia(ejercicio.pdfUrl)}
            title={`Ficha en PDF de ${ejercicio.titulo}`}
          />
          <p className="nota" style={{ marginTop: 6 }}>
            ¿No se ve bien aquí dentro?{' '}
            <a href={urlMedia(ejercicio.pdfUrl)} target="_blank" rel="noreferrer">Ábrela en una pestaña nueva</a>.
          </p>
        </div>
      )}

      <div className="bloque-ficha">
        <h2>📐 Esquema visual</h2>
        {ejercicio.imagenUrl ? (
          <img src={urlMedia(ejercicio.imagenUrl)} alt="Esquema del ejercicio" className="esquema-ejercicio-grande" />
        ) : (
          <p className="nota">Todavía no se ha subido un esquema/pizarra táctica para este ejercicio.</p>
        )}
        <label style={{ marginTop: 10 }}>
          {ejercicio.imagenUrl ? 'Cambiar imagen del esquema' : 'Subir imagen del esquema'}
          <input
            type="file" accept="image/*"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) subirEsquema(f); e.target.value = ''; }}
          />
        </label>
      </div>

      {ejercicio.videoUrl && (
        <div className="bloque-ficha">
          <h2>🎥 Vídeo</h2>
          <p className="nota" style={{ marginBottom: 10 }}>
            El vídeo no se carga hasta que pulsas el botón, para no ralentizar la ficha.
          </p>
          <BotonVerVideo videoUrl={ejercicio.videoUrl} titulo={ejercicio.titulo} className="boton-ver-video" etiqueta="▶ Ver vídeo" />
        </div>
      )}

      {listaConTitulo('🎯 Objetivos', d.objetivos)}
      {listaConTitulo('📏 Reglas', d.reglas)}
      {listaConTitulo('🗣️ Consignas', d.consignas)}
      {listaConTitulo('🔁 Variantes', d.variantes)}
      {listaConTitulo('🎒 Material', d.material)}
      {d.autoria && <p className="nota" style={{ fontSize: 12 }}>{d.autoria}</p>}

      <h2>Vídeos</h2>
      {ejercicio.videos.length === 0 ? (
        <p className="nota">Todavía no hay ningún vídeo vinculado.</p>
      ) : (
        <ul className="lista-dashboard lista-videos-ejercicio" style={{ marginBottom: 16 }}>
          {ejercicio.videos.map((v) => (
            <li key={v.id} className="fila-video-ejercicio">
              {v.imagenGeneradaUrl && (
                <img src={urlMedia(v.imagenGeneradaUrl)} alt="" className="miniatura-video-ejercicio" />
              )}
              <div>
                <a href={v.urlOriginal} target="_blank" rel="noreferrer">{v.titulo || v.urlOriginal}</a>
                <span className="nota"> — {v.plataforma}{v.autor ? ` · ${v.autor}` : ''}</span>
                <div className="acciones-fila" style={{ marginTop: 4 }}>
                  <label className="boton-enlace" style={{ cursor: 'pointer' }}>
                    {v.imagenGeneradaUrl ? 'Cambiar miniatura' : 'Subir miniatura'}
                    <input
                      type="file" accept="image/*" style={{ display: 'none' }}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) subirMiniaturaVideo(v.id, f); e.target.value = ''; }}
                    />
                  </label>
                  <button className="boton-enlace" onClick={() => eliminarVideo(v.id)}>quitar</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <FormularioVideo onAnadir={anadirVideo} />
    </div>
  );
}

// Vídeo bajo demanda: con 350 ejercicios en el banco, tener un <video> de
// cada uno cargado a la vez (como se hizo antes) satura la red y ralentiza
// la app entera — el propio navegador pide los metadatos de cada vídeo en
// cuanto aparece en pantalla, aunque no se reproduzca. Este botón no monta
// el reproductor hasta que se pulsa, así que nunca hay más de un vídeo
// cargado a la vez (uno por ficha abierta). La imagen del esquema y la
// ficha en PDF, al ser ligeras, se siguen viendo directamente.
function BotonVerVideo({ videoUrl, titulo, className = 'boton-ver-video', etiqueta = '🎥 Ver vídeo' }) {
  const [abierto, setAbierto] = useState(false);
  if (!videoUrl) return null;
  return (
    <>
      <button
        type="button" className={className}
        onClick={(ev) => { ev.stopPropagation(); setAbierto(true); }}
      >
        {etiqueta}
      </button>
      {abierto && (
        <div className="modal-video-fondo" onClick={() => setAbierto(false)}>
          <div className="modal-video-caja" onClick={(ev) => ev.stopPropagation()}>
            <button type="button" className="modal-video-cerrar" onClick={() => setAbierto(false)}>✕ Cerrar</button>
            <video className="modal-video-reproductor" controls autoPlay src={urlMedia(videoUrl)} />
            {titulo && <p className="modal-video-titulo">{titulo}</p>}
          </div>
        </div>
      )}
    </>
  );
}

function FormularioVideo({ onAnadir }) {
  const [titulo, setTitulo] = useState('');
  const [urlOriginal, setUrlOriginal] = useState('');
  const [plataforma, setPlataforma] = useState('instagram');
  const [autor, setAutor] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function manejarEnvio(evento) {
    evento.preventDefault();
    if (!urlOriginal) return;
    setError('');
    setEnviando(true);
    try {
      await onAnadir({ titulo: titulo || undefined, urlOriginal, plataforma, autor: autor || undefined });
      setTitulo('');
      setUrlOriginal('');
      setAutor('');
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="barra-filtros" onSubmit={manejarEnvio}>
      <input placeholder="Enlace (Instagram/TikTok…)" value={urlOriginal} onChange={(e) => setUrlOriginal(e.target.value)} required />
      <select value={plataforma} onChange={(e) => setPlataforma(e.target.value)}>
        <option value="instagram">Instagram</option>
        <option value="tiktok">TikTok</option>
        <option value="otro">Otro</option>
      </select>
      <input placeholder="Título (opcional)" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      <input placeholder="Autor (opcional)" value={autor} onChange={(e) => setAutor(e.target.value)} />
      <button type="submit" disabled={enviando}>{enviando ? 'Añadiendo…' : 'Añadir vídeo'}</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
