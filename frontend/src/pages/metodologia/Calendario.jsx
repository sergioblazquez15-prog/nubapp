// Planificación general › Calendario: el calendario de conceptos que
// pidió Sergio — por equipo (cada entrenador lleva el suyo; dirección
// deportiva ve y edita el de todos), con un concepto general del mes y
// matices por semana, y desde aquí se programan las sesiones reales
// (al pulsar "+" en un día se crea la sesión de ese equipo ese día y se
// abre el Diseño de sesión para rellenarla).
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

function aISO(fecha) {
  return fecha.toISOString().slice(0, 10);
}

// Construye la cuadrícula del mes: semanas completas (lunes a domingo)
// que cubren todos los días de ese mes.
function construirCuadricula(anio, mes) {
  const primerDiaMes = new Date(Date.UTC(anio, mes - 1, 1));
  const diaSemanaPrimer = (primerDiaMes.getUTCDay() + 6) % 7; // 0 = lunes
  const inicio = new Date(primerDiaMes);
  inicio.setUTCDate(inicio.getUTCDate() - diaSemanaPrimer);

  const ultimoDiaMes = new Date(Date.UTC(anio, mes, 0));
  const diaSemanaUltimo = (ultimoDiaMes.getUTCDay() + 6) % 7;
  const fin = new Date(ultimoDiaMes);
  fin.setUTCDate(fin.getUTCDate() + (6 - diaSemanaUltimo));

  const semanas = [];
  let cursor = new Date(inicio);
  while (cursor <= fin) {
    const semana = [];
    for (let i = 0; i < 7; i++) {
      semana.push({
        fecha: new Date(cursor),
        esDelMes: cursor.getUTCMonth() === mes - 1,
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    semanas.push(semana);
  }
  return semanas;
}

export default function Calendario() {
  const navigate = useNavigate();
  const hoy = new Date();

  const [temporadas, setTemporadas] = useState([]);
  const [temporadaId, setTemporadaId] = useState('');
  const [equipos, setEquipos] = useState([]);
  const [equipoId, setEquipoId] = useState('');
  const [anio, setAnio] = useState(hoy.getFullYear());
  const [mes, setMes] = useState(hoy.getMonth() + 1);

  const [conceptoMes, setConceptoMes] = useState(null); // { id, contenido } | null
  const [conceptosSemana, setConceptosSemana] = useState({}); // semanaInicioISO -> { id, contenido }
  const [sesiones, setSesiones] = useState([]);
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
      .then((lista) => {
        setEquipos(lista);
        setEquipoId((actual) => (lista.some((e) => e.id === actual) ? actual : (lista[0]?.id || '')));
      })
      .catch(() => {});
  }, [temporadaId]);

  async function cargar() {
    if (!equipoId || !temporadaId) return;
    setCargando(true);
    try {
      const [mensuales, semanales, listaSesiones, listaPartidos] = await Promise.all([
        api.get(`/planificaciones?equipoId=${equipoId}&temporadaId=${temporadaId}`),
        api.get(`/planificaciones/semanales?equipoId=${equipoId}&temporadaId=${temporadaId}`),
        api.get(`/sesiones?equipoId=${equipoId}&temporadaId=${temporadaId}`),
        api.get(`/partidos?equipoId=${equipoId}&temporadaId=${temporadaId}`),
      ]);
      setConceptoMes(mensuales.find((m) => m.anio === anio && m.mes === mes) || null);
      const mapaSemanas = {};
      semanales.forEach((s) => { mapaSemanas[s.semanaInicio?.slice(0, 10)] = s; });
      setConceptosSemana(mapaSemanas);
      setSesiones(listaSesiones);
      setPartidos(listaPartidos);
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
  }, [equipoId, temporadaId, anio, mes]);

  async function guardarConceptoMes(contenido) {
    try {
      await api.put('/planificaciones', { equipoId, temporadaId, anio, mes, contenido });
      setConceptoMes({ contenido });
    } catch (err) {
      setError(err.message);
    }
  }

  async function guardarConceptoSemana(semanaInicioISO, contenido) {
    try {
      await api.put('/planificaciones/semanales', { equipoId, temporadaId, semanaInicio: semanaInicioISO, contenido });
      setConceptosSemana((actual) => ({ ...actual, [semanaInicioISO]: { contenido } }));
    } catch (err) {
      setError(err.message);
    }
  }

  async function crearSesionDia(fechaISO) {
    try {
      const { id } = await api.post('/sesiones', { equipoId, temporadaId, fecha: fechaISO });
      navigate(`/sesiones/${id}/diseno`);
    } catch (err) {
      setError(err.message);
    }
  }

  const semanas = construirCuadricula(anio, mes);
  const sesionesPorDia = {};
  sesiones.forEach((s) => {
    const clave = s.fecha?.slice(0, 10);
    if (!clave) return;
    (sesionesPorDia[clave] ||= []).push(s);
  });
  const partidosPorDia = {};
  partidos.forEach((p) => {
    const clave = p.fecha?.slice(0, 10);
    if (!clave) return;
    (partidosPorDia[clave] ||= []).push(p);
  });

  return (
    <div className="pantalla-calendario-planificacion">
      <div className="filtros-informe" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
        <select value={temporadaId} onChange={(e) => setTemporadaId(e.target.value)}>
          {temporadas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
        <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)}>
          {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </select>
        <select value={mes} onChange={(e) => setMes(Number(e.target.value))}>
          {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select value={anio} onChange={(e) => setAnio(Number(e.target.value))}>
          {[hoy.getFullYear() - 1, hoy.getFullYear(), hoy.getFullYear() + 1].map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      {error && <p className="error">{error}</p>}
      {equipos.length === 0 ? (
        <p className="nota">No tienes equipos asignados esta temporada.</p>
      ) : (
        <>
          <div className="cal-concepto-mes">
            <label>Concepto del mes ({MESES[mes - 1]})</label>
            <textarea
              key={`${equipoId}-${anio}-${mes}`}
              defaultValue={conceptoMes?.contenido || ''}
              placeholder="Ej: Posesión y salida de balón en corto"
              onBlur={(e) => guardarConceptoMes(e.target.value)}
            />
          </div>

          {cargando ? (
            <p className="cargando">Cargando…</p>
          ) : (
            <div className="cal-cuadricula">
              <div className="cal-fila-cabecera">
                {DIAS_SEMANA.map((d) => <div key={d} className="cal-cabecera-dia">{d}</div>)}
              </div>
              {semanas.map((semana, iSemana) => {
                const semanaInicioISO = aISO(semana[0].fecha);
                const concepto = conceptosSemana[semanaInicioISO];
                return (
                  <div key={iSemana} className="cal-semana">
                    <div className="cal-banner-semana">
                      <input
                        key={semanaInicioISO}
                        defaultValue={concepto?.contenido || ''}
                        placeholder="Concepto de esta semana…"
                        onBlur={(e) => guardarConceptoSemana(semanaInicioISO, e.target.value)}
                      />
                    </div>
                    <div className="cal-fila-dias">
                      {semana.map((dia) => {
                        const fechaISO = aISO(dia.fecha);
                        const sesionesDia = sesionesPorDia[fechaISO] || [];
                        const partidosDia = partidosPorDia[fechaISO] || [];
                        return (
                          <div key={fechaISO} className={`cal-celda-dia${dia.esDelMes ? '' : ' fuera-de-mes'}${partidosDia.length > 0 ? ' cal-dia-con-partido' : ''}`}>
                            <div className="cal-numero-dia">{dia.fecha.getUTCDate()}</div>
                            {partidosDia.map((p) => (
                              <button
                                key={p.id} type="button" className="cal-chip-partido"
                                onClick={() => navigate(`/partidos/${p.id}/directo`)}
                                title={`Partido ${p.localVisitante === 'local' ? 'en casa' : 'fuera'} vs ${p.rival}${p.hora ? ` · ${p.hora.slice(0, 5)}` : ''}`}
                              >
                                ★ {p.hora ? p.hora.slice(0, 5) : ''} vs {p.rival}
                              </button>
                            ))}
                            {sesionesDia.map((s) => (
                              <button
                                key={s.id} type="button" className="cal-chip-sesion"
                                onClick={() => navigate(`/sesiones/${s.id}/diseno`)}
                              >
                                {s.horaInicio ? s.horaInicio.slice(0, 5) : '🗒️'} {s.titulo || 'Sesión'}
                              </button>
                            ))}
                            <button type="button" className="cal-boton-anadir" onClick={() => crearSesionDia(fechaISO)}>
                              + Sesión
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
