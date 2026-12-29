// Estadísticas de equipo: partidos y resultados (deportes de equipo:
// fútbol, baloncesto...). Mismo criterio de visibilidad que en
// equipos.js: administrador/dirección deportiva ven y gestionan todos los
// partidos; coordinador también gestiona; entrenador/monitor solo ven y
// editan los partidos de SU equipo (los que tiene asignados en
// equipo_personal).
//
// Directo (v2, a partir de las capturas de referencia que pasó Sergio):
// además del feed de eventos, ahora hay una convocatoria/alineación por
// partido (para poder atribuir cada acción a un jugador), un cronómetro
// real con partes de duración configurable por el entrenador, más tipos
// de acción (tiros con "ocasión clara", posesión, faltas y córners a
// favor/en contra) y un resumen agregado (para el descanso o cuando se
// quiera). El minuto de cada evento se calcula en el servidor a partir
// del cronómetro — el entrenador no lo escribe a mano, solo pulsa el
// botón de la acción en el momento en que ocurre.
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { autenticar } = require('../middleware/auth');
const { requiereRol, ACCESO_TOTAL_LECTURA, GESTION_DEPORTIVA, REDES_SOCIALES } = require('../middleware/permisos');

function filaAPartido(fila) {
  return {
    id: fila.id,
    equipoId: fila.equipo_id,
    temporadaId: fila.temporada_id,
    fecha: fila.fecha,
    hora: fila.hora,
    rival: fila.rival,
    localVisitante: fila.local_visitante,
    competicion: fila.competicion,
    competicionId: fila.competicion_id,
    competicionNombre: fila.competicion_nombre,
    jornada: fila.jornada,
    resultadoPropio: fila.resultado_propio,
    resultadoRival: fila.resultado_rival,
    jugado: fila.jugado,
    notas: fila.notas,
    sede: fila.sede,
    escudoRival: fila.escudo_rival,
    fuenteExterna: fila.fuente_externa,
    enDirecto: fila.en_directo,
    periodo: fila.periodo,
    configuracionPartes: fila.configuracion_partes,
    parteActualIndice: fila.parte_actual_indice,
    periodoIniciadoEn: fila.periodo_iniciado_en,
    periodoSegundosAcumulados: fila.periodo_segundos_acumulados,
    posesionActual: fila.posesion_actual,
    minutoActual: calcularMinutoActual(fila),
    comentarioCierre: fila.comentario_cierre,
    formatoJugadores: fila.formato_jugadores,
    formacion: fila.formacion,
    alineacionSlots: fila.alineacion_slots,
    puntosDestacados: fila.puntos_destacados,
    puntosMejorar: fila.puntos_mejorar,
    observacionesEntrenador: fila.observaciones_entrenador,
  };
}

function filaAEvento(fila) {
  return {
    id: fila.id,
    partidoId: fila.partido_id,
    minuto: fila.minuto,
    tipo: fila.tipo,
    ocasionClara: fila.ocasion_clara,
    deportistaId: fila.deportista_id,
    deportistaNombre: fila.deportista_nombre,
    asistenciaDeportistaId: fila.asistencia_deportista_id,
    asistenciaNombre: fila.asistencia_nombre,
    deportistaSaleId: fila.deportista_sale_id,
    deportistaSaleNombre: fila.deportista_sale_nombre,
    descripcion: fila.descripcion,
    creadoEn: fila.creado_en,
  };
}

function filaAConvocado(fila) {
  return {
    id: fila.id,
    deportistaId: fila.deportista_id,
    nombre: fila.nombre,
    apellidos: fila.apellidos,
    dorsal: fila.dorsal,
    titular: fila.titular,
    valoracion: fila.valoracion,
    minutosJugados: fila.minutos_jugados,
    minutosManual: fila.minutos_manual,
    equipoOrigenId: fila.equipo_origen_id,
    equipoOrigenNombre: fila.equipo_origen_nombre,
  };
}

// Duración por defecto de un partido según el formato (7/8/11), para
// poder sugerir minutos sin depender del Directo. Son duraciones
// orientativas (categorías de base) — el entrenador siempre puede
// corregir el número de minutos de cualquier jugador a mano.
const MINUTOS_POR_FORMATO = { 7: 50, 8: 60, 11: 90 };

// Recalcula minutos_jugados de todos los convocados de un partido que NO
// tengan minutos_manual = TRUE (esos los ha corregido a mano el
// entrenador y no se tocan) — a partir de lo que ya se rellena en el
// Informe de partido (convocatoria y formato), no del Directo: un titular
// se sugiere como el partido completo, un suplente como 0 minutos. Si un
// titular fue sustituido o un suplente entró a jugar, el entrenador
// corrige el número de minutos de ESE jugador en el Informe (eso lo deja
// fijado como manual y ya no se vuelve a tocar aquí).
async function recalcularMinutos(partidoId) {
  try {
    const { rows: partidoRows } = await pool.query('SELECT formato_jugadores FROM partidos WHERE id = $1', [partidoId]);
    if (!partidoRows[0]) return;
    const totalMinutos = MINUTOS_POR_FORMATO[partidoRows[0].formato_jugadores] || MINUTOS_POR_FORMATO[11];

    const { rows: alineacion } = await pool.query(
      'SELECT deportista_id, titular FROM partidos_alineacion WHERE partido_id = $1 AND minutos_manual = FALSE',
      [partidoId]
    );
    for (const jugador of alineacion) {
      const minutos = jugador.titular ? totalMinutos : 0;
      await pool.query(
        'UPDATE partidos_alineacion SET minutos_jugados = $1 WHERE partido_id = $2 AND deportista_id = $3',
        [minutos, partidoId, jugador.deportista_id]
      );
    }
  } catch (err) {
    // No debe romper la petición principal (guardar convocatoria/formación)
    // por un fallo al recalcular minutos — se registra y ya está.
    console.error('Error al recalcular minutos jugados:', err);
  }
}

function filaANoConvocado(fila) {
  return {
    id: fila.id,
    deportistaId: fila.deportista_id,
    nombre: fila.nombre,
    apellidos: fila.apellidos,
    motivo: fila.motivo,
    motivoTexto: fila.motivo_texto,
  };
}

// Minuto de partido a partir del cronómetro: suma la duración configurada
// de las partes ya terminadas más lo transcurrido en la parte actual (que
// sigue corriendo mientras periodo_iniciado_en no sea null).
function calcularMinutoActual(partido) {
  const partes = partido.configuracion_partes;
  const indice = partido.parte_actual_indice;
  if (!Array.isArray(partes) || indice == null || !partes[indice]) return null;
  let segundosPrevios = 0;
  for (let i = 0; i < indice; i++) {
    segundosPrevios += (Number(partes[i].duracionMin) || 0) * 60;
  }
  let segundosParteActual = partido.periodo_segundos_acumulados || 0;
  if (partido.periodo_iniciado_en) {
    segundosParteActual += Math.floor((Date.now() - new Date(partido.periodo_iniciado_en).getTime()) / 1000);
  }
  return Math.floor((segundosPrevios + segundosParteActual) / 60) + 1;
}

const TIPOS_EVENTO = [
  'gol_propio', 'gol_rival',
  'tarjeta_amarilla_propio', 'tarjeta_amarilla_rival',
  'tarjeta_roja_propio', 'tarjeta_roja_rival',
  'tiro_propio', 'tiro_rival',
  'falta_favor', 'falta_contra',
  'corner_favor', 'corner_contra',
  'posesion_cambio',
  'cambio',
  'otro',
];

async function usuarioEsPersonalDelEquipo(usuarioId, equipoId) {
  const { rows } = await pool.query(
    'SELECT 1 FROM equipo_personal WHERE equipo_id = $1 AND usuario_id = $2 LIMIT 1',
    [equipoId, usuarioId]
  );
  return rows.length > 0;
}

// Un deportista con su propio login puede ver los partidos de un equipo si
// él mismo está fichado en ese equipo (para "Próximos partidos" en su
// app) - sin esto, un deportista sin ningún equipo_personal asignado (su
// caso normal) no podría ver ni sus propios partidos.
async function deportistaEsDelEquipo(deportistaId, equipoId) {
  if (!deportistaId) return false;
  const { rows } = await pool.query(
    'SELECT 1 FROM deportista_equipo_temporada WHERE deportista_id = $1 AND equipo_id = $2 LIMIT 1',
    [deportistaId, equipoId]
  );
  return rows.length > 0;
}

async function puedeVerEquipo(req, equipoId) {
  const { roles, id: usuarioId, deportistaId } = req.usuario;
  if (roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) return true;
  if (await usuarioEsPersonalDelEquipo(usuarioId, equipoId)) return true;
  return deportistaEsDelEquipo(deportistaId, equipoId);
}

// Devuelve el partido si el usuario puede GESTIONARLO (dirección
// deportiva/administrador/coordinador, o personal de ese equipo), o
// lanza {status, mensaje} si no.
async function partidoYPermisoGestion(req, partidoId) {
  const { rows } = await pool.query('SELECT * FROM partidos WHERE id = $1', [partidoId]);
  if (!rows[0]) {
    const err = new Error('Partido no encontrado');
    err.status = 404;
    throw err;
  }
  const { roles, id: usuarioId } = req.usuario;
  if (!roles.some((r) => GESTION_DEPORTIVA.includes(r))) {
    const autorizado = await usuarioEsPersonalDelEquipo(usuarioId, rows[0].equipo_id);
    if (!autorizado) {
      const err = new Error('No tienes permiso para esto');
      err.status = 403;
      throw err;
    }
  }
  return rows[0];
}

