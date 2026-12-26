// Estadísticas — tarjetas visuales (PJ/PG/PE/PP/GF/GC/tarjetas) de UN
// equipo, filtrables por Total / Amistosos / Competición (por defecto se
// ven las de competición, tal y como lo pidió Sergio). Si el equipo
// juega alguna competición no amistosa, enlaza también a su Clasificación.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { CabeceraInforme } from '../components/Informe';

const FILTROS = [
  { id: 'competicion', etiqueta: 'Competición' },
  { id: 'amistosos', etiqueta: 'Amistosos' },
  { id: 'total', etiqueta: 'Total' },
];

export default function Estadisticas() {
  const [temporadas, setTemporadas] = useState([]);
  const [temporadaId, setTemporadaId] = useState('');
  const [equipos, setEquipos] = useState([]);
  const [equipoId, setEquipoId] = useState('');
  const [tipo, setTipo] = useState('competicion');
  const [stats, setStats] = useState(null);
  const [competiciones, setCompeticiones] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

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
    Promise.all([
      api.get(`/partidos/estadisticas?equipoId=${equipoId}&temporadaId=${temporadaId}&tipo=${tipo}`),
      api.get(`/competiciones?equipoId=${equipoId}&temporadaId=${temporadaId}`),
    ])
      .then(([est, comps]) => {
        setStats(est);
        setCompeticiones(comps.filter((c) => c.tipo !== 'amistoso'));
        setError('');
      })
      .catch((err) => setError(err.message))
      .finally(() => setCargando(false));
  }, [equipoId, temporadaId, tipo]);

  const equipoActual = equipos.find((e) => e.id === equipoId);

  return (
    <div className="pantalla-estadisticas">
      <CabeceraInforme titulo="Estadísticas" subtitulo="Partidos jugados, resultados y tarjetas de cada equipo." />
      <div className="barra-migas"><Link to="/partidos-competicion">Competición</Link> / Estadísticas</div>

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
      ) : (
        <>
          <div className="estlg-seg-filtro">
            {FILTROS.map((f) => (
              <button key={f.id} className={tipo === f.id ? 'on' : ''} onClick={() => setTipo(f.id)}>{f.etiqueta}</button>
            ))}
          </div>

          {cargando || !stats ? (
            <p className="cargando">Cargando…</p>
          ) : (
            <>
              <div className="estlg-tarjetas-grid">
                <TarjetaStat etiqueta="Jugados" valor={stats.jugados} />
                <TarjetaStat etiqueta="Ganados" valor={stats.ganados} clase="ok" />
                <TarjetaStat etiqueta="Empatados" valor={stats.empatados} />
                <TarjetaStat etiqueta="Perdidos" valor={stats.perdidos} clase="mal" />
                <TarjetaStat etiqueta="Goles a favor" valor={stats.favor} />
                <TarjetaStat etiqueta="Goles en contra" valor={stats.contra} />
                <TarjetaStat etiqueta="Tarjetas amarillas" valor={stats.amarillas} icono="🟨" />
                <TarjetaStat etiqueta="Tarjetas rojas" valor={stats.rojas} icono="🟥" />
              </div>

              {competiciones.length > 0 && (
                <div className="estlg-enlaces-clasificacion">
                  {competiciones.map((c) => (
                    <Link key={c.id} to={`/clasificacion?competicionId=${c.id}`} className="boton-outline-dorado" style={{ textDecoration: 'none' }}>
                      Ver clasificación de {c.nombre} →
                    </Link>
                  ))}
                </div>
              )}
              {equipoActual && (
                <p className="nota" style={{ marginTop: 10 }}>
                  Fútbol/baloncesto profesional aparte, no todos los datos que publica la RFFM (posesión, tiros, etc.) están disponibles automáticamente; estas estadísticas usan lo que ya se registra en NUBAPP (resultados y eventos de cada partido).
                </p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function TarjetaStat({ etiqueta, valor, clase = '', icono }) {
  return (
    <div className={`estlg-tarjeta ${clase}`}>
      <div className="valor">{icono ? `${icono} ` : ''}{valor}</div>
      <div className="etiqueta">{etiqueta}</div>
    </div>
  );
}
