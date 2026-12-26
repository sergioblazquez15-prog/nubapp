// Informes de partido — listado pensado para ir a rellenar o repasar el
// informe visual de cada partido (no para gestionar el calendario, que
// ya tiene su propio apartado en Competición). Los partidos más
// recientes primero, con un enlace directo a su informe.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { CabeceraInforme } from '../components/Informe';

export default function InformesPartido() {
  const [temporadas, setTemporadas] = useState([]);
  const [temporadaId, setTemporadaId] = useState('');
  const [equipos, setEquipos] = useState([]);
  const [equipoFiltroId, setEquipoFiltroId] = useState('');
  const [partidos, setPartidos] = useState([]);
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
      .then((lista) => setEquipos(lista.filter((e) => e.deporteTipo === 'equipo')))
      .catch(() => {});
  }, [temporadaId]);

  useEffect(() => {
    if (!temporadaId) return;
    setCargando(true);
    const parametros = new URLSearchParams({ temporadaId });
    if (equipoFiltroId) parametros.set('equipoId', equipoFiltroId);
    api.get(`/partidos?${parametros.toString()}`)
      .then((lista) => {
        const ordenados = [...lista].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
        setPartidos(ordenados);
        setError('');
      })
      .catch((err) => setError(err.message))
      .finally(() => setCargando(false));
  }, [temporadaId, equipoFiltroId]);

  return (
    <div className="pantalla-informes-partido">
      <CabeceraInforme titulo="Informes de partido" subtitulo="El informe visual de cada partido: convocatoria, formación, valoraciones y análisis." />
      <div className="barra-migas">Planificación deportiva / Informes de partido</div>

      <div className="filtros-informe" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '14px 0' }}>
        <select value={temporadaId} onChange={(e) => setTemporadaId(e.target.value)}>
          {temporadas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
        <select value={equipoFiltroId} onChange={(e) => setEquipoFiltroId(e.target.value)}>
          <option value="">Todos los equipos</option>
          {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </select>
      </div>

      {error && <p className="error">{error}</p>}
      {cargando ? (
        <p className="cargando">Cargando…</p>
      ) : partidos.length === 0 ? (
        <p className="nota">Todavía no hay partidos registrados.</p>
      ) : (
        <div className="tabla-partidos">
          {partidos.map((p) => (
            <div key={p.id} className="fila-partido-lista">
              {p.escudoRival ? (
                <img src={p.escudoRival} alt="" className="escudo-mini-club" style={{ objectFit: 'cover' }} />
              ) : (
                <span className="escudo-mini-club">{(p.rival || '?').slice(0, 2).toUpperCase()}</span>
              )}
              <div className="info-fila-partido">
                <div style={{ fontWeight: 600 }}>
                  {p.equipoNombre ? <span className="equipo-del-partido">{p.equipoNombre} · </span> : null}
                  vs {p.rival}
                </div>
                <div className="nota" style={{ marginTop: 2 }}>
                  {p.fecha?.slice(0, 10)}{(p.competicionNombre || p.competicion) ? ` — ${p.competicionNombre || p.competicion}` : ''}
                </div>
              </div>
              <span className="resultado-fila-partido">
                {p.jugado || p.enDirecto ? `${p.resultadoPropio ?? 0} - ${p.resultadoRival ?? 0}` : '—'}
              </span>
              <div className="acciones-fila">
                <Link to={`/partidos/${p.id}/informe`} className="boton-outline-dorado" style={{ textDecoration: 'none' }}>
                  📄 Ver informe
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