// GET /api/partidos?equipoId=&temporadaId= - listado, ordenado por fecha.
// Con equipoId: los partidos de ese equipo (comportamiento de siempre).
// Sin equipoId: los partidos de TODOS los equipos que el usuario puede
// ver (para la sección "Partidos" de Dirección deportiva) — administración
// y dirección deportiva ven los de todo el club; entrenador/monitor solo
// los de sus propios equipos.
router.get('/', autenticar, async (req, res) => {
  const { equipoId, temporadaId } = req.query;
  if (equipoId) {
    if (!(await puedeVerEquipo(req, equipoId))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    const condiciones = ['p.equipo_id = $1'];
    const parametros = [equipoId];
    if (temporadaId) {
      parametros.push(temporadaId);
      condiciones.push(`p.temporada_id = $${parametros.length}`);
    }
    // Para que "Mi app" pueda mostrar/confirmar también los partidos, se
    // añade (si el usuario es un deportista con login propio) su propia
    // confirmación previa a cada partido en la misma consulta.
    parametros.push(req.usuario.deportistaId || null);
    const marcadorDeportista = parametros.length;
    try {
      const { rows } = await pool.query(
        `SELECT p.*, c.nombre AS competicion_nombre, c.tipo AS competicion_tipo, e.nombre AS equipo_nombre,
                pc.confirmacion_previa, pc.motivo, pc.motivo_texto
         FROM partidos p
         LEFT JOIN competiciones c ON c.id = p.competicion_id
         JOIN equipos e ON e.id = p.equipo_id
         LEFT JOIN partidos_confirmacion pc ON pc.partido_id = p.id AND pc.deportista_id = $${marcadorDeportista}
         WHERE ${condiciones.join(' AND ')}
         ORDER BY (p.fecha < CURRENT_DATE),
                  CASE WHEN p.fecha >= CURRENT_DATE THEN p.fecha END ASC,
                  CASE WHEN p.fecha < CURRENT_DATE THEN p.fecha END DESC,
                  p.hora ASC NULLS LAST`,
        parametros
      );
      res.json(rows.map((f) => ({
        ...filaAPartido(f),
        equipoNombre: f.equipo_nombre,
        competicionTipo: f.competicion_tipo,
        confirmacionPrevia: f.confirmacion_previa || 'pendiente',
        motivo: f.motivo,
        motivoTexto: f.motivo_texto,
      })));
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Error al consultar los partidos' });
    }
    return;
  }

  const { roles, id: usuarioId } = req.usuario;
  const condiciones = [`dep.tipo = 'equipo'`];
  const parametros = [];
  if (temporadaId) {
    parametros.push(temporadaId);
    condiciones.push(`p.temporada_id = $${parametros.length}`);
  }
  // REDES_SOCIALES = ACCESO_TOTAL_LECTURA + community_manager: este
  // último no gestiona nada (eso lo bloquea GESTION_DEPORTIVA en las
  // rutas de escritura), pero sí necesita ver el calendario completo de
  // todos los equipos para el apartado de Redes sociales, no solo "sus"
  // equipos (no tiene ninguno asignado en equipo_personal).
  if (!roles.some((r) => REDES_SOCIALES.includes(r))) {
    parametros.push(usuarioId);
    condiciones.push(`EXISTS (SELECT 1 FROM equipo_personal ep WHERE ep.equipo_id = p.equipo_id AND ep.usuario_id = $${parametros.length})`);
  }
  try {
    const { rows } = await pool.query(
      `SELECT p.*, c.nombre AS competicion_nombre, c.tipo AS competicion_tipo, e.nombre AS equipo_nombre FROM partidos p
       JOIN equipos e ON e.id = p.equipo_id
       JOIN deportes dep ON dep.id = e.deporte_id
       LEFT JOIN competiciones c ON c.id = p.competicion_id
       WHERE ${condiciones.join(' AND ')}
       ORDER BY (p.fecha < CURRENT_DATE),
                CASE WHEN p.fecha >= CURRENT_DATE THEN p.fecha END ASC,
                CASE WHEN p.fecha < CURRENT_DATE THEN p.fecha END DESC,
                p.hora ASC NULLS LAST`,
      parametros
    );
    res.json(rows.map((f) => ({ ...filaAPartido(f), equipoNombre: f.equipo_nombre, competicionTipo: f.competicion_tipo })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar los partidos' });
  }
});

// GET /api/partidos/estadisticas?equipoId=&temporadaId= - jugados,
// ganados/empatados/perdidos y goles/puntos a favor y en contra.
// GET /api/partidos/estadisticas?equipoId=&temporadaId=&tipo=total|amistosos|competicion
// tipo por defecto es "competicion" (así lo pidió Sergio: por defecto se
// ven las de competición). "amistosos" son los partidos sin competición
// asociada o cuya competición es de tipo "amistoso"; el resto cuenta como
// "competicion". Las tarjetas salen de los mismos eventos que alimentan
// las estadísticas del jugador (partidos_eventos) — nada nuevo ahí.
router.get('/estadisticas', autenticar, async (req, res) => {
  const { equipoId, temporadaId } = req.query;
  const tipo = ['total', 'amistosos', 'competicion'].includes(req.query.tipo) ? req.query.tipo : 'competicion';
  if (!equipoId || !temporadaId) return res.status(400).json({ error: 'equipoId y temporadaId son obligatorios' });
  if (!(await puedeVerEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  let condicionTipo = '';
  if (tipo === 'amistosos') condicionTipo = `AND (p.competicion_id IS NULL OR c.tipo = 'amistoso')`;
  else if (tipo === 'competicion') condicionTipo = `AND p.competicion_id IS NOT NULL AND c.tipo != 'amistoso'`;
  try {
    const { rows } = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE p.jugado)                                          AS jugados,
         COUNT(*) FILTER (WHERE p.jugado AND p.resultado_propio > p.resultado_rival) AS ganados,
         COUNT(*) FILTER (WHERE p.jugado AND p.resultado_propio = p.resultado_rival) AS empatados,
         COUNT(*) FILTER (WHERE p.jugado AND p.resultado_propio < p.resultado_rival) AS perdidos,
         COALESCE(SUM(p.resultado_propio) FILTER (WHERE p.jugado), 0)               AS favor,
         COALESCE(SUM(p.resultado_rival) FILTER (WHERE p.jugado), 0)                AS contra,
         (SELECT COUNT(*) FROM partidos_eventos pe JOIN partidos p2 ON p2.id = pe.partido_id
            LEFT JOIN competiciones c2 ON c2.id = p2.competicion_id
            WHERE p2.equipo_id = p.equipo_id AND p2.temporada_id = p.temporada_id
              AND pe.tipo = 'tarjeta_amarilla_propio'
              ${condicionTipo.replace(/p\./g, 'p2.').replace(/c\./g, 'c2.')}
         ) AS amarillas,
         (SELECT COUNT(*) FROM partidos_eventos pe JOIN partidos p2 ON p2.id = pe.partido_id
            LEFT JOIN competiciones c2 ON c2.id = p2.competicion_id
            WHERE p2.equipo_id = p.equipo_id AND p2.temporada_id = p.temporada_id
              AND pe.tipo = 'tarjeta_roja_propio'
              ${condicionTipo.replace(/p\./g, 'p2.').replace(/c\./g, 'c2.')}
         ) AS rojas
       FROM partidos p
       LEFT JOIN competiciones c ON c.id = p.competicion_id
       WHERE p.equipo_id = $1 AND p.temporada_id = $2 ${condicionTipo}
       GROUP BY p.equipo_id, p.temporada_id`,
      [equipoId, temporadaId]
    );
    const r = rows[0] || { jugados: 0, ganados: 0, empatados: 0, perdidos: 0, favor: 0, contra: 0, amarillas: 0, rojas: 0 };
    res.json({
      tipo,
      jugados: Number(r.jugados),
      ganados: Number(r.ganados),
      empatados: Number(r.empatados),
      perdidos: Number(r.perdidos),
      favor: Number(r.favor),
      contra: Number(r.contra),
      amarillas: Number(r.amarillas || 0),
      rojas: Number(r.rojas || 0),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al calcular las estadísticas' });
  }
});

// GET /api/partidos/estadisticas-jugadores?equipoId=&temporadaId= - de un
// vistazo, para TODA la plantilla del equipo esa temporada: convocatorias,
// partidos jugados, minutos (ver recalcularMinutos: se sugieren solos a
// partir de la convocatoria del Informe de partido y el entrenador los
// corrige ahí mismo si hace falta), goles y tarjetas. Un deportista que
// nunca ha sido convocado también sale, con todo a 0 (para verlo de un
// vistazo, tal y como pidió Sergio). Mismo criterio de visibilidad que el
// resto: acceso total ve cualquier equipo, el resto solo los suyos
// (puedeVerEquipo).
router.get('/estadisticas-jugadores', autenticar, async (req, res) => {
  const { equipoId, temporadaId } = req.query;
  if (!equipoId || !temporadaId) return res.status(400).json({ error: 'equipoId y temporadaId son obligatorios' });
  if (!(await puedeVerEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    // Ojo: los goles/tarjetas se agregan en una subconsulta aparte
    // (ev, una fila por partido+deportista) antes de unirla. Si se
    // juntara partidos_eventos directamente con partidos_alineacion, un
    // jugador con, por ejemplo, un gol Y una amarilla en el mismo partido
    // generaría DOS filas por ese partido, y pa.minutos_jugados se sumaría
    // dos veces (minutos duplicados) — por eso primero se agregan los
    // eventos a una fila por partido y luego se unen una sola vez.
    const { rows } = await pool.query(
      `SELECT d.id AS deportista_id, d.nombre, d.apellidos, det.dorsal,
              COUNT(DISTINCT p.id) AS convocatorias,
              COUNT(DISTINCT p.id) FILTER (WHERE p.jugado) AS jugados,
              COALESCE(SUM(pa.minutos_jugados) FILTER (WHERE p.jugado), 0) AS minutos,
              COALESCE(SUM(ev.goles), 0) AS goles,
              COALESCE(SUM(ev.amarillas), 0) AS amarillas,
              COALESCE(SUM(ev.rojas), 0) AS rojas
       FROM deportista_equipo_temporada det
       JOIN deportistas d ON d.id = det.deportista_id
       LEFT JOIN partidos_alineacion pa ON pa.deportista_id = d.id
       LEFT JOIN partidos p ON p.id = pa.partido_id AND p.equipo_id = det.equipo_id AND p.temporada_id = det.temporada_id
       LEFT JOIN (
         SELECT partido_id, deportista_id,
                COUNT(*) FILTER (WHERE tipo = 'gol_propio') AS goles,
                COUNT(*) FILTER (WHERE tipo = 'tarjeta_amarilla_propio') AS amarillas,
                COUNT(*) FILTER (WHERE tipo = 'tarjeta_roja_propio') AS rojas
         FROM partidos_eventos
         WHERE deportista_id IS NOT NULL
         GROUP BY partido_id, deportista_id
       ) ev ON ev.partido_id = p.id AND ev.deportista_id = pa.deportista_id
       WHERE det.equipo_id = $1 AND det.temporada_id = $2 AND d.inactivo = FALSE
       GROUP BY d.id, d.nombre, d.apellidos, det.dorsal
       ORDER BY d.apellidos, d.nombre`,
      [equipoId, temporadaId]
    );
    res.json(rows.map((r) => ({
      deportistaId: r.deportista_id,
      nombre: r.nombre,
      apellidos: r.apellidos,
      dorsal: r.dorsal,
      convocatorias: Number(r.convocatorias),
      jugados: Number(r.jugados),
      minutos: Number(r.minutos),
      goles: Number(r.goles),
      amarillas: Number(r.amarillas),
      rojas: Number(r.rojas),
    })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al calcular las estadísticas de jugadores' });
  }
});

// GET /api/partidos/confirmaciones?desde=&hasta= - para cada partido de
// cada equipo que el usuario puede gestionar (todos si es
// administración/dirección deportiva, solo los suyos si es
// coordinador/entrenador/monitor) en ese rango de fechas: la plantilla
// entera dividida en quién ha confirmado, quién ha dicho que no y quién
// sigue sin contestar. Es la base de la tarjeta "Confirmaciones de la
// semana" en Inicio — mismo criterio que GET /sesiones/confirmaciones.
router.get('/confirmaciones', autenticar, async (req, res) => {
  const { desde, hasta } = req.query;
  if (!desde || !hasta) return res.status(400).json({ error: 'desde y hasta son obligatorios' });
  const { roles, id: usuarioId } = req.usuario;
  const esTotal = roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r));
  try {
    const parametros = [desde, hasta];
    let condicionEquipo = '';
    if (!esTotal) {
      parametros.push(usuarioId);
      condicionEquipo = `AND EXISTS (SELECT 1 FROM equipo_personal ep WHERE ep.equipo_id = p.equipo_id AND ep.usuario_id = $${parametros.length})`;
    }
    const { rows: partidos } = await pool.query(
      `SELECT p.id, p.equipo_id, p.fecha, p.hora, p.rival, e.nombre AS equipo_nombre
       FROM partidos p JOIN equipos e ON e.id = p.equipo_id
       WHERE p.fecha BETWEEN $1 AND $2 ${condicionEquipo}
       ORDER BY p.fecha, p.hora NULLS LAST`,
      parametros
    );
    const resultado = [];
    for (const p of partidos) {
      const { rows: plantilla } = await pool.query(
        `SELECT d.id AS deportista_id, d.nombre, d.apellidos, pc.confirmacion_previa
         FROM deportista_equipo_temporada det
         JOIN deportistas d ON d.id = det.deportista_id
         LEFT JOIN partidos_confirmacion pc ON pc.partido_id = $1 AND pc.deportista_id = d.id
         WHERE det.equipo_id = $2
         ORDER BY d.apellidos, d.nombre`,
        [p.id, p.equipo_id]
      );
      const aNombre = (f) => ({ deportistaId: f.deportista_id, nombre: f.nombre, apellidos: f.apellidos });
      resultado.push({
        id: p.id,
        tipo: 'partido',
        equipoId: p.equipo_id,
        equipoNombre: p.equipo_nombre,
        fecha: p.fecha,
        hora: p.hora,
        rival: p.rival,
        confirmados: plantilla.filter((f) => f.confirmacion_previa === 'confirmado').map(aNombre),
        rechazados: plantilla.filter((f) => f.confirmacion_previa === 'rechazado').map(aNombre),
        pendientes: plantilla.filter((f) => !f.confirmacion_previa || f.confirmacion_previa === 'pendiente').map(aNombre),
      });
    }
    res.json(resultado);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar las confirmaciones de partidos' });
  }
});

// GET /api/partidos/:id - detalle de un partido concreto (para el
// marcador en directo).
router.get('/:id', autenticar, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM partidos WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Partido no encontrado' });
    if (!(await puedeVerEquipo(req, rows[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    res.json(filaAPartido(rows[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar el partido' });
  }
});

// --- Confirmación previa de asistencia (el propio deportista) ----------

// PUT /api/partidos/:id/mi-confirmacion - el propio deportista confirma o
// rechaza su asistencia a UN partido (antes de que se juegue), con motivo
// si rechaza. Mismo patrón exacto que PUT /sesiones/:id/mi-confirmacion:
// el deportista_id se saca SIEMPRE de su propio login (req.usuario), nunca
// de un parámetro manipulable. Esto nunca toca la convocatoria real
// (partidos_alineacion), que decide el entrenador aparte.
const MOTIVOS_VALIDOS_CONFIRMACION = ['enfermo', 'lesion', 'trabajo', 'otro'];
router.put('/:id/mi-confirmacion', autenticar, async (req, res) => {
  const { estado, motivo, motivoTexto } = req.body;
  const deportistaId = req.usuario.deportistaId;
  if (!deportistaId) {
    return res.status(403).json({ error: 'Tu usuario no tiene una ficha de deportista enlazada' });
  }
  if (!['pendiente', 'confirmado', 'rechazado'].includes(estado)) {
    return res.status(400).json({ error: "estado debe ser 'pendiente', 'confirmado' o 'rechazado'" });
  }
  if (estado === 'rechazado' && !MOTIVOS_VALIDOS_CONFIRMACION.includes(motivo)) {
    return res.status(400).json({ error: `Si no vas a jugar, el motivo debe ser una de: ${MOTIVOS_VALIDOS_CONFIRMACION.join(', ')}` });
  }
  try {
    const { rows: partido } = await pool.query('SELECT * FROM partidos WHERE id = $1', [req.params.id]);
    if (!partido[0]) return res.status(404).json({ error: 'Partido no encontrado' });

    const esMio = await deportistaEsDelEquipo(deportistaId, partido[0].equipo_id);
    if (!esMio) return res.status(403).json({ error: 'No tienes permiso para esto' });

    const motivoFinal = estado === 'rechazado' ? motivo : null;
    const motivoTextoFinal = estado === 'rechazado' && motivo === 'otro' ? ((motivoTexto || '').trim() || null) : null;

    await pool.query(
      `INSERT INTO partidos_confirmacion (partido_id, deportista_id, confirmacion_previa, motivo, motivo_texto)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (partido_id, deportista_id) DO UPDATE SET
         confirmacion_previa = EXCLUDED.confirmacion_previa,
         motivo = EXCLUDED.motivo,
         motivo_texto = EXCLUDED.motivo_texto,
         actualizado_en = now()`,
      [req.params.id, deportistaId, estado, motivoFinal, motivoTextoFinal]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al guardar tu confirmación' });
  }
});

// --- Convocatoria / alineación --------------------------------------

// GET /api/partidos/:id/alineacion - convocados a este partido.
router.get('/:id/alineacion', autenticar, async (req, res) => {
  try {
    const { rows: partido } = await pool.query('SELECT equipo_id, temporada_id FROM partidos WHERE id = $1', [req.params.id]);
    if (!partido[0]) return res.status(404).json({ error: 'Partido no encontrado' });
    if (!(await puedeVerEquipo(req, partido[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    // equipo_origen_*: de qué equipo es el convocado ESTA temporada — para
    // poder avisar en el frontend cuando no es del equipo de este partido
    // (p.ej. un juvenil que sube a completar al Regional esa semana, ver
    // GET /:id/buscar-jugador más abajo).
    const { rows } = await pool.query(
      `SELECT pa.*, d.nombre, d.apellidos,
              (SELECT e2.id FROM deportista_equipo_temporada det2
               JOIN equipos e2 ON e2.id = det2.equipo_id
               WHERE det2.deportista_id = d.id AND det2.temporada_id = $2 LIMIT 1) AS equipo_origen_id,
              (SELECT e2.nombre FROM deportista_equipo_temporada det2
               JOIN equipos e2 ON e2.id = det2.equipo_id
               WHERE det2.deportista_id = d.id AND det2.temporada_id = $2 LIMIT 1) AS equipo_origen_nombre
       FROM partidos_alineacion pa
       JOIN deportistas d ON d.id = pa.deportista_id
       WHERE pa.partido_id = $1
       ORDER BY pa.titular DESC, pa.dorsal NULLS LAST, d.apellidos`,
      [req.params.id, partido[0].temporada_id]
    );
    res.json(rows.map(filaAConvocado));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la convocatoria' });
  }
});

// GET /api/partidos/:id/buscar-jugador?q=&equipoId= - busca deportistas
// de CUALQUIER equipo del club (no solo el de este partido), para poder
// incorporar a la convocatoria a un jugador que sube de otro equipo esa
// semana (p.ej. un juvenil que completa al Regional). Se usa el mismo
// permiso que para gestionar este partido en concreto — a propósito NO
// se reutiliza el filtrado de GET /api/deportistas (que a un
// entrenador/coordinador solo le deja ver los deportistas de SUS propios
// equipos): aquí hace falta poder ver a cualquiera del club. q busca por
// nombre o apellidos; equipoId filtra por el equipo de origen; con los
// dos vacíos no devuelve nada (para no soltar de golpe el listado
// completo del club).
router.get('/:id/buscar-jugador', autenticar, async (req, res) => {
  const { q, equipoId } = req.query;
  if (!q && !equipoId) return res.json([]);
  try {
    const partido = await partidoYPermisoGestion(req, req.params.id);
    const condiciones = ['d.inactivo = FALSE'];
    const parametros = [partido.temporada_id];
    if (q) {
      parametros.push(`%${q}%`);
      condiciones.push(`(d.nombre ILIKE $${parametros.length} OR d.apellidos ILIKE $${parametros.length})`);
    }
    if (equipoId) {
      parametros.push(equipoId);
      condiciones.push(`det.equipo_id = $${parametros.length}`);
    }
    const { rows } = await pool.query(
      `SELECT DISTINCT ON (d.id) d.id, d.nombre, d.apellidos, det.dorsal,
              e.id AS equipo_id, e.nombre AS equipo_nombre
       FROM deportistas d
       JOIN deportista_equipo_temporada det ON det.deportista_id = d.id AND det.temporada_id = $1
       JOIN equipos e ON e.id = det.equipo_id
       WHERE ${condiciones.join(' AND ')}
       ORDER BY d.id, e.nombre
       LIMIT 40`,
      parametros
    );
    res.json(rows.map((r) => ({
      deportistaId: r.id,
      nombre: r.nombre,
      apellidos: r.apellidos,
      dorsal: r.dorsal,
      equipoId: r.equipo_id,
      equipoNombre: r.equipo_nombre,
    })));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al buscar jugadores' });
  }
});

// PUT /api/partidos/:id/alineacion - sustituye la convocatoria completa.
// body: { convocados: [{ deportistaId, dorsal, titular }, ...] }
// Importante: solo se borran los convocados que ya NO están en la lista
// nueva; al resto se les actualiza dorsal/titular con un UPSERT (en vez
// de borrar y recrear todas las filas), para no perder la valoración ni
// los minutos jugados que ya se les hubiera puesto a quien sigue
// convocado (p.ej. al cambiar quién es titular a mitad de rellenar el
// informe).
router.put('/:id/alineacion', autenticar, async (req, res) => {
  const { convocados } = req.body;
  if (!Array.isArray(convocados)) return res.status(400).json({ error: 'convocados debe ser una lista' });
  const cliente = await pool.connect();
  try {
    await partidoYPermisoGestion(req, req.params.id);
    await cliente.query('BEGIN');
    const idsNuevos = convocados.map((j) => j.deportistaId).filter(Boolean);
    if (idsNuevos.length > 0) {
      await cliente.query(
        'DELETE FROM partidos_alineacion WHERE partido_id = $1 AND deportista_id != ALL($2::uuid[])',
        [req.params.id, idsNuevos]
      );
    } else {
      await cliente.query('DELETE FROM partidos_alineacion WHERE partido_id = $1', [req.params.id]);
    }
    for (const jugador of convocados) {
      if (!jugador.deportistaId) continue;
      await cliente.query(
        `INSERT INTO partidos_alineacion (partido_id, deportista_id, dorsal, titular)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (partido_id, deportista_id) DO UPDATE SET dorsal = $3, titular = $4`,
        [req.params.id, jugador.deportistaId, jugador.dorsal || null, jugador.titular !== false]
      );
    }
    await cliente.query('COMMIT');
    await recalcularMinutos(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    await cliente.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al guardar la convocatoria' });
  } finally {
    cliente.release();
  }
});

// --- Informe de partido ------------------------------------------------
// Todo lo de aquí abajo es para el informe visual de partido (convocatoria
// hasta 25 con los no convocados y su motivo, formación/estructura usada,
// valoración 1-10 por jugador y el análisis del entrenador). Los goles y
// tarjetas del informe reutilizan POST/DELETE /:id/eventos, que ya existían
// para el Directo — no hace falta nada nuevo para eso.

const MOTIVOS_NO_CONVOCADO = ['lesion', 'sancion', 'enfermo', 'decision_tecnica', 'otro'];

// GET /api/partidos/:id/no-convocados
router.get('/:id/no-convocados', autenticar, async (req, res) => {
  try {
    const { rows: partido } = await pool.query('SELECT equipo_id FROM partidos WHERE id = $1', [req.params.id]);
    if (!partido[0]) return res.status(404).json({ error: 'Partido no encontrado' });
    if (!(await puedeVerEquipo(req, partido[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    const { rows } = await pool.query(
      `SELECT pnc.*, d.nombre, d.apellidos
       FROM partidos_no_convocados pnc
       JOIN deportistas d ON d.id = pnc.deportista_id
       WHERE pnc.partido_id = $1
       ORDER BY d.apellidos`,
      [req.params.id]
    );
    res.json(rows.map(filaANoConvocado));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar los no convocados' });
  }
});

// PUT /api/partidos/:id/no-convocados - sustituye la lista completa.
// body: { noConvocados: [{ deportistaId, motivo, motivoTexto }, ...] }
router.put('/:id/no-convocados', autenticar, async (req, res) => {
  const { noConvocados } = req.body;
  if (!Array.isArray(noConvocados)) return res.status(400).json({ error: 'noConvocados debe ser una lista' });
  const cliente = await pool.connect();
  try {
    await partidoYPermisoGestion(req, req.params.id);
    await cliente.query('BEGIN');
    await cliente.query('DELETE FROM partidos_no_convocados WHERE partido_id = $1', [req.params.id]);
    for (const j of noConvocados) {
      if (!j.deportistaId) continue;
      const motivo = MOTIVOS_NO_CONVOCADO.includes(j.motivo) ? j.motivo : 'decision_tecnica';
      await cliente.query(
        `INSERT INTO partidos_no_convocados (partido_id, deportista_id, motivo, motivo_texto)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (partido_id, deportista_id) DO UPDATE SET motivo = $3, motivo_texto = $4`,
        [req.params.id, j.deportistaId, motivo, motivo === 'otro' ? (j.motivoTexto || null) : null]
      );
    }
    await cliente.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await cliente.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al guardar los no convocados' });
  } finally {
    cliente.release();
  }
});

// PUT /api/partidos/:id/valoraciones - valoración 1-10 de jugadores ya
// convocados (no crea convocatoria nueva: si alguien no está convocado
// todavía, su valoración se ignora en silencio). También permite corregir
// a mano los minutos jugados (minutosJugados): si se manda un número,
// queda fijado como manual (minutos_manual = TRUE) y el recálculo
// automático ya no lo toca; si se manda null explícitamente, se borra la
// corrección manual y vuelve a quedar disponible para el cálculo
// automático la próxima vez que haya cambios en el partido.
// body: { valoraciones: [{ deportistaId, valoracion, minutosJugados }, ...] }
router.put('/:id/valoraciones', autenticar, async (req, res) => {
  const { valoraciones } = req.body;
  if (!Array.isArray(valoraciones)) return res.status(400).json({ error: 'valoraciones debe ser una lista' });
  try {
    await partidoYPermisoGestion(req, req.params.id);
    for (const v of valoraciones) {
      if (!v.deportistaId) continue;
      const valor = v.valoracion == null ? null : Math.max(1, Math.min(10, Number(v.valoracion) || 0)) || null;
      if (Object.prototype.hasOwnProperty.call(v, 'minutosJugados')) {
        const minutos = v.minutosJugados == null ? null : Math.max(0, Number(v.minutosJugados) || 0);
        await pool.query(
          'UPDATE partidos_alineacion SET valoracion = $1, minutos_jugados = $2, minutos_manual = $3 WHERE partido_id = $4 AND deportista_id = $5',
          [valor, minutos, minutos != null, req.params.id, v.deportistaId]
        );
      } else {
        await pool.query(
          'UPDATE partidos_alineacion SET valoracion = $1 WHERE partido_id = $2 AND deportista_id = $3',
          [valor, req.params.id, v.deportistaId]
        );
      }
    }
    res.json({ ok: true });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al guardar las valoraciones' });
  }
});

// PUT /api/partidos/:id/formacion - estructura/formación usada y quién
// ocupa cada puesto. body: { formatoJugadores, formacion, alineacionSlots }
// alineacionSlots es un array ordenado de deportistaId|null (portero
// primero), tal y como lo genera el campo visual en el frontend.
router.put('/:id/formacion', autenticar, async (req, res) => {
  const { formatoJugadores, formacion, alineacionSlots } = req.body;
  if (formatoJugadores != null && ![7, 8, 11].includes(Number(formatoJugadores))) {
    return res.status(400).json({ error: 'formatoJugadores debe ser 7, 8 u 11' });
  }
  try {
    await partidoYPermisoGestion(req, req.params.id);
    await pool.query(
      `UPDATE partidos SET
         formato_jugadores = $1,
         formacion = $2,
         alineacion_slots = $3
       WHERE id = $4`,
      [formatoJugadores || null, formacion || null, JSON.stringify(alineacionSlots || []), req.params.id]
    );
    // El formato (7/8/11) decide la duración por defecto que se sugiere
    // para los minutos jugados (ver recalcularMinutos) — si cambia, se
    // refresca para quien no tenga ya una corrección manual.
    await recalcularMinutos(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al guardar la formación' });
  }
});

// PUT /api/partidos/:id/analisis - puntos destacados/a mejorar y
// observaciones del entrenador (el análisis del informe de partido).
router.put('/:id/analisis', autenticar, async (req, res) => {
  const { puntosDestacados, puntosMejorar, observacionesEntrenador } = req.body;
  try {
    await partidoYPermisoGestion(req, req.params.id);
    await pool.query(
      `UPDATE partidos SET
         puntos_destacados = $1,
         puntos_mejorar = $2,
         observaciones_entrenador = $3
       WHERE id = $4`,
      [puntosDestacados || null, puntosMejorar || null, observacionesEntrenador || null, req.params.id]
    );
    res.json({ ok: true });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al guardar el análisis' });
  }
});

// --- Directo: cronómetro y partes ------------------------------------

// PUT /api/partidos/:id/directo/iniciar - arranca el directo: fija la
// configuración de partes (si se manda; si no, reutiliza la que ya
// hubiera) y pone en marcha el cronómetro de la primera parte.
// body: { configuracionPartes: [{ nombre, duracionMin }, ...] }
router.put('/:id/directo/iniciar', autenticar, async (req, res) => {
  const { configuracionPartes } = req.body;
  try {
    const partido = await partidoYPermisoGestion(req, req.params.id);
    const partes = Array.isArray(configuracionPartes) && configuracionPartes.length > 0
      ? configuracionPartes
      : partido.configuracion_partes;
    if (!Array.isArray(partes) || partes.length === 0) {
      return res.status(400).json({ error: 'configuracionPartes es obligatorio (al menos una parte con nombre y duracionMin)' });
    }
    const { rows } = await pool.query(
      `UPDATE partidos SET
         configuracion_partes = $1,
         parte_actual_indice = 0,
         periodo = $2,
         periodo_segundos_acumulados = 0,
         periodo_iniciado_en = now(),
         en_directo = TRUE,
         posesion_actual = COALESCE(posesion_actual, 'propio')
       WHERE id = $3 RETURNING *`,
      [JSON.stringify(partes), partes[0].nombre, req.params.id]
    );
    res.json(filaAPartido(rows[0]));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al iniciar el directo' });
  }
});

// PUT /api/partidos/:id/directo/pausar - para el cronómetro (queda lo
// transcurrido guardado, listo para reanudar más tarde).
router.put('/:id/directo/pausar', autenticar, async (req, res) => {
  try {
    const partido = await partidoYPermisoGestion(req, req.params.id);
    if (!partido.periodo_iniciado_en) return res.json(filaAPartido(partido));
    const segundosNuevos = partido.periodo_segundos_acumulados
      + Math.floor((Date.now() - new Date(partido.periodo_iniciado_en).getTime()) / 1000);
    const { rows } = await pool.query(
      `UPDATE partidos SET periodo_segundos_acumulados = $1, periodo_iniciado_en = NULL
       WHERE id = $2 RETURNING *`,
      [segundosNuevos, req.params.id]
    );
    res.json(filaAPartido(rows[0]));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al pausar el directo' });
  }
});

// PUT /api/partidos/:id/directo/reanudar - vuelve a poner en marcha el
// cronómetro de la parte actual.
router.put('/:id/directo/reanudar', autenticar, async (req, res) => {
  try {
    const partido = await partidoYPermisoGestion(req, req.params.id);
    if (!partido.en_directo || partido.parte_actual_indice == null) {
      return res.status(400).json({ error: 'El directo todavía no se ha iniciado' });
    }
    const { rows } = await pool.query(
      `UPDATE partidos SET periodo_iniciado_en = now() WHERE id = $1 RETURNING *`,
      [req.params.id]
    );
    res.json(filaAPartido(rows[0]));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al reanudar el directo' });
  }
});

// PUT /api/partidos/:id/directo/siguiente-parte - cierra la parte actual
// (contabilizando lo transcurrido) y pasa a la siguiente en pausa, lista
// para que el entrenador la arranque cuando quiera. Si ya no quedan más
// partes configuradas, da el partido por finalizado y jugado.
router.put('/:id/directo/siguiente-parte', autenticar, async (req, res) => {
  const { comentarioCierre } = req.body;
  try {
    const partido = await partidoYPermisoGestion(req, req.params.id);
    const partes = partido.configuracion_partes;
    if (!Array.isArray(partes) || partido.parte_actual_indice == null) {
      return res.status(400).json({ error: 'El directo todavía no se ha iniciado' });
    }
    const siguienteIndice = partido.parte_actual_indice + 1;
    let rows;
    if (siguienteIndice < partes.length) {
      ({ rows } = await pool.query(
        `UPDATE partidos SET
           parte_actual_indice = $1,
           periodo = $2,
           periodo_segundos_acumulados = 0,
           periodo_iniciado_en = NULL
         WHERE id = $3 RETURNING *`,
        [siguienteIndice, partes[siguienteIndice].nombre, req.params.id]
      ));
    } else {
      ({ rows } = await pool.query(
        `UPDATE partidos SET
           periodo = 'Finalizado',
           en_directo = FALSE,
           jugado = TRUE,
           periodo_iniciado_en = NULL,
           comentario_cierre = COALESCE($2, comentario_cierre)
         WHERE id = $1 RETURNING *`,
        [req.params.id, comentarioCierre || null]
      ));
    }
    res.json(filaAPartido(rows[0]));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al avanzar de parte' });
  }
});

// PUT /api/partidos/:id/directo/finalizar - botón de "finalizar ahora":
// da el partido por terminado y jugado inmediatamente, sin importar
// cuántas partes queden configuradas (a diferencia de
// "siguiente-parte", que solo cierra la parte actual y pasa a la
// siguiente, o finaliza si era la última). Pensado para partidos que se
// cortan antes de tiempo (lesión grave, climatología, abandono...) y para
// poder cerrar el directo sin tener que ir pulsando "siguiente parte"
// una por una hasta agotar las partes que quedaban.
router.put('/:id/directo/finalizar', autenticar, async (req, res) => {
  const { comentarioCierre } = req.body;
  try {
    const partido = await partidoYPermisoGestion(req, req.params.id);
    if (!partido.en_directo) {
      return res.status(400).json({ error: 'El directo no está en marcha' });
    }
    let segundosAcumulados = partido.periodo_segundos_acumulados || 0;
    if (partido.periodo_iniciado_en) {
      segundosAcumulados += Math.floor((Date.now() - new Date(partido.periodo_iniciado_en).getTime()) / 1000);
    }
    const { rows } = await pool.query(
      `UPDATE partidos SET
         periodo = 'Finalizado',
         en_directo = FALSE,
         jugado = TRUE,
         periodo_segundos_acumulados = $1,
         periodo_iniciado_en = NULL,
         comentario_cierre = COALESCE($3, comentario_cierre)
       WHERE id = $2 RETURNING *`,
      [segundosAcumulados, req.params.id, comentarioCierre || null]
    );
    res.json(filaAPartido(rows[0]));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al finalizar el partido' });
  }
});

// PUT /api/partidos/:id/directo/anadir-parte - añade una parte extra al
// final de la configuración (p.ej. una prórroga decidida sobre la
// marcha). body: { nombre, duracionMin }
router.put('/:id/directo/anadir-parte', autenticar, async (req, res) => {
  const { nombre, duracionMin } = req.body;
  if (!nombre || !duracionMin) return res.status(400).json({ error: 'nombre y duracionMin son obligatorios' });
  try {
    const partido = await partidoYPermisoGestion(req, req.params.id);
    const partes = Array.isArray(partido.configuracion_partes) ? [...partido.configuracion_partes] : [];
    partes.push({ nombre, duracionMin: Number(duracionMin) });
    const { rows } = await pool.query(
      'UPDATE partidos SET configuracion_partes = $1 WHERE id = $2 RETURNING *',
      [JSON.stringify(partes), req.params.id]
    );
    res.json(filaAPartido(rows[0]));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al añadir la parte' });
  }
});

// PUT /api/partidos/:id/directo/posesion - fija quién tiene la posesión
// ahora mismo (un botón por lado en el frontend). body: { valor: 'propio'|'rival' }
router.put('/:id/directo/posesion', autenticar, async (req, res) => {
  const { valor } = req.body;
  if (!['propio', 'rival'].includes(valor)) return res.status(400).json({ error: "valor debe ser 'propio' o 'rival'" });
  try {
    const partido = await partidoYPermisoGestion(req, req.params.id);
    if (partido.posesion_actual !== valor) {
      await pool.query('UPDATE partidos SET posesion_actual = $1 WHERE id = $2', [valor, req.params.id]);
      const minuto = calcularMinutoActual({ ...partido, posesion_actual: valor });
      await pool.query(
        `INSERT INTO partidos_eventos (partido_id, minuto, tipo, descripcion, creado_por)
         VALUES ($1, $2, 'posesion_cambio', $3, $4)`,
        [req.params.id, minuto, valor === 'propio' ? 'Pasa a nosotros' : 'Pasa al rival', req.usuario.id]
      );
    }
    res.json({ ok: true, posesionActual: valor });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al cambiar la posesión' });
  }
});

// PUT /api/partidos/:id/directo/reiniciar - borra todo rastro del directo
// de este partido: cronómetro, partes configuradas, posesión, resultado y
// todos los eventos registrados (goles, tarjetas, cambios...), y lo deja
// como si el directo nunca se hubiera usado (sin empezar, sin jugar). No
// toca la convocatoria ni el informe (titulares/suplentes, formato,
// análisis) porque eso es parte del Informe de partido, no del directo.
// Pensado para poder hacer una demo delante de un entrenador y, después,
// dejar el partido listo para el directo real sin arrastrar datos de
// prueba. Funciona en cualquier estado (en marcha o ya finalizado).
router.put('/:id/directo/reiniciar', autenticar, async (req, res) => {
  const cliente = await pool.connect();
  try {
    await partidoYPermisoGestion(req, req.params.id);
    await cliente.query('BEGIN');
    await cliente.query('DELETE FROM partidos_eventos WHERE partido_id = $1', [req.params.id]);
    const { rows } = await cliente.query(
      `UPDATE partidos SET
         en_directo = FALSE,
         jugado = FALSE,
         periodo = NULL,
         configuracion_partes = NULL,
         parte_actual_indice = NULL,
         periodo_iniciado_en = NULL,
         periodo_segundos_acumulados = 0,
         posesion_actual = NULL,
         comentario_cierre = NULL,
         resultado_propio = NULL,
         resultado_rival = NULL
       WHERE id = $1 RETURNING *`,
      [req.params.id]
    );
    // Los minutos jugados que no estén ya corregidos a mano se limpian
    // también (se vuelven a calcular solos en cuanto se guarde la
    // convocatoria o el formato del partido real).
    await cliente.query(
      'UPDATE partidos_alineacion SET minutos_jugados = NULL, minutos_manual = FALSE WHERE partido_id = $1',
      [req.params.id]
    );
    await cliente.query('COMMIT');
    res.json(filaAPartido(rows[0]));
  } catch (err) {
    await cliente.query('ROLLBACK');
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al reiniciar el directo' });
  } finally {
    cliente.release();
  }
});

// GET /api/partidos/:id/resumen - recuento agregado de eventos (para el
// resumen del descanso o para consultarlo en cualquier momento), más el
// detalle de goles (con asistencia), tarjetas (con motivo) y cambios —
// para el resumen visual y el informe imprimible del final del partido.
router.get('/:id/resumen', autenticar, async (req, res) => {
  try {
    const { rows: partido } = await pool.query('SELECT equipo_id FROM partidos WHERE id = $1', [req.params.id]);
    if (!partido[0]) return res.status(404).json({ error: 'Partido no encontrado' });
    if (!(await puedeVerEquipo(req, partido[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    const { rows } = await pool.query(
      `SELECT tipo, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE ocasion_clara)::int AS ocasiones_claras
       FROM partidos_eventos WHERE partido_id = $1 GROUP BY tipo`,
      [req.params.id]
    );
    const resumen = {};
    for (const t of TIPOS_EVENTO) resumen[t] = { total: 0, ocasionesClaras: 0 };
    for (const fila of rows) {
      resumen[fila.tipo] = { total: fila.total, ocasionesClaras: fila.ocasiones_claras };
    }
    res.json(resumen);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al calcular el resumen' });
  }
});

// --- Eventos -----------------------------------------------------------

// GET /api/partidos/:id/eventos - feed cronológico (goles, tarjetas...).
router.get('/:id/eventos', autenticar, async (req, res) => {
  try {
    const { rows: partido } = await pool.query('SELECT equipo_id FROM partidos WHERE id = $1', [req.params.id]);
    if (!partido[0]) return res.status(404).json({ error: 'Partido no encontrado' });
    if (!(await puedeVerEquipo(req, partido[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    const { rows } = await pool.query(
      `SELECT ev.*,
              d.nombre || ' ' || d.apellidos AS deportista_nombre,
              da.nombre || ' ' || da.apellidos AS asistencia_nombre,
              ds.nombre || ' ' || ds.apellidos AS deportista_sale_nombre
       FROM partidos_eventos ev
       LEFT JOIN deportistas d ON d.id = ev.deportista_id
       LEFT JOIN deportistas da ON da.id = ev.asistencia_deportista_id
       LEFT JOIN deportistas ds ON ds.id = ev.deportista_sale_id
       WHERE ev.partido_id = $1 ORDER BY ev.creado_en ASC`,
      [req.params.id]
    );
    res.json(rows.map(filaAEvento));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar los eventos del partido' });
  }
});

// POST /api/partidos/:id/eventos - registrar un evento. El minuto se
// calcula solo a partir del cronómetro del partido (no se escribe a
// mano). Un gol suma al momento en el marcador
// (resultado_propio/resultado_rival).
// body: { tipo, deportistaId, asistenciaDeportistaId, deportistaSaleId,
//         descripcion, ocasionClara }
// - deportistaId: quién mete el gol/recibe la tarjeta/tira/etc., o quién
//   ENTRA en un cambio. Nunca obligatorio (no siempre se sabe en caliente).
// - asistenciaDeportistaId: solo tiene sentido en 'gol_propio'. Opcional
//   siempre (no todos los goles tienen asistencia).
// - deportistaSaleId: solo tiene sentido en 'cambio' (quién sale).
// - descripcion: texto libre; en las tarjetas propias se usa como motivo.
router.post('/:id/eventos', autenticar, async (req, res) => {
  const { tipo, deportistaId, asistenciaDeportistaId, deportistaSaleId, descripcion, ocasionClara } = req.body;
  if (!TIPOS_EVENTO.includes(tipo)) {
    return res.status(400).json({ error: `tipo debe ser una de: ${TIPOS_EVENTO.join(', ')}` });
  }
  try {
    const partido = await partidoYPermisoGestion(req, req.params.id);
    const minuto = calcularMinutoActual(partido);

    const { rows } = await pool.query(
      `INSERT INTO partidos_eventos
         (partido_id, minuto, tipo, deportista_id, asistencia_deportista_id, deportista_sale_id, descripcion, ocasion_clara, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [
        req.params.id, minuto, tipo,
        deportistaId || null,
        tipo === 'gol_propio' ? (asistenciaDeportistaId || null) : null,
        tipo === 'cambio' ? (deportistaSaleId || null) : null,
        descripcion || null, ocasionClara === true, req.usuario.id,
      ]
    );

    if (tipo === 'gol_propio') {
      await pool.query('UPDATE partidos SET resultado_propio = COALESCE(resultado_propio, 0) + 1 WHERE id = $1', [req.params.id]);
    } else if (tipo === 'gol_rival') {
      await pool.query('UPDATE partidos SET resultado_rival = COALESCE(resultado_rival, 0) + 1 WHERE id = $1', [req.params.id]);
    }

    res.status(201).json({ id: rows[0].id, minuto });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al registrar el evento' });
  }
});

// DELETE /api/partidos/eventos/:eventoId - corregir un evento mal metido
// (si era gol, resta del marcador sin bajar de 0).
router.delete('/eventos/:eventoId', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  try {
    const { rows: evento } = await pool.query(
      `SELECT ev.*, p.equipo_id FROM partidos_eventos ev JOIN partidos p ON p.id = ev.partido_id WHERE ev.id = $1`,
      [req.params.eventoId]
    );
    if (!evento[0]) return res.status(404).json({ error: 'Evento no encontrado' });
    if (!roles.some((r) => GESTION_DEPORTIVA.includes(r))) {
      const autorizado = await usuarioEsPersonalDelEquipo(usuarioId, evento[0].equipo_id);
      if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
    }

    await pool.query('DELETE FROM partidos_eventos WHERE id = $1', [req.params.eventoId]);

    if (evento[0].tipo === 'gol_propio') {
      await pool.query('UPDATE partidos SET resultado_propio = GREATEST(COALESCE(resultado_propio, 0) - 1, 0) WHERE id = $1', [evento[0].partido_id]);
    } else if (evento[0].tipo === 'gol_rival') {
      await pool.query('UPDATE partidos SET resultado_rival = GREATEST(COALESCE(resultado_rival, 0) - 1, 0) WHERE id = $1', [evento[0].partido_id]);
    }

    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar el evento' });
  }
});

// POST /api/partidos - crear partido (con o sin resultado todavía).
router.post('/', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  const {
    equipoId, temporadaId, fecha, hora, rival, localVisitante,
    competicion, competicionId, jornada, resultadoPropio, resultadoRival, notas, sede,
  } = req.body;
  if (!equipoId || !temporadaId || !fecha || !rival) {
    return res.status(400).json({ error: 'equipoId, temporadaId, fecha y rival son obligatorios' });
  }
  if (!roles.some((r) => GESTION_DEPORTIVA.includes(r))) {
    const autorizado = await usuarioEsPersonalDelEquipo(usuarioId, equipoId);
    if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  const jugado = resultadoPropio !== undefined && resultadoPropio !== null
    && resultadoRival !== undefined && resultadoRival !== null;
  // Si no se indica sede y el partido es en casa, se rellena sola con
  // "Nuevo Baztán" (se puede cambiar después); si es fuera se deja en
  // blanco porque no hay forma de saber dónde juega el rival.
  const sedeFinal = sede || (((localVisitante || 'local') === 'local') ? 'Nuevo Baztán' : null);
  try {
    const { rows } = await pool.query(
      `INSERT INTO partidos (equipo_id, temporada_id, fecha, hora, rival, local_visitante,
                              competicion, competicion_id, jornada, resultado_propio, resultado_rival, notas, sede, jugado, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING id`,
      [
        equipoId, temporadaId, fecha, hora || null, rival, localVisitante || 'local',
        competicion || null, competicionId || null, jornada || null,
        resultadoPropio ?? null, resultadoRival ?? null, notas || null, sedeFinal, jugado, usuarioId,
      ]
    );
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear el partido' });
  }
});

// PUT /api/partidos/:id - editar datos del partido y/o cargar el
// resultado (jugado pasa a true en cuanto llegan los dos resultados).
router.put('/:id', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  try {
    const { rows: actual } = await pool.query('SELECT equipo_id FROM partidos WHERE id = $1', [req.params.id]);
    if (!actual[0]) return res.status(404).json({ error: 'Partido no encontrado' });
    if (!roles.some((r) => GESTION_DEPORTIVA.includes(r))) {
      const autorizado = await usuarioEsPersonalDelEquipo(usuarioId, actual[0].equipo_id);
      if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
    }

    const {
      fecha, hora, rival, localVisitante, competicion, jornada,
      resultadoPropio, resultadoRival, notas, sede, competicionId,
    } = req.body;
    const jugado = resultadoPropio !== undefined && resultadoPropio !== null
      && resultadoRival !== undefined && resultadoRival !== null;

    // competicionId distingue "no venía en la petición" (undefined - no se
    // toca, para que llamadas parciales como guardar solo el resultado no
    // desenlacen el partido de su competición) de "se ha enviado adrede"
    // (un uuid para enlazarlo, o null explícito para dejarlo sin
    // competición/amistoso) - antes esto no se podía cambiar nunca desde
    // aquí (ni los partidos traídos de la RFFM ni los creados a mano),
    // así que si la RFFM clasificaba mal un partido (p.ej. un cruce de
    // Copa que aparece en la página de la liga) no había forma de
    // corregirlo.
    const tocaCompeticion = competicionId !== undefined;

    const { rows } = await pool.query(
      `UPDATE partidos SET
         fecha = COALESCE($1, fecha),
         hora = COALESCE($2, hora),
         rival = COALESCE($3, rival),
         local_visitante = COALESCE($4, local_visitante),
         competicion = COALESCE($5, competicion),
         jornada = COALESCE($6, jornada),
         resultado_propio = $7,
         resultado_rival = $8,
         jugado = $9,
         notas = COALESCE($10, notas),
         sede = COALESCE($11, sede),
         competicion_id = CASE WHEN $13 THEN $14::uuid ELSE competicion_id END
       WHERE id = $12
       RETURNING id`,
      [
        fecha, hora, rival, localVisitante, competicion, jornada,
        resultadoPropio ?? null, resultadoRival ?? null, jugado, notas, sede, req.params.id,
        tocaCompeticion, tocaCompeticion ? (competicionId || null) : null,
      ]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Partido no encontrado' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar el partido' });
  }
});

