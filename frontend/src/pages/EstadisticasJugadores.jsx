// Estadísticas de jugadores — de un vistazo, toda la plantilla de un
// equipo: convocado, jugados, minutos, goles y tarjetas de cada uno (lo
// pidió Sergio para verlo "muy visual" dentro de Datos plantilla). Pincha
// en un jugador y te lleva a su ficha individual. Los datos salen de los
// Informes de partido (convocatoria + eventos de cada partido), igual que
// el bloque de estadísticas que se ve también en la ficha de cada jugador.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../api/client';
import { CabeceraInforme } from '../components/Informe';

const COLUMNAS = [
  { id: 'convocatorias', etiqueta: 'Convocado' },
  { id: 'jugados', etiqueta: 'Jugados' },
  { id: 'minutos', etiqueta: 'Minutos' },
  { id: 'goles', etiqueta: 'Goles' },
  { id: 'amarillas', etiqueta: '🟨' },
  { id: 'rojas', etiqueta: '🟥' },
];

export default function EstadisticasJugadores() {
  const navigate = useNavigate();
  const [temporadas, setTemporadas] = useState([]);
  const [temporadaId, setTemporadaId] = useState('');
  const [equipos, setEquipos] = useState([]);
  const [equipoId, setEquipoId] = useState('');
  const [jugadores, setJugadores] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [orden, setOrden] = useState({ col: 'goles', dir: 'desc' });

  useEffect(() => {
    api.get('/temporadas').then((lista) => {
      setTemporadas(lista);
      const principal = lista.find((t) => t.esPrincipal) || lista[0];
      if (principal) setTemporadaId(principal.id);
    }).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!temporadaId) return;
    api.get(`/equipos?temporadaId=${temporadaId}&estado=activo`)
      .then((lista) => {
        const deEquipo = lista.filter((e) => e.deporteTipo === 'equipo');
        setEquipos(deEquipo);
        setEquipoId((actual) => (deEquipo.some((e) => e.id === actual) ? actual : (deEquipo[0]?.id || '')));
      })
      .catch(() => {});
  }, [temporadaId]);

  useEffect(() => {
    if (!equipoId || !temporadaId) return;
    setCargando(true);
    api.get(`/partidos/estadisticas-jugadores?equipoId=${equipoId}&temporadaId=${temporadaId}`)
      .then((lista) => { setJugadores(lista); setError(''); })
      .catch((err) => setError(err.message))
      .finally(() => setCargando(false));
  }, [equipoId, temporadaId]);

  const ordenados = useMemo(() => {
    const copia = [...jugadores];
    copia.sort((a, b) => {
      const va = a[orden.col] ?? 0;
      const vb = b[orden.col] ?? 0;
      if (va === vb) return `${a.apellidos} ${a.nombre}`.localeCompare(`${b.apellidos} ${b.nombre}`);
      return orden.dir === 'desc' ? vb - va : va - vb;
    });
    return copia;
  }, [jugadores, orden]);

  function cambiarOrden(col) {
    setOrden((actual) => (actual.col === col ? { col, dir: actual.dir === 'desc' ? 'asc' : 'desc' } : { col, dir: 'desc' }));
  }

  const destacados = useMemo(() => {
    if (jugadores.length === 0) return null;
    const porGoles = [...jugadores].sort((a, b) => b.goles - a.goles)[0];
    const porMinutos = [...jugadores].sort((a, b) => b.minutos - a.minutos)[0];
    const porJugados = [...jugadores].sort((a, b) => b.jugados - a.jugados)[0];
    return { porGoles, porMinutos, porJugados };
  }, [jugadores]);

  return (
    <div className="pantalla-estadisticas-jugadores">
      <CabeceraInforme titulo="Estadísticas de jugadores" subtitulo="Convocatorias, minutos, goles y tarjetas de cada jugador, calculado a partir de los Informes de partido." />
      <div className="barra-migas"><Link to="/deportistas">Fichas individuales</Link> / Estadísticas de jugadores</div>

      <div className="filtros-informe" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '14px 0' }}>
        <select value={temporadaId} onChange={(e) => setTemporadaId(e.target.value)}>
          {temporadas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
        <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)}>
          {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </select>
      </div>

      {error && <p className="error">{error}</p>}

      {equipos.length === 0 ? (
        <p className="nota">No hay equipos de deporte de equipo esta temporada.</p>
      ) : cargando ? (
        <p className="cargando">Cargando…</p>
      ) : jugadores.length === 0 ? (
        <p className="nota">Esta plantilla no tiene jugadores todavía.</p>
      ) : (
        <>
          {destacados && (
            <div className="estj-destacados">
              <TarjetaDestacado icono="⚽" etiqueta="Máximo goleador" jugador={destacados.porGoles} valor={destacados.porGoles.goles} unidad={destacados.porGoles.goles === 1 ? 'gol' : 'goles'} onClick={() => navigate(`/deportistas/${destacados.porGoles.deportistaId}`)} />
              <TarjetaDestacado icono="⏱️" etiqueta="Más minutos" jugador={destacados.porMinutos} valor={destacados.porMinutos.minutos} unidad="min" onClick={() => navigate(`/deportistas/${destacados.porMinutos.deportistaId}`)} />
              <TarjetaDestacado icono="📋" etiqueta="Más partidos jugados" jugador={destacados.porJugados} valor={destacados.porJugados.jugados} unidad={destacados.porJugados.jugados === 1 ? 'partido' : 'partidos'} onClick={() => navigate(`/deportistas/${destacados.porJugados.deportistaId}`)} />
            </div>
          )}

          <div className="estj-tabla-wrap">
            <table className="estj-tabla">
              <thead>
                <tr>
                  <th>Jugador</th>
                  {COLUMNAS.map((c) => (
                    <th key={c.id} className="centro ordenable" onClick={() => cambiarOrden(c.id)}>
                      {c.etiqueta} {orden.col === c.id ? (orden.dir === 'desc' ? '▼' : '▲') : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ordenados.map((j) => {
                  const porcentajeJugado = j.convocatorias > 0 ? Math.round((j.jugados / j.convocatorias) * 100) : 0;
                  return (
                    <tr key={j.deportistaId} className="estj-fila" onClick={() => navigate(`/deportistas/${j.deportistaId}`)}>
                      <td>
                        <span className="estj-dorsal">{j.dorsal ?? '–'}</span>
                        {j.nombre} {j.apellidos}
                      </td>
                      <td className="centro">{j.convocatorias}</td>
                      <td className="centro">
                        <div className="estj-barra-jugados" title={`${j.jugados} de ${j.convocatorias} convocatorias`}>
                          <div className="estj-barra-jugados-relleno" style={{ width: `${porcentajeJugado}%` }} />
                          <span>{j.jugados}</span>
                        </div>
                      </td>
                      <td className="centro">{j.minutos > 0 ? j.minutos : '–'}</td>
                      <td className="centro"><span className={j.goles > 0 ? 'estj-numero-destacado' : ''}>{j.goles}</span></td>
                      <td className="centro">{j.amarillas > 0 ? <span className="estj-chip amarilla">{j.amarillas}</span> : '–'}</td>
                      <td className="centro">{j.rojas > 0 ? <span className="estj-chip roja">{j.rojas}</span> : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="nota" style={{ marginTop: 10 }}>
            Los minutos se sugieren solos a partir de la convocatoria de cada Informe de partido (titular = partido completo, suplente = 0); si alguien entró o salió a mitad de partido, el entrenador corrige su número de minutos desde ese Informe.
          </p>
        </>
      )}
    </div>
  );
}

function TarjetaDestacado({ icono, etiqueta, jugador, valor, unidad, onClick }) {
  if (!jugador || valor <= 0) return null;
  return (
    <div className="estj-destacado" onClick={onClick}>
      <div className="estj-destacado-icono">{icono}</div>
      <div>
        <div className="estj-destacado-etiqueta">{etiqueta}</div>
        <div className="estj-destacado-nombre">{jugador.nombre} {jugador.apellidos}</div>
        <div className="estj-destacado-valor">{valor} {unidad}</div>
      </div>
    </div>
  );
}
