// Sesiones — antes era la pestaña "📋 Lista de sesiones" dentro de
// Asistencia; se separa en su propio apartado del menú (Planificación
// deportiva) para que crear/cancelar/editar sesiones no quede escondido
// dentro de la pantalla de asistencia. Reutiliza el mismo componente
// AsistenciaEquipo que ya existía (alta/baja de sesiones + pasar lista
// sesión a sesión) — no se reinventa nada, solo se hace alcanzable por
// su cuenta, igual que ya se hizo en su día con Asistencia.jsx.
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AsistenciaEquipo } from './Equipos';
import { CabeceraInforme, BotonInforme } from '../components/Informe';

const PUEDE_MARCAR = ['administrador', 'direccion_deportiva', 'coordinador', 'entrenador', 'monitor'];

export default function Sesiones() {
  const { tieneRol } = useAuth();
  const puedeMarcar = tieneRol(...PUEDE_MARCAR);

  const [equipos, setEquipos] = useState([]);
  const [temporadaId, setTemporadaId] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function cargar() {
      setCargando(true);
      try {
        const temporadas = await api.get('/temporadas');
        const principal = temporadas.find((t) => t.esPrincipal) || temporadas[0];
        if (principal) setTemporadaId(principal.id);
        const listaEquipos = await api.get(`/equipos${principal ? `?temporadaId=${principal.id}` : ''}`);
        setEquipos(listaEquipos);
        if (listaEquipos.length > 0) setEquipoId(listaEquipos[0].id);
        setError('');
      } catch (err) {
        setError(err.message);
      } finally {
        setCargando(false);
      }
    }
    cargar();
  }, []);

  const equipoActual = equipos.find((eq) => eq.id === equipoId);

  return (
    <div className="pantalla-sesiones">
      <CabeceraInforme titulo="Informe de sesiones" subtitulo={equipoActual ? `${equipoActual.nombre} · ${equipoActual.deporteNombre}` : ''} />
      <div className="cabecera">
        <div>
          <h1>Sesiones</h1>
          <p className="subtitulo">Crea, cancela y edita las sesiones de cada equipo, y pasa lista sesión a sesión.</p>
        </div>
        {equipoId && (
          <div className="acciones-fila">
            <BotonInforme titulo={`sesiones ${equipoActual?.nombre || ''}`} />
          </div>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      {cargando ? (
        <p className="cargando">Cargando…</p>
      ) : equipos.length === 0 ? (
        <p className="nota">No tienes equipos asignados esta temporada.</p>
      ) : (
        <>
          <div className="barra-filtros" style={{ marginBottom: 16 }}>
            <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)}>
              {equipos.map((eq) => (
                <option key={eq.id} value={eq.id}>{eq.nombre} · {eq.deporteNombre}</option>
              ))}
            </select>
          </div>
          {equipoId && (
            <div className="bloque-ficha">
              <AsistenciaEquipo equipoId={equipoId} temporadaId={temporadaId} puedeGestionar={puedeMarcar} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