// DELETE /api/partidos/:id - eliminar un partido mal metido.
router.delete('/:id', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  try {
    const { rows: actual } = await pool.query('SELECT equipo_id FROM partidos WHERE id = $1', [req.params.id]);
    if (!actual[0]) return res.status(404).json({ error: 'Partido no encontrado' });
    if (!roles.some((r) => GESTION_DEPORTIVA.includes(r))) {
      const autorizado = await usuarioEsPersonalDelEquipo(usuarioId, actual[0].equipo_id);
      if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    await pool.query('DELETE FROM partidos WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar el partido' });
  }
});

// --- Importar calendario desde una URL externa (RFFM) -----------------
//
// La RFFM (Real Federación de Fútbol de Madrid) publica el calendario de
// cada grupo/competición en una página que, al inspeccionarla, resultó
// ser una app Next.js: los datos de los partidos viajan embebidos en un
// bloque <script id="__NEXT_DATA__"> dentro del propio HTML (en vez de
// pedirse aparte a una API), según la técnica que usa el proyecto
// open-source "rffm_tools" para lo mismo. No ha sido posible comprobar
// desde el entorno de desarrollo la forma EXACTA de ese JSON (el acceso
// a rffm.es estaba bloqueado ahí), así que aquí se busca de forma
// heurística: se recorre el JSON entero buscando el array que parezca
// contener los partidos (por tener fecha + dos nombres de equipo en cada
// elemento) probando varios nombres de campo habituales. Si la RFFM usa
// nombres de campo distintos a los aquí previstos, faltará ajustar los
// alias de abajo una vez se pueda ver una respuesta real - el endpoint
// devuelve siempre alguna pista (las claves del primer partido
// encontrado) para poder afinarlo rápido.
// NOTA: el 13/09/2026 se pudo por fin inspeccionar una respuesta real de
// rffm.es (antes solo se podía adivinar el formato a ciegas). La RFFM usa
// nombres de campo en snake_case y no coinciden con los que se habían
// supuesto inicialmente (p.ej. "equipo_local" en vez de "equipoLocal", o
// "goles_casa" en vez de "golesLocal") - por eso la importación no
// encontraba ningún partido. Se añaden los alias reales vistos en la web
// (ver también extraerPartidosDeCalendarRFFM más abajo, que ataca
// directamente la forma conocida de props.pageProps.calendar.rounds).
const ALIAS_FECHA = ['fecha', 'fechaPartido', 'fecha_partido', 'date', 'fechaHora', 'fechaInicio'];
const ALIAS_HORA = ['hora', 'horaPartido', 'hora_partido', 'time', 'horaInicio'];
const ALIAS_LOCAL = ['equipo_local', 'equipoLocal', 'nombreLocal', 'local', 'equipo1', 'homeTeam', 'home', 'nombreEquipoLocal'];
const ALIAS_VISITANTE = ['equipo_visitante', 'equipoVisitante', 'nombreVisitante', 'visitante', 'equipo2', 'awayTeam', 'away', 'nombreEquipoVisitante'];
const ALIAS_GOLES_LOCAL = ['goles_casa', 'goles_local', 'golesLocal', 'resultadoLocal', 'golLocal', 'homeScore', 'puntosLocal', 'marcadorLocal'];
const ALIAS_GOLES_VISITANTE = ['goles_visitante', 'golesVisitante', 'resultadoVisitante', 'golVisitante', 'awayScore', 'puntosVisitante', 'marcadorVisitante'];
const ALIAS_ESCUDO_LOCAL = ['escudo_equipo_local', 'escudoLocal', 'escudo1', 'logoLocal', 'homeCrest', 'imagenLocal', 'escudoEquipoLocal'];
const ALIAS_ESCUDO_VISITANTE = ['escudo_equipo_visitante', 'escudoVisitante', 'escudo2', 'logoVisitante', 'awayCrest', 'imagenVisitante', 'escudoEquipoVisitante'];
const ALIAS_JORNADA = ['jornada', 'round', 'ronda', 'numeroJornada'];
const ALIAS_ID = ['codacta', 'id', 'idPartido', 'partidoId', 'matchId', 'id_partido'];
// La RFFM solo da el NOMBRE del recinto donde se juega (no una dirección
// postal completa) - confirmado inspeccionando en vivo un calendario real
// el 09/12/2026 (campo real: "COLLADO VILLALBA - CIUDAD DEPORTIVA (HA)").
// Se usa para autorrellenar "sede" cuando el partido viene de RFFM, sin
// pisar nunca lo que ya se haya escrito a mano (ver más abajo).
const ALIAS_CAMPO = ['campo', 'recinto', 'instalacion', 'nombre_campo', 'lugar', 'venue'];

function normalizarTextoRival(txt) {
  return String(txt ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// Palabras habitualísimas en nombres de clubes de fútbol aficionado
// (siglas de forma jurídica, "unión", "deportiva", "escuela"...) que NO
// sirven para identificar un club concreto: si se usan para reconocer
// "quién somos nosotros" dentro de un partido, cualquier otro club que
// también las tenga (la inmensa mayoría) se confunde con nosotros. Es lo
// que pasaba antes: "C.D. Unión Deportiva Villar del Olmo" reconocía como
// propios varios partidos ajenos de la misma jornada solo por compartir
// "unión" o "deportiva" con el rival, generando partidos duplicados con
// rivales inventados.
const PALABRAS_GENERICAS_CLUB = new Set([
  'cd', 'cf', 'cde', 'ud', 'sd', 'ce', 'sad', 'afe', 'efmo', 'emf', 'adnb',
  'club', 'deportivo', 'deportiva', 'union', 'atletico', 'real', 'futbol',
  'agrupacion', 'escuela', 'sala', 'ciudad', 'nuevo', 'nueva', 'san', 'santa',
  'del', 'las', 'los', 'senior', 'city', 'academy', 'academia',
]);

// Limpia signos (puntos, apóstrofes, comillas, guiones) y separa en
// palabras de más de 2 letras - para comparar por palabra completa y no
// por trozo de texto (si no, "Villar" también "encontraría" a "Villarejo").
function tokensDeNombre(nombre) {
  return normalizarTextoRival(nombre)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((p) => p.length > 2);
}

// Palabras que de verdad distinguen a nuestro club (quitando las
// genéricas de arriba); si no queda ninguna (nombre compuesto solo de
// palabras genéricas), se usan todas para no quedarnos sin nada con lo
// que comparar.
function clavesIdentificativas(nombreClub) {
  const todas = tokensDeNombre(nombreClub);
  const distintivas = todas.filter((t) => !PALABRAS_GENERICAS_CLUB.has(t));
  return distintivas.length > 0 ? distintivas : todas;
}

// La RFFM distingue los varios equipos de un mismo club en la misma
// categoría añadiendo una letra entre comillas al final del nombre
// ("A.D. NUEVO BAZTAN 'B'", "A.D. NUEVO BAZTAN 'C'"...). Esa letra se
// perdía siempre en tokensDeNombre: al ser una sola letra ("b", "c") el
// filtro `.length > 2` la quitaba igual que si no estuviera. Resultado:
// cuando dos equipos nuestros coinciden en el mismo grupo (p. ej. Alevín
// B y C en el mismo grupo itinerante), clavesIdentificativas() se queda
// solo con la parte común ("baztan") y esNuestroEquipo() los reconocía a
// LOS DOS como "nosotros", mezclando los partidos de un equipo con los
// del otro en ambas fichas. Se extrae aquí aparte, como comprobación
// adicional, en vez de simplemente bajar el límite de longitud de los
// tokens (eso colaría de rebote cualquier palabra suelta de 1-2 letras
// como ruido en el nombre).
function sufijoLetraEquipo(nombre) {
  const m = String(nombre ?? '').match(/['’]\s*([A-Za-zÀ-ÿ])\s*['’]\s*$/);
  return m ? m[1].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() : null;
}

// Un equipo del partido "es nuestro" si TODAS nuestras palabras
// distintivas aparecen como palabra completa en su nombre (no basta con
// que una sola coincida, y no vale que sea un simple trozo de otra
// palabra: comparación por palabra completa, no por subcadena) Y, SOLO
// cuando nosotros mismos hemos escrito una letra de equipo entre
// comillas en "nombre del club en la RFFM" (p. ej. "...'B'"), esa letra
// coincide exactamente con la del candidato. Así "...'B'" nunca
// reconoce partidos de "...'C'". Si no hemos escrito ninguna letra, no
// se exige nada más (igual que antes): no todos los equipos la llevan
// en todos los grupos, y exigirla siempre rompería esos casos en
// cuanto la RFFM mostrara una letra que nosotros no habíamos puesto.
function esNuestroEquipo(nombreCandidato, clavePropia, nombreClubConfigurado) {
  if (clavePropia.length === 0) return false;
  const tokensCandidato = tokensDeNombre(nombreCandidato);
  if (!clavePropia.every((tok) => tokensCandidato.includes(tok))) return false;
  const sufijoPropio = sufijoLetraEquipo(nombreClubConfigurado);
  if (!sufijoPropio) return true;
  return sufijoLetraEquipo(nombreCandidato) === sufijoPropio;
}

function buscarCampo(obj, alias) {
  for (const clave of alias) {
    if (obj[clave] !== undefined && obj[clave] !== null && obj[clave] !== '') return obj[clave];
  }
  return null;
}

function textoDeCampo(valor) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'string') return valor.trim();
  if (typeof valor === 'object') {
    // a veces el nombre del equipo viene como { nombre: '...' } o { texto: '...' }
    return textoDeCampo(valor.nombre ?? valor.texto ?? valor.value ?? valor.name ?? null);
  }
  return String(valor);
}

function urlDeCampo(valor) {
  const texto = textoDeCampo(valor);
  if (!texto) return null;
  const bruto = (typeof valor === 'object' && (valor.url || valor.src)) ? (valor.url || valor.src) : texto;
  if (bruto.startsWith('http')) return bruto;
  // La RFFM devuelve los escudos como ruta relativa a su propio dominio
  // (p.ej. "/pnfg/pimg/Clubes/00100_..._escudo.jpg"): hay que anteponer el
  // host o la imagen no cargará desde nuestra propia web.
  if (bruto.startsWith('/')) return `https://www.rffm.es${bruto}`;
  return null;
}

// Forma conocida (confirmada inspeccionando rffm.es en vivo, 13/09/2026)
// del bloque __NEXT_DATA__ para una URL de calendario CON los parámetros
// de temporada/tipojuego/competicion/grupo ya elegidos (la página, sin
// esos parámetros, no trae ningún partido: hay que completar el filtro y
// pulsar BUSCAR en rffm.es y copiar la URL resultante, que incluye
// "?temporada=...&tipojuego=...&competicion=...&grupo=..."):
//   props.pageProps.calendar = {
//     rounds: [ { jornada: '1 (26-09-2026)', equipos: [ {...partido...} ] } ]
//   }
// Cada partido no trae su propia "jornada", así que se copia aquí desde
// la ronda que lo contiene. Se ataca esta forma conocida primero, por ser
// más fiable que la heurística genérica de buscarArrayDePartidos (que se
// deja como respaldo por si la RFFM cambia de nuevo el formato).
function extraerPartidosDeCalendarRFFM(datos) {
  const rounds = datos?.props?.pageProps?.calendar?.rounds;
  if (!Array.isArray(rounds)) return null;
  const partidos = [];
  for (const ronda of rounds) {
    const equipos = Array.isArray(ronda?.equipos) ? ronda.equipos : [];
    for (const p of equipos) {
      if (!p || typeof p !== 'object') continue;
      partidos.push(p.jornada !== undefined && p.jornada !== null && p.jornada !== '' ? p : { ...p, jornada: ronda?.jornada ?? null });
    }
  }
  return partidos.length > 0 ? partidos : null;
}

function extraerNextData(html) {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function pareceUnPartido(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  return buscarCampo(obj, ALIAS_FECHA) !== null
    && buscarCampo(obj, ALIAS_LOCAL) !== null
    && buscarCampo(obj, ALIAS_VISITANTE) !== null;
}

function buscarArrayDePartidos(nodo, profundidadMax = 8, _prof = 0, _visto = new Set()) {
  if (_prof > profundidadMax || !nodo || typeof nodo !== 'object' || _visto.has(nodo)) return null;
  _visto.add(nodo);
  if (Array.isArray(nodo)) {
    if (nodo.length > 0 && nodo.filter(pareceUnPartido).length >= Math.ceil(nodo.length * 0.6)) {
      return nodo;
    }
    for (const item of nodo) {
      const encontrado = buscarArrayDePartidos(item, profundidadMax, _prof + 1, _visto);
      if (encontrado) return encontrado;
    }
    return null;
  }
  for (const valor of Object.values(nodo)) {
    const encontrado = buscarArrayDePartidos(valor, profundidadMax, _prof + 1, _visto);
    if (encontrado) return encontrado;
  }
  return null;
}

// Admite ISO ("2026-10-04..."), "dd/mm/aaaa[ hh:mm]" o timestamp numérico
// (ms o s). Devuelve { fecha: 'aaaa-mm-dd', hora: 'hh:mm'|null } o null si
// no se ha podido interpretar.
function parsearFechaHoraFlexible(fechaBruta, horaBruta) {
  let fecha = null;
  let hora = null;
  if (typeof fechaBruta === 'number') {
    const ms = fechaBruta > 1e12 ? fechaBruta : fechaBruta * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      fecha = d.toISOString().slice(0, 10);
      hora = d.toISOString().slice(11, 16);
    }
  } else {
    const texto = String(fechaBruta).trim();
    const conBarras = texto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
    const iso = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
    if (conBarras) {
      const [, d, m, a, h, min] = conBarras;
      fecha = `${a}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
      if (h) hora = `${h.padStart(2, '0')}:${min}`;
    } else if (iso) {
      const [, a, m, d, h, min] = iso;
      fecha = `${a}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
      if (h) hora = `${h.padStart(2, '0')}:${min}`;
    }
  }
  if (!fecha) return null;
  if (!hora && horaBruta) {
    const h = String(horaBruta).trim().match(/^(\d{1,2}):(\d{2})/);
    if (h) hora = `${h[1].padStart(2, '0')}:${h[2]}`;
  }
  return { fecha, hora };
}

// Error "de negocio" al importar (URL mala, sin datos reconocibles...):
// se distingue de un fallo interno para poder devolver el mensaje tal
// cual tanto desde la ruta manual como desde la sincronización en
// segundo plano (que solo lo apunta en el log, no hay a quién
// respondérselo).
class ErrorImportacion extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

// --- Clasificación automática desde la RFFM ----------------------------
//
// La RFFM publica la clasificación de CADA grupo en una página aparte del
// calendario, pero con los mismos parámetros de temporada/tipojuego/
// competición/grupo - solo cambia el último trozo de la ruta
// ("/competicion/calendario" → "/competicion/clasificaciones"). Confirmado
// inspeccionando en vivo el 27/12/2026: trae un array
// props.pageProps.standings.clasificacion con una fila por CADA equipo del
// grupo (no solo el nuestro), cada una con: posicion, nombre, jugados,
// ganados, empatados, perdidos, goles_a_favor, goles_en_contra, puntos
// (no trae tarjetas, por eso se quedan a 0 en clasificacion_filas). Esto
// hace posible lo que antes no se podía (ver el comentario de la
// migración 39_informe_partido.sql): no hace falta pegar la tabla a mano,
// se reaprovecha la MISMA url de calendario que ya se guarda por equipo.
//
// Cada fila trae además su propio "color" (p.ej. "#41FF1A") y, aparte,
// "promociones" trae la leyenda de la competición entera ([{orden,
// nombre_promocion, color_promocion}, ...], p.ej. "ASCENSO DIRECTO" /
// "PLAYOFF ASCENSO" / "DESCENSOS"). Antes el frontend adivinaba esto
// (el primero "sube", los dos últimos "bajan"), que es justo lo que
// Sergio vio mal: comprobado en vivo que muchas categorías (la suya,
// PRIMERA DIVISIÓN AUTONÓMICA AFICIONADO - Grupo 1, entre otras) no
// tienen ninguna zona de ascenso/descenso definida todavía a mitad de
// temporada - "color" viene vacío en todas las filas y "promociones"
// viene con el array vacío. Se guarda tal cual lo publica la RFFM (nada
// si la RFFM no da nada) en vez de inventar una regla genérica.
function urlClasificacionDesdeCalendario(urlCalendario) {
  try {
    const u = new URL(urlCalendario);
    if (!/\/calendario$/.test(u.pathname)) return null;
    u.pathname = u.pathname.replace(/\/calendario$/, '/clasificaciones');
    return u.toString();
  } catch {
    return null;
  }
}

// Sustituye la clasificación guardada de una competición por la que
// publica ahora mismo la RFFM. No lanza nunca: una competición cuyo
// equipo no tiene URL de RFFM, o cuya página de clasificación no se puede
// leer, simplemente no se toca (y el calendario/resultados se siguen
// importando igual) - se devuelve el motivo para que quien llamó pueda
// mostrarlo si quiere, sin que rompa el resto de la importación.
async function importarClasificacionParaCompeticion(competicionId, urlCalendarioEquipo, clavePropia, nombreClub) {
  const urlClasificacion = urlClasificacionDesdeCalendario(urlCalendarioEquipo);
  if (!urlClasificacion) {
    return { ok: false, motivo: 'No se ha podido deducir la URL de clasificación a partir de la URL de calendario guardada' };
  }
  let respuesta;
  try {
    respuesta = await fetch(urlClasificacion, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        Accept: 'text/html',
      },
    });
  } catch (err) {
    return { ok: false, motivo: `No se ha podido contactar con la RFFM para la clasificación: ${err.message}` };
  }
  if (!respuesta.ok) {
    return { ok: false, motivo: `La RFFM ha respondido con un error (${respuesta.status}) al pedir la clasificación` };
  }
  const html = await respuesta.text();
  const datos = extraerNextData(html);
  const filasRFFM = datos?.props?.pageProps?.standings?.clasificacion;
  if (!Array.isArray(filasRFFM) || filasRFFM.length === 0) {
    return { ok: false, motivo: 'Se ha leído la página pero no se ha encontrado la tabla de clasificación dentro (puede que la RFFM haya cambiado el formato)' };
  }
  const promocionesRFFM = datos?.props?.pageProps?.standings?.promociones;
  const leyenda = Array.isArray(promocionesRFFM)
    ? promocionesRFFM
        .map((p) => ({ orden: Number(p.orden) || 0, nombre: textoDeCampo(p.nombre_promocion), color: textoDeCampo(p.color_promocion) }))
        .filter((p) => p.nombre && p.color)
        .sort((a, b) => a.orden - b.orden)
    : [];

  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query('DELETE FROM clasificacion_filas WHERE competicion_id = $1', [competicionId]);
    for (const f of filasRFFM) {
      const nombreEquipoFila = textoDeCampo(f.nombre);
      if (!nombreEquipoFila) continue;
      const esNuestro = esNuestroEquipo(nombreEquipoFila, clavePropia, nombreClub);
      const colorFila = textoDeCampo(f.color) || null;
      await cliente.query(
        `INSERT INTO clasificacion_filas
           (competicion_id, posicion, equipo_nombre, es_nuestro_equipo, pj, pg, pe, pp, gf, gc, tarjetas_amarillas, tarjetas_rojas, puntos, color)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, 0, $11, $12)`,
        [
          competicionId, Number(f.posicion) || 0, nombreEquipoFila, esNuestro,
          Number(f.jugados) || 0, Number(f.ganados) || 0, Number(f.empatados) || 0, Number(f.perdidos) || 0,
          Number(f.goles_a_favor) || 0, Number(f.goles_en_contra) || 0, Number(f.puntos) || 0, colorFila,
        ]
      );
    }
    await cliente.query(
      'UPDATE competiciones SET clasificacion_leyenda = $1 WHERE id = $2',
      [leyenda.length > 0 ? JSON.stringify(leyenda) : null, competicionId]
    );
    await cliente.query('COMMIT');
    return { ok: true, filas: filasRFFM.length };
  } catch (err) {
    await cliente.query('ROLLBACK');
    return { ok: false, motivo: err.message };
  } finally {
    cliente.release();
  }
}

// Busca (o crea si no existe) la competición del equipo/temporada para
// poder enlazar los partidos importados con el apartado "Competiciones"
// de la app - antes la importación nunca la creaba, así que después de
// importar un calendario la competición no aparecía por ningún sitio.
// El nombre se arma con lo que la propia RFFM devuelve en el calendario
// (p.ej. "PREFERENTE CADETE · Grupo 1"); si por lo que sea no se puede
// leer (formato inesperado), simplemente no se enlaza ninguna y los
// partidos se importan igual, solo que sin competición asociada.
async function obtenerOCrearCompeticion(datos, equipoId, temporadaId, usuarioId) {
  const infoCalendario = datos?.props?.pageProps?.calendar;
  const nombre = [infoCalendario?.competicion, infoCalendario?.grupo]
    .map((t) => (t || '').trim())
    .filter(Boolean)
    .join(' · ');
  if (!nombre) return { competicionId: null, nombreCompeticion: null };

  const { rows: existente } = await pool.query(
    `SELECT id FROM competiciones WHERE equipo_id = $1 AND temporada_id = $2 AND nombre = $3`,
    [equipoId, temporadaId, nombre]
  );
  if (existente[0]) return { competicionId: existente[0].id, nombreCompeticion: nombre };

  try {
    const { rows: creada } = await pool.query(
      `INSERT INTO competiciones (equipo_id, temporada_id, nombre, tipo, creado_por)
       VALUES ($1, $2, $3, 'liga', $4) RETURNING id`,
      [equipoId, temporadaId, nombre, usuarioId]
    );
    return { competicionId: creada[0].id, nombreCompeticion: nombre };
  } catch (err) {
    // condición de carrera con otra importación simultánea del mismo
    // equipo/temporada/nombre (UNIQUE) - basta con releer la que ganó
    if (err.code === '23505') {
      const { rows: ganadora } = await pool.query(
        `SELECT id FROM competiciones WHERE equipo_id = $1 AND temporada_id = $2 AND nombre = $3`,
        [equipoId, temporadaId, nombre]
      );
      if (ganadora[0]) return { competicionId: ganadora[0].id, nombreCompeticion: nombre };
    }
    throw err;
  }
}

// Núcleo de la importación, sin nada de Express: recibe los mismos datos
// que antes llevaba el body de la petición más el usuarioId (para poder
// llamarse también desde la sincronización automática en segundo plano,
// que no tiene una petición HTTP real detrás). Lanza ErrorImportacion
// para los fallos "esperables" (URL inválida, RFFM caída, formato no
// reconocido...) y devuelve el mismo resumen que antes se mandaba tal
// cual como respuesta JSON.
async function importarCalendarioParaEquipo(equipoId, temporadaId, url, usuarioId) {
  let urlValida;
  try {
    urlValida = new URL(url);
  } catch {
    throw new ErrorImportacion(400, 'La URL no es válida');
  }
  if (!/(^|\.)rffm\.es$/.test(urlValida.hostname)) {
    throw new ErrorImportacion(400, 'Por ahora solo se admite un enlace de calendario de rffm.es');
  }

  const { rows: equipoRows } = await pool.query('SELECT nombre_club_competicion FROM equipos WHERE id = $1', [equipoId]);
  if (!equipoRows[0]) throw new ErrorImportacion(404, 'Equipo no encontrado');
  const nombreClub = equipoRows[0].nombre_club_competicion;
  if (!nombreClub) {
    throw new ErrorImportacion(400,
      'A este equipo le falta el "nombre del club en la competición" (cómo os llama la RFFM, ej. "AD Nuevo Baztán"). '
        + 'Rellénalo en la ficha del equipo antes de importar, para poder distinguir el rival en cada partido.');
  }
  const clavePropia = clavesIdentificativas(nombreClub);

  let respuesta;
  try {
    respuesta = await fetch(urlValida.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        Accept: 'text/html',
      },
    });
  } catch (err) {
    throw new ErrorImportacion(502, `No se ha podido contactar con la RFFM: ${err.message}`);
  }
  if (!respuesta.ok) {
    throw new ErrorImportacion(502, `La RFFM ha respondido con un error (${respuesta.status}) para ese enlace`);
  }
  const html = await respuesta.text();
  const datos = extraerNextData(html);
  if (!datos) {
    throw new ErrorImportacion(502,
      'La página se ha podido descargar pero no se ha encontrado el bloque de datos esperado (__NEXT_DATA__). '
        + 'Puede que la RFFM haya cambiado el formato de su web.');
  }
  const partidosEncontrados = extraerPartidosDeCalendarRFFM(datos) || buscarArrayDePartidos(datos);
  if (!partidosEncontrados || partidosEncontrados.length === 0) {
    throw new ErrorImportacion(502,
      'Se ha leído la página pero no se ha reconocido ningún partido dentro de sus datos. '
        + 'Asegúrate de que el enlace es el de la página de RFFM DESPUÉS de elegir la competición y el grupo '
        + 'y pulsar "BUSCAR" (la URL debe llevar al final algo como "?temporada=...&tipojuego=...&competicion=...&grupo=..."); '
        + 'el enlace genérico de "Calendario" sin esos parámetros no lleva partidos. '
        + 'Si el enlace ya los lleva, puede que la RFFM haya cambiado el formato de su web.');
  }

  const { competicionId, nombreCompeticion } = await obtenerOCrearCompeticion(datos, equipoId, temporadaId, usuarioId);

  // La clasificación se trae de su propia página de la RFFM (ver arriba);
  // si falla, no debe tirar abajo la importación de partidos - solo se
  // deja constancia del motivo en el resumen que se devuelve.
  let clasificacion = { ok: false, motivo: 'Esta competición no se ha podido identificar' };
  if (competicionId) {
    clasificacion = await importarClasificacionParaCompeticion(competicionId, url, clavePropia, nombreClub);
  }

  let creados = 0;
  let actualizados = 0;
  let ignorados = 0;
  const rivalesSinReconocer = [];
  const idsValidosDeEstaImportacion = [];

  for (const p of partidosEncontrados) {
    const nombreLocal = textoDeCampo(buscarCampo(p, ALIAS_LOCAL));
    const nombreVisitante = textoDeCampo(buscarCampo(p, ALIAS_VISITANTE));
    const fh = parsearFechaHoraFlexible(buscarCampo(p, ALIAS_FECHA), buscarCampo(p, ALIAS_HORA));
    if (!nombreLocal || !nombreVisitante || !fh) { ignorados++; continue; }

    const localEsNuestro = esNuestroEquipo(nombreLocal, clavePropia, nombreClub);
    const visitanteEsNuestro = esNuestroEquipo(nombreVisitante, clavePropia, nombreClub);
    if (localEsNuestro === visitanteEsNuestro) {
      // o no aparecemos en ninguno de los dos lados, o (raro) en los dos - no se puede decidir el rival
      rivalesSinReconocer.push(`${nombreLocal} - ${nombreVisitante}`);
      ignorados++;
      continue;
    }
    const localVisitante = localEsNuestro ? 'local' : 'visitante';
    const rival = localEsNuestro ? nombreVisitante : nombreLocal;
    const escudoRival = localEsNuestro
      ? urlDeCampo(buscarCampo(p, ALIAS_ESCUDO_VISITANTE))
      : urlDeCampo(buscarCampo(p, ALIAS_ESCUDO_LOCAL));

    const golesLocal = buscarCampo(p, ALIAS_GOLES_LOCAL);
    const golesVisitante = buscarCampo(p, ALIAS_GOLES_VISITANTE);
    const resultadoPropio = localEsNuestro ? golesLocal : golesVisitante;
    const resultadoRival = localEsNuestro ? golesVisitante : golesLocal;
    const jugado = resultadoPropio !== null && resultadoPropio !== undefined
      && resultadoRival !== null && resultadoRival !== undefined;

    const idExterno = String(buscarCampo(p, ALIAS_ID) ?? `${fh.fecha}-${nombreLocal}-${nombreVisitante}`).slice(0, 150);
    const jornada = textoDeCampo(buscarCampo(p, ALIAS_JORNADA));
    const campo = textoDeCampo(buscarCampo(p, ALIAS_CAMPO));
    idsValidosDeEstaImportacion.push(idExterno);

    const { rows: existente } = await pool.query(
      `SELECT id FROM partidos WHERE equipo_id = $1 AND fuente_externa = 'rffm' AND id_externo = $2`,
      [equipoId, idExterno]
    );
    if (existente[0]) {
      await pool.query(
        // sede = COALESCE(sede, $13): si ya hay algo escrito a mano (por
        // ejemplo, la dirección completa añadida tras el autorrelleno) no
        // se pisa nunca; solo se rellena mientras siga vacío.
        `UPDATE partidos SET fecha = $1, hora = $2, rival = $3, local_visitante = $4, jornada = $5,
                              resultado_propio = $6, resultado_rival = $7, jugado = $8, escudo_rival = $9,
                              competicion = $10, competicion_id = $11, sede = COALESCE(sede, $13)
         WHERE id = $12`,
        [
          fh.fecha, fh.hora, rival, localVisitante, jornada || null,
          resultadoPropio ?? null, resultadoRival ?? null, jugado, escudoRival,
          nombreCompeticion, competicionId, existente[0].id, campo,
        ]
      );
      actualizados++;
    } else {
      await pool.query(
        `INSERT INTO partidos (equipo_id, temporada_id, fecha, hora, rival, local_visitante, jornada,
                                resultado_propio, resultado_rival, jugado, escudo_rival, id_externo, fuente_externa,
                                competicion, competicion_id, creado_por, sede)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'rffm', $13, $14, $15, $16)`,
        [
          equipoId, temporadaId, fh.fecha, fh.hora, rival, localVisitante, jornada || null,
          resultadoPropio ?? null, resultadoRival ?? null, jugado, escudoRival, idExterno,
          nombreCompeticion, competicionId, usuarioId, campo,
        ]
      );
      creados++;
    }
  }

  // Limpieza: cualquier partido que ya tuviéramos guardado de esta misma
  // fuente (RFFM) para este equipo y temporada, y que esta importación
  // NO ha vuelto a encontrar, se borra. Esto es lo que permite reparar
  // solo con "volver a importar" los partidos duplicados/con rival
  // inventado que dejó una importación anterior con el reconocimiento de
  // rival equivocado (por ejemplo, antes de este arreglo).
  let eliminados = 0;
  if (idsValidosDeEstaImportacion.length > 0) {
    const { rowCount } = await pool.query(
      `DELETE FROM partidos
        WHERE equipo_id = $1 AND temporada_id = $2 AND fuente_externa = 'rffm'
          AND NOT (id_externo = ANY($3::text[]))`,
      [equipoId, temporadaId, idsValidosDeEstaImportacion]
    );
    eliminados = rowCount;
  }

  await pool.query('UPDATE equipos SET calendario_externo_url = $1 WHERE id = $2', [url, equipoId]);

  return {
    ok: true,
    totalEncontrados: partidosEncontrados.length,
    partidosCreados: creados,
    partidosActualizados: actualizados,
    partidosIgnorados: ignorados,
    partidosEliminados: eliminados,
    competicionNombre: nombreCompeticion,
    rivalesSinReconocer: rivalesSinReconocer.slice(0, 10),
    muestraClaves: Object.keys(partidosEncontrados[0] || {}),
    clasificacionActualizada: clasificacion.ok,
    clasificacionFilas: clasificacion.ok ? clasificacion.filas : null,
    clasificacionError: clasificacion.ok ? null : clasificacion.motivo,
  };
}

// POST /api/partidos/importar-calendario - trae el calendario de un
// equipo desde una URL de RFFM y crea/actualiza sus partidos. body:
// { equipoId, temporadaId, url }. Guarda la url en el equipo para poder
// re-sincronizar más adelante con un clic (o automáticamente, ver
// sincronizarTodosLosCalendarios más abajo). Requiere que el equipo tenga
// rellenado "nombreClubCompeticion" (cómo nos llama la RFFM, ej. "AD
// Nuevo Baztán") para poder distinguir dentro de cada partido cuál de
// los dos equipos somos nosotros y cuál es el rival.
router.post('/importar-calendario', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  const { equipoId, temporadaId, url } = req.body;
  if (!equipoId || !temporadaId || !url) {
    return res.status(400).json({ error: 'equipoId, temporadaId y url son obligatorios' });
  }
  if (!roles.some((r) => GESTION_DEPORTIVA.includes(r))) {
    const autorizado = await usuarioEsPersonalDelEquipo(usuarioId, equipoId);
    if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    const resultado = await importarCalendarioParaEquipo(equipoId, temporadaId, url, usuarioId);
    res.json(resultado);
  } catch (err) {
    if (err instanceof ErrorImportacion) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error al importar el calendario' });
  }
});

// Vuelve a importar el calendario de TODOS los equipos que ya tengan una
// URL de RFFM guardada (la que deja "importar-calendario" cada vez que se
// usa desde la ficha). Se usa tanto desde el botón manual "Actualizar
// todos los calendarios" como desde la sincronización automática en
// segundo plano. Secuencial y con una pequeña pausa entre equipos para no
// bombardear la web de la RFFM con peticiones simultáneas.
async function sincronizarTodosLosCalendarios(usuarioId) {
  const { rows: equiposConUrl } = await pool.query(
    `SELECT id, nombre, temporada_id, calendario_externo_url
       FROM equipos
      WHERE calendario_externo_url IS NOT NULL AND calendario_externo_url <> ''`
  );
  const resultados = [];
  for (const eq of equiposConUrl) {
    try {
      const resultado = await importarCalendarioParaEquipo(eq.id, eq.temporada_id, eq.calendario_externo_url, usuarioId);
      resultados.push({ equipoId: eq.id, equipoNombre: eq.nombre, ok: true, ...resultado });
    } catch (err) {
      const mensaje = err instanceof ErrorImportacion ? err.message : (err.message || 'Error inesperado');
      resultados.push({ equipoId: eq.id, equipoNombre: eq.nombre, ok: false, error: mensaje });
    }
    // pausa cortés entre equipo y equipo (no aplica tras el último)
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return resultados;
}

// POST /api/partidos/sincronizar-todos - botón manual de "actualizar
// ahora" para dirección deportiva/administración: relanza la importación
// de todos los equipos con URL de RFFM guardada, de golpe.
router.post('/sincronizar-todos', autenticar, requiereRol(...GESTION_DEPORTIVA), async (req, res) => {
  try {
    const resultados = await sincronizarTodosLosCalendarios(req.usuario.id);
    res.json({ ok: true, resultados });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al sincronizar los calendarios' });
  }
});

// Sincronización automática en segundo plano: para que los resultados y
// próximos partidos de TODOS los equipos se mantengan al día sin que
// nadie tenga que acordarse de pulsar "importar" cada semana. Se lanza
// una vez poco después de arrancar el servidor (por si acaba de haber un
// despliegue) y luego cada pocas horas mientras el proceso siga vivo. No
// hace falta ninguna pieza nueva de infraestructura (cron del sistema,
// servicio aparte...): con que el proceso de Node seguir arrancado dentro
// del contenedor Docker vale, que es como ya funciona NUBAPP en producción.
const INTERVALO_SINCRONIZACION_MS = 6 * 60 * 60 * 1000; // cada 6 horas
function iniciarSincronizacionAutomatica() {
  async function ejecutar() {
    try {
      const resultados = await sincronizarTodosLosCalendarios(null);
      const ok = resultados.filter((r) => r.ok).length;
      const conError = resultados.length - ok;
      console.log(`[calendario RFFM] Sincronización automática: ${resultados.length} equipo(s) con URL, ${ok} ok, ${conError} con error.`);
      resultados.filter((r) => !r.ok).forEach((r) => console.log(`[calendario RFFM]   - ${r.equipoNombre}: ${r.error}`));
    } catch (err) {
      console.error('[calendario RFFM] Fallo inesperado en la sincronización automática:', err);
    }
  }
  setTimeout(ejecutar, 2 * 60 * 1000); // primera pasada 2 min después de arrancar
  setInterval(ejecutar, INTERVALO_SINCRONIZACION_MS);
}

router.iniciarSincronizacionAutomatica = iniciarSincronizacionAutomatica;
router.importarClasificacionParaCompeticion = importarClasificacionParaCompeticion;
router.clavesIdentificativas = clavesIdentificativas;

module.exports = router;
