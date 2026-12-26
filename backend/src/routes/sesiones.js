// Sesiones de entrenamiento y control de asistencia. Pensado sobre todo
// para los deportes individuales (Muay Thai, pádel, tenis...), donde no
// hay "partidos" y la asistencia es la métrica que de verdad importa —
// pero funciona igual para cualquier equipo, de equipo o individual.
//
// Mismo criterio de visibilidad que en equipos.js/partidos.js:
// administrador/dirección deportiva/coordinador ven y gestionan todo;
// entrenador/monitor solo lo suyo (equipo_personal).
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { autenticar } = require('../middleware/auth');
const { ACCESO_TOTAL_LECTURA, GESTION_DEPORTIVA } = require('../middleware/permisos');

function filaASesion(fila) {
  return {
    id: fila.id,
    equipoId: fila.equipo_id,
    temporadaId: fila.temporada_id,
    fecha: fila.fecha,
    horaInicio: fila.hora_inicio,
    titulo: fila.titulo,
    cancelada: fila.cancelada,
    motivoCancelacion: fila.motivo_cancelacion,
    esRecuperacion: fila.es_recuperacion,
    soloDeportistaId: fila.solo_deportista_id,
    recuperaSesionId: fila.recupera_sesion_id,
    objetivos: fila.objetivos,
    materiales: fila.materiales,
    observaciones: fila.observaciones,
  };
}

// Tarea de una sesión = una fila de sesion_ejercicios, con los datos del
// ejercicio ya unidos (título, descripción, esquema visual) para pintar
// la tarjeta de la tarea sin otra petición aparte.
function filaATarea(fila) {
  return {
    ejercicioId: fila.ejercicio_id,
    orden: fila.orden,
    duracionMin: fila.duracion_min,
    notas: fila.notas,
    titulo: fila.titulo,
    descripcion: fila.descripcion,
    imagenUrl: fila.imagen_url,
    pdfUrl: fila.pdf_url,
    videoUrl: fila.video_url,
    naturaleza: fila.naturaleza,
    tipologia: fila.tipologia,
    detalle: fila.detalle,
  };
}

// El lunes de la semana a la que pertenece una fecha (AAAA-MM-DD) —
// misma noción de "semana" en todo el calendario de planificación.
function lunesDeLaSemana(fechaISO) {
  const f = new Date(fechaISO + 'T00:00:00Z');
  const diaSemana = (f.getUTCDay() + 6) % 7; // 0 = lunes
  f.setUTCDate(f.getUTCDate() - diaSemana);
  return f.toISOString().slice(0, 10);
}

function filaAAsistencia(fila) {
  return {
    deportistaId: fila.deportista_id,
    nombre: fila.nombre,
    apellidos: fila.apellidos,
    asistio: fila.asistio,
    justificada: fila.justificada,
    confirmacionPrevia: fila.confirmacion_previa,
  };
}

async function usuarioEsPersonalDelEquipo(usuarioId, equipoId) {
  const { rows } = await pool.query(
    'SELECT 1 FROM equipo_personal WHERE equipo_id = $1 AND usuario_id = $2 LIMIT 1',
    [equipoId, usuarioId]
  );
  return rows.length > 0;
}

async function puedeGestionarEquipo(req, equipoId) {
  const { roles, id: usuarioId } = req.usuario;
  if (roles.some((r) => GESTION_DEPORTIVA.includes(r))) return true;
  return usuarioEsPersonalDelEquipo(usuarioId, equipoId);
}

async function puedeVerEquipo(req, equipoId) {
  const { roles, id: usuarioId } = req.usuario;
  if (roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) return true;
  return usuarioEsPersonalDelEquipo(usuarioId, equipoId);
}

// GET /api/sesiones?equipoId=&temporadaId=
router.get('/', autenticar, async (req, res) => {
  const { equipoId, temporadaId } = req.query;
  if (!equipoId) return res.status(400).json({ error: 'equipoId es obligatorio' });
  if (!(await puedeVerEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  const condiciones = ['s.equipo_id = $1'];
  const parametros = [equipoId];
  if (temporadaId) {
    parametros.push(temporadaId);
    condiciones.push(`s.temporada_id = $${parametros.length}`);
  }
  try {
    // De más cercana a más lejana: primero las de hoy en adelante (la de
    // hoy o mañana la primera de todas), y después las ya pasadas, con la
    // más reciente de esas arriba - así entras y lo primero que ves es lo
    // próximo que toca, no la sesión más lejana en el tiempo (antes salía
    // al revés, ver petición de Sergio del 2026-10-13).
    const { rows } = await pool.query(
      `SELECT s.* FROM sesiones s WHERE ${condiciones.join(' AND ')}
       ORDER BY (s.fecha < CURRENT_DATE),
                CASE WHEN s.fecha >= CURRENT_DATE THEN s.fecha END ASC,
                CASE WHEN s.fecha < CURRENT_DATE THEN s.fecha END DESC,
                s.hora_inicio ASC NULLS LAST`,
      parametros
    );
    res.json(rows.map(filaASesion));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar las sesiones' });
  }
});

// GET /api/sesiones/resumen-asistencia?equipoId=&temporadaId= - por cada
// deportista de la plantilla: sesiones convocado, asistidas y faltas sin
// justificar. Es la base del futuro aviso de "faltas sin justificar" en
// el dashboard de Inicio.
router.get('/resumen-asistencia', autenticar, async (req, res) => {
  const { equipoId, temporadaId } = req.query;
  if (!equipoId || !temporadaId) return res.status(400).json({ error: 'equipoId y temporadaId son obligatorios' });
  if (!(await puedeVerEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    const { rows } = await pool.query(
      `SELECT d.id AS deportista_id, d.nombre, d.apellidos,
              COUNT(a.id) FILTER (WHERE a.id IS NOT NULL) AS convocado,
              COUNT(a.id) FILTER (WHERE a.asistio = TRUE) AS asistidas,
              COUNT(a.id) FILTER (WHERE a.asistio = FALSE AND a.justificada = FALSE) AS faltas_sin_justificar
       FROM deportista_equipo_temporada det
       JOIN deportistas d ON d.id = det.deportista_id
       JOIN sesiones s ON s.equipo_id = det.equipo_id AND s.temporada_id = det.temporada_id AND s.cancelada = FALSE
         AND (s.solo_deportista_id IS NULL OR s.solo_deportista_id = d.id)
       LEFT JOIN asistencia a ON a.sesion_id = s.id AND a.deportista_id = d.id
       WHERE det.equipo_id = $1 AND det.temporada_id = $2
       GROUP BY d.id, d.nombre, d.apellidos
       ORDER BY d.apellidos, d.nombre`,
      [equipoId, temporadaId]
    );
    res.json(rows.map((f) => ({
      deportistaId: f.deportista_id,
      nombre: f.nombre,
      apellidos: f.apellidos,
      convocado: Number(f.convocado),
      asistidas: Number(f.asistidas),
      faltasSinJustificar: Number(f.faltas_sin_justificar),
    })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al calcular el resumen de asistencia' });
  }
});

// GET /api/sesiones/confirmaciones?desde=&hasta= - para cada sesión de
// cada equipo que el usuario puede gestionar (todos si es
// administración/dirección deportiva, solo los suyos si es
// coordinador/entrenador/monitor) en ese rango de fechas: la plantilla
// entera dividida en quién ha confirmado, quién ha dicho que no y quién
// sigue sin contestar. Es la base de la tarjeta "Confirmaciones de la
// semana" en Inicio (ver también GET /partidos/confirmaciones, análogo
// para partidos).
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
      condicionEquipo = `AND EXISTS (SELECT 1 FROM equipo_personal ep WHERE ep.equipo_id = s.equipo_id AND ep.usuario_id = $${parametros.length})`;
    }
    const { rows: sesiones } = await pool.query(
      `SELECT s.id, s.equipo_id, s.fecha, s.hora_inicio, s.titulo, s.solo_deportista_id,
              e.nombre AS equipo_nombre, dep.nombre AS deporte_nombre
       FROM sesiones s
       JOIN equipos e ON e.id = s.equipo_id
       JOIN deportes dep ON dep.id = e.deporte_id
       WHERE s.fecha BETWEEN $1 AND $2 AND s.cancelada = FALSE ${condicionEquipo}
       ORDER BY s.fecha, s.hora_inicio NULLS LAST`,
      parametros
    );
    const resultado = [];
    for (const s of sesiones) {
      const { rows: plantilla } = s.solo_deportista_id
        ? await pool.query(
            `SELECT d.id AS deportista_id, d.nombre, d.apellidos, a.confirmacion_previa
             FROM deportistas d
             LEFT JOIN asistencia a ON a.sesion_id = $1 AND a.deportista_id = d.id
             WHERE d.id = $2`,
            [s.id, s.solo_deportista_id]
          )
        : await pool.query(
            `SELECT d.id AS deportista_id, d.nombre, d.apellidos, a.confirmacion_previa
             FROM deportista_equipo_temporada det
             JOIN deportistas d ON d.id = det.deportista_id
             LEFT JOIN asistencia a ON a.sesion_id = $1 AND a.deportista_id = d.id
             WHERE det.equipo_id = $2
             ORDER BY d.apellidos, d.nombre`,
            [s.id, s.equipo_id]
          );
      const aNombre = (f) => ({ deportistaId: f.deportista_id, nombre: f.nombre, apellidos: f.apellidos });
      resultado.push({
        id: s.id,
        tipo: 'sesion',
        equipoId: s.equipo_id,
        equipoNombre: s.equipo_nombre,
        deporteNombre: s.deporte_nombre,
        fecha: s.fecha,
        horaInicio: s.hora_inicio,
        titulo: s.titulo,
        confirmados: plantilla.filter((f) => f.confirmacion_previa === 'confirmado').map(aNombre),
        rechazados: plantilla.filter((f) => f.confirmacion_previa === 'rechazado').map(aNombre),
        pendientes: plantilla.filter((f) => !f.confirmacion_previa || f.confirmacion_previa === 'pendiente').map(aNombre),
      });
    }
    res.json(resultado);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar las confirmaciones de sesiones' });
  }
});

// POST /api/sesiones - crear sesión (fecha/hora/título), o una sesión de
// recuperación individual si se manda esRecuperacion + soloDeportistaId
// (opcionalmente enlazada a la sesión de grupo que se recupera, vía
// recuperaSesionId, para que quede constancia de cuál era).
router.post('/', autenticar, async (req, res) => {
  const {
    equipoId, temporadaId, fecha, horaInicio, titulo,
    cancelada, motivoCancelacion,
    esRecuperacion, soloDeportistaId, recuperaSesionId,
  } = req.body;
  if (!equipoId || !temporadaId || !fecha) {
    return res.status(400).json({ error: 'equipoId, temporadaId y fecha son obligatorios' });
  }
  if (esRecuperacion && !soloDeportistaId) {
    return res.status(400).json({ error: 'Una sesión de recuperación necesita el deportista al que pertenece' });
  }
  if (!(await puedeGestionarEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO sesiones (
         equipo_id, temporada_id, fecha, hora_inicio, titulo, creado_por,
         cancelada, motivo_cancelacion, es_recuperacion, solo_deportista_id, recupera_sesion_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        equipoId, temporadaId, fecha, horaInicio || null, titulo || null, req.usuario.id,
        cancelada || false, motivoCancelacion || null,
        esRecuperacion || false, soloDeportistaId || null, recuperaSesionId || null,
      ]
    );
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear la sesión' });
  }
});

// =====================================================================
// Asistencia mensual (cuadrícula visual: toda la plantilla x días del
// mes, con entreno/partido/libre por columna) — ver conversación con
// Sergio: quiere algo más visual que la lista de sesiones de arriba,
// pensado para marcar asistencia muy rápido desde una pantalla amplia.
//
// Decisiones de diseño importantes:
//  - El "tipo" de cada día (entreno/partido/libre) NO es un dato nuevo
//    que haya que mantener a mano: se deduce de si ese día hay una
//    sesión de grupo (tabla sesiones, excluyendo recuperaciones, que son
//    de un solo deportista) y/o un partido (tabla partidos, ya existente
//    para las estadísticas). Así nunca se desincroniza de lo que ya hay
//    en "Sesiones y asistencia" ni en "Partidos".
//  - Marcar una celda de un día que todavía no tiene sesión de grupo
//    crea esa sesión sobre la marcha (sin título, sin cancelar) — es la
//    MISMA sesión que luego aparece en la tabla de siempre, no un
//    sistema aparte. Si luego se borra esa sesión desde allí, se borra
//    también su asistencia (ON DELETE CASCADE, como siempre).
//  - Los 5 estados de una celda se guardan reutilizando asistio/
//    justificada (para que el resumen de faltas sin justificar y el
//    aviso del dashboard seguro sigan funcionando igual) más la nueva
//    columna estado_especial para lesionado/sancionado:
//      asistió            → asistio=true,  justificada=false, especial=NULL
//      falta               → asistio=false, justificada=false, especial=NULL
//      falta justificada   → asistio=false, justificada=true,  especial=NULL
//      lesionado           → asistio=false, justificada=true,  especial='lesionado'
//      sancionado          → asistio=false, justificada=true,  especial='sancionado'
//      sin marcar          → se borra la fila de asistencia
// =====================================================================

const ESTADOS_CUADRICULA = ['asistio', 'falta', 'justificada', 'lesionado', 'sancionado'];

function estadoAFilaAsistencia(estado) {
  if (estado === 'asistio') return { asistio: true, justificada: false, estadoEspecial: null };
  if (estado === 'falta') return { asistio: false, justificada: false, estadoEspecial: null };
  if (estado === 'justificada') return { asistio: false, justificada: true, estadoEspecial: null };
  if (estado === 'lesionado') return { asistio: false, justificada: true, estadoEspecial: 'lesionado' };
  if (estado === 'sancionado') return { asistio: false, justificada: true, estadoEspecial: 'sancionado' };
  return null; // estado null/desconocido = "sin marcar" → se borra la fila
}

function filaAEstadoCuadricula(fila) {
  if (fila.estado_especial) return fila.estado_especial;
  if (fila.asistio === true) return 'asistio';
  if (fila.asistio === false) return fila.justificada ? 'justificada' : 'falta';
  return null; // asistio === null: todavía sin marcar (puede existir la fila solo por confirmación previa del deportista)
}

// Busca la sesión de GRUPO (no recuperación) de ese equipo ese día, o la
// crea sin título si no existe todavía — para que marcar una celda nunca
// falle solo porque nadie había dado de alta la sesión antes.
async function buscarOCrearSesionDelDia(client, { equipoId, temporadaId, fecha, usuarioId }) {
  const { rows } = await client.query(
    `SELECT id FROM sesiones WHERE equipo_id = $1 AND fecha = $2 AND es_recuperacion = FALSE LIMIT 1`,
    [equipoId, fecha]
  );
  if (rows[0]) return rows[0].id;
  const { rows: creada } = await client.query(
    `INSERT INTO sesiones (equipo_id, temporada_id, fecha, creado_por) VALUES ($1, $2, $3, $4) RETURNING id`,
    [equipoId, temporadaId, fecha, usuarioId]
  );
  return creada[0].id;
}

// GET /api/sesiones/cuadricula-mensual?equipoId=&temporadaId=&anio=&mes=
// (mes en 1-12) - toda la plantilla, los días de ese mes con su tipo
// (entreno/partido/libre) y el estado de cada celda, más un resumen del
// mes por jugador.
router.get('/cuadricula-mensual', autenticar, async (req, res) => {
  const { equipoId, temporadaId, anio, mes } = req.query;
  if (!equipoId || !temporadaId || !anio || !mes) {
    return res.status(400).json({ error: 'equipoId, temporadaId, anio y mes son obligatorios' });
  }
  if (!(await puedeVerEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  const anioNum = Number(anio);
  const mesNum = Number(mes);
  const desde = `${anioNum}-${String(mesNum).padStart(2, '0')}-01`;
  const numDias = new Date(Date.UTC(anioNum, mesNum, 0)).getUTCDate();
  const hasta = `${anioNum}-${String(mesNum).padStart(2, '0')}-${String(numDias).padStart(2, '0')}`;
  try {
    const [{ rows: jugadores }, { rows: sesionesDelMes }, { rows: partidosDelMes }, { rows: asistencias }] = await Promise.all([
      pool.query(
        `SELECT d.id, d.nombre, d.apellidos, det.dorsal
         FROM deportista_equipo_temporada det
         JOIN deportistas d ON d.id = det.deportista_id
         WHERE det.equipo_id = $1 AND det.temporada_id = $2
         ORDER BY det.dorsal NULLS LAST, d.apellidos, d.nombre`,
        [equipoId, temporadaId]
      ),
      pool.query(
        `SELECT fecha FROM sesiones
         WHERE equipo_id = $1 AND temporada_id = $2 AND es_recuperacion = FALSE AND cancelada = FALSE
           AND fecha BETWEEN $3 AND $4`,
        [equipoId, temporadaId, desde, hasta]
      ),
      pool.query(
        `SELECT fecha, rival FROM partidos WHERE equipo_id = $1 AND temporada_id = $2 AND fecha BETWEEN $3 AND $4`,
        [equipoId, temporadaId, desde, hasta]
      ),
      pool.query(
        `SELECT s.fecha, a.deportista_id, a.asistio, a.justificada, a.estado_especial
         FROM asistencia a
         JOIN sesiones s ON s.id = a.sesion_id
         WHERE s.equipo_id = $1 AND s.temporada_id = $2 AND s.es_recuperacion = FALSE
           AND s.fecha BETWEEN $3 AND $4`,
        [equipoId, temporadaId, desde, hasta]
      ),
    ]);

    const diasConSesion = new Set(sesionesDelMes.map((f) => f.fecha.toISOString().slice(0, 10)));
    const partidosPorFecha = {};
    partidosDelMes.forEach((f) => { partidosPorFecha[f.fecha.toISOString().slice(0, 10)] = f.rival; });

    const dias = [];
    for (let d = 1; d <= numDias; d++) {
      const fecha = `${anioNum}-${String(mesNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      dias.push({
        fecha,
        tieneSesion: diasConSesion.has(fecha),
        tienePartido: Object.prototype.hasOwnProperty.call(partidosPorFecha, fecha),
        rival: partidosPorFecha[fecha] || null,
      });
    }

    const estados = {};
    const resumenPorJugador = {};
    jugadores.forEach((j) => { resumenPorJugador[j.id] = { asistio: 0, falta: 0, justificada: 0, lesionado: 0, sancionado: 0, total: 0 }; });
    asistencias.forEach((fila) => {
      const fecha = fila.fecha.toISOString().slice(0, 10);
      const estado = filaAEstadoCuadricula(fila);
      if (!estado) return;
      estados[`${fila.deportista_id}|${fecha}`] = estado;
      const r = resumenPorJugador[fila.deportista_id];
      if (r) { r[estado]++; r.total++; }
    });

    const resumen = Object.fromEntries(
      Object.entries(resumenPorJugador).map(([deportistaId, r]) => [
        deportistaId,
        { ...r, porcentaje: r.total > 0 ? Math.round((r.asistio / r.total) * 100) : null },
      ])
    );

    res.json({
      jugadores: jugadores.map((j) => ({ id: j.id, nombre: j.nombre, apellidos: j.apellidos, dorsal: j.dorsal })),
      dias,
      estados,
      resumen,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la cuadrícula de asistencia' });
  }
});

// PUT /api/sesiones/cuadricula-mensual - marcar la celda de UN jugador en
// UN día (body: equipoId, temporadaId, fecha, deportistaId, estado).
// estado puede ser uno de ESTADOS_CUADRICULA o null para dejarlo sin marcar.
router.put('/cuadricula-mensual', autenticar, async (req, res) => {
  const { equipoId, temporadaId, fecha, deportistaId, estado } = req.body;
  if (!equipoId || !temporadaId || !fecha || !deportistaId) {
    return res.status(400).json({ error: 'equipoId, temporadaId, fecha y deportistaId son obligatorios' });
  }
  if (estado !== null && estado !== undefined && !ESTADOS_CUADRICULA.includes(estado)) {
    return res.status(400).json({ error: `estado debe ser uno de: ${ESTADOS_CUADRICULA.join(', ')} (o null)` });
  }
  if (!(await puedeGestionarEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const sesionId = await buscarOCrearSesionDelDia(client, { equipoId, temporadaId, fecha, usuarioId: req.usuario.id });
    const fila = estadoAFilaAsistencia(estado);
    if (!fila) {
      await client.query('DELETE FROM asistencia WHERE sesion_id = $1 AND deportista_id = $2', [sesionId, deportistaId]);
    } else {
      await client.query(
        `INSERT INTO asistencia (sesion_id, deportista_id, asistio, justificada, estado_especial, registrado_por)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (sesion_id, deportista_id) DO UPDATE SET
           asistio = EXCLUDED.asistio,
           justificada = EXCLUDED.justificada,
           estado_especial = EXCLUDED.estado_especial,
           registrado_por = EXCLUDED.registrado_por`,
        [sesionId, deportistaId, fila.asistio, fila.justificada, fila.estadoEspecial, req.usuario.id]
      );
    }
    await client.query('COMMIT');
    res.json({ ok: true, sesionId });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Error al guardar la asistencia' });
  } finally {
    client.release();
  }
});

// PUT /api/sesiones/cuadricula-mensual/marcar-todos - atajo para "todos
// asistieron" (o cualquier otro estado) de golpe para toda la plantilla
// un día concreto; luego se puede ir corrigiendo uno a uno con el PUT de
// arriba (pedido explícito de Sergio: marcar todos y después las
// excepciones, en vez de jugador a jugador desde cero).
router.put('/cuadricula-mensual/marcar-todos', autenticar, async (req, res) => {
  const { equipoId, temporadaId, fecha, estado } = req.body;
  if (!equipoId || !temporadaId || !fecha) {
    return res.status(400).json({ error: 'equipoId, temporadaId y fecha son obligatorios' });
  }
  if (!ESTADOS_CUADRICULA.includes(estado)) {
    return res.status(400).json({ error: `estado debe ser uno de: ${ESTADOS_CUADRICULA.join(', ')}` });
  }
  if (!(await puedeGestionarEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  const fila = estadoAFilaAsistencia(estado);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const sesionId = await buscarOCrearSesionDelDia(client, { equipoId, temporadaId, fecha, usuarioId: req.usuario.id });
    await client.query(
      `INSERT INTO asistencia (sesion_id, deportista_id, asistio, justificada, estado_especial, registrado_por)
       SELECT $1, det.deportista_id, $2, $3, $4, $5
       FROM deportista_equipo_temporada det
       WHERE det.equipo_id = $6 AND det.temporada_id = $7
       ON CONFLICT (sesion_id, deportista_id) DO UPDATE SET
         asistio = EXCLUDED.asistio,
         justificada = EXCLUDED.justificada,
         estado_especial = EXCLUDED.estado_especial,
         registrado_por = EXCLUDED.registrado_por`,
      [sesionId, fila.asistio, fila.justificada, fila.estadoEspecial, req.usuario.id, equipoId, temporadaId]
    );
    await client.query('COMMIT');
    res.json({ ok: true, sesionId });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Error al marcar a toda la plantilla' });
  } finally {
    client.release();
  }
});

// PUT /api/sesiones/:id - editar datos, o cancelarla (con motivo).
router.put('/:id', autenticar, async (req, res) => {
  try {
    const { rows: actual } = await pool.query('SELECT equipo_id FROM sesiones WHERE id = $1', [req.params.id]);
    if (!actual[0]) return res.status(404).json({ error: 'Sesión no encontrada' });
    if (!(await puedeGestionarEquipo(req, actual[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    const { fecha, horaInicio, titulo, cancelada, motivoCancelacion, objetivos, materiales, observaciones } = req.body;
    const { rows } = await pool.query(
      `UPDATE sesiones SET
         fecha = COALESCE($1, fecha),
         hora_inicio = COALESCE($2, hora_inicio),
         titulo = COALESCE($3, titulo),
         cancelada = COALESCE($4, cancelada),
         motivo_cancelacion = COALESCE($5, motivo_cancelacion),
         objetivos = COALESCE($6, objetivos),
         materiales = COALESCE($7, materiales),
         observaciones = COALESCE($8, observaciones)
       WHERE id = $9 RETURNING id`,
      [fecha, horaInicio, titulo, cancelada, motivoCancelacion, objetivos, materiales, observaciones, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Sesión no encontrada' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar la sesión' });
  }
});

// DELETE /api/sesiones/:id - eliminar sesión mal creada (con su
// asistencia asociada, por el ON DELETE CASCADE).
router.delete('/:id', autenticar, async (req, res) => {
  try {
    const { rows: actual } = await pool.query('SELECT equipo_id FROM sesiones WHERE id = $1', [req.params.id]);
    if (!actual[0]) return res.status(404).json({ error: 'Sesión no encontrada' });
    if (!(await puedeGestionarEquipo(req, actual[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    await pool.query('DELETE FROM sesiones WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar la sesión' });
  }
});

// GET /api/sesiones/:id/asistencia - asistencia de TODA la plantilla del
// equipo de esa sesión (con o sin fila de asistencia todavía) — salvo que
// sea una sesión de recuperación, que solo es de un deportista concreto.
router.get('/:id/asistencia', autenticar, async (req, res) => {
  try {
    const { rows: sesion } = await pool.query('SELECT * FROM sesiones WHERE id = $1', [req.params.id]);
    if (!sesion[0]) return res.status(404).json({ error: 'Sesión no encontrada' });
    if (!(await puedeVerEquipo(req, sesion[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    const { rows } = sesion[0].solo_deportista_id
      ? await pool.query(
          `SELECT d.id AS deportista_id, d.nombre, d.apellidos,
                  a.asistio, a.justificada, a.confirmacion_previa
           FROM deportistas d
           LEFT JOIN asistencia a ON a.sesion_id = $1 AND a.deportista_id = d.id
           WHERE d.id = $2`,
          [req.params.id, sesion[0].solo_deportista_id]
        )
      : await pool.query(
          `SELECT d.id AS deportista_id, d.nombre, d.apellidos,
                  a.asistio, a.justificada, a.confirmacion_previa
           FROM deportista_equipo_temporada det
           JOIN deportistas d ON d.id = det.deportista_id
           LEFT JOIN asistencia a ON a.sesion_id = $1 AND a.deportista_id = d.id
           WHERE det.equipo_id = $2 AND det.temporada_id = $3
           ORDER BY d.apellidos, d.nombre`,
          [req.params.id, sesion[0].equipo_id, sesion[0].temporada_id]
        );
    res.json({ sesion: filaASesion(sesion[0]), asistencia: rows.map(filaAAsistencia) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la asistencia' });
  }
});

// GET /api/sesiones/calendario?deportistaId=&desde=&hasta= - todas las
// sesiones relevantes para UN deportista en un rango de fechas: las de
// grupo de cualquier equipo en el que esté fichado, más sus sesiones de
// recuperación individuales. Pensado para "Mi calendario" en su ficha,
// distinguiendo clase habitual (es_recuperacion = FALSE) de recuperación.
router.get('/calendario', autenticar, async (req, res) => {
  const { deportistaId, desde, hasta } = req.query;
  if (!deportistaId || !desde || !hasta) {
    return res.status(400).json({ error: 'deportistaId, desde y hasta son obligatorios' });
  }
  try {
    const { roles, id: usuarioId, deportistaId: propioDeportistaId } = req.usuario;
    // Un deportista que entra con su propio usuario siempre puede ver SU
    // calendario (es la base de "Mi app" - confirmar asistencia, ver el
    // mes...) sin necesitar ningún equipo_personal asignado.
    const esElMismo = Boolean(propioDeportistaId) && propioDeportistaId === deportistaId;
    if (!esElMismo && !roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) {
      const { rows: equiposDelDeportista } = await pool.query(
        'SELECT DISTINCT equipo_id FROM deportista_equipo_temporada WHERE deportista_id = $1',
        [deportistaId]
      );
      let autorizado = false;
      for (const eq of equiposDelDeportista) {
        if (await usuarioEsPersonalDelEquipo(usuarioId, eq.equipo_id)) { autorizado = true; break; }
      }
      if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    // Se añade también la asistencia de ESE deportista a cada sesión (con
    // o sin fila todavía): confirmacion_previa/motivo/motivo_texto son lo
    // que él mismo marca desde su app; asistio/justificada es lo que
    // marca el monitor/entrenador el día de la sesión (nunca editable por
    // el deportista). Así una sola llamada sirve tanto para "Inicio"
    // (confirmar semana en curso/siguiente + calendario del mes) como
    // para la pestaña "Asistencia" (histórico real).
    const { rows } = await pool.query(
      `SELECT s.*, e.nombre AS equipo_nombre, dep.nombre AS deporte_nombre,
              a.confirmacion_previa, a.motivo, a.motivo_texto, a.asistio, a.justificada
       FROM sesiones s
       JOIN equipos e ON e.id = s.equipo_id
       JOIN deportes dep ON dep.id = e.deporte_id
       LEFT JOIN asistencia a ON a.sesion_id = s.id AND a.deportista_id = $1
       WHERE s.fecha BETWEEN $2 AND $3
         AND (
           s.solo_deportista_id = $1
           OR (s.solo_deportista_id IS NULL AND EXISTS (
             SELECT 1 FROM deportista_equipo_temporada det
             WHERE det.deportista_id = $1 AND det.equipo_id = s.equipo_id AND det.temporada_id = s.temporada_id
           ))
         )
       ORDER BY s.fecha, s.hora_inicio NULLS LAST`,
      [deportistaId, desde, hasta]
    );
    res.json(rows.map((f) => ({
      ...filaASesion(f),
      equipoNombre: f.equipo_nombre,
      deporteNombre: f.deporte_nombre,
      confirmacionPrevia: f.confirmacion_previa || 'pendiente',
      motivo: f.motivo,
      motivoTexto: f.motivo_texto,
      asistio: f.asistio,
      justificada: f.justificada,
    })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar el calendario' });
  }
});

// PUT /api/sesiones/:id/mi-confirmacion - el propio deportista confirma o
// rechaza su asistencia a UNA sesión (antes de que se celebre), con motivo
// si rechaza (enfermo/lesión/trabajo/otro, con texto libre si es "otro").
// El deportista_id SIEMPRE se saca de su propio login (req.usuario), nunca
// de un parámetro que pudiera venir manipulado - así nunca puede marcar la
// asistencia de otro. Esto nunca toca asistio/justificada: esos campos son
// solo del monitor/entrenador (ver PUT /:id/asistencia/:deportistaId).
const MOTIVOS_VALIDOS = ['enfermo', 'lesion', 'trabajo', 'otro'];
router.put('/:id/mi-confirmacion', autenticar, async (req, res) => {
  const { estado, motivo, motivoTexto } = req.body;
  const deportistaId = req.usuario.deportistaId;
  if (!deportistaId) {
    return res.status(403).json({ error: 'Tu usuario no tiene una ficha de deportista enlazada' });
  }
  if (!['pendiente', 'confirmado', 'rechazado'].includes(estado)) {
    return res.status(400).json({ error: "estado debe ser 'pendiente', 'confirmado' o 'rechazado'" });
  }
  if (estado === 'rechazado' && !MOTIVOS_VALIDOS.includes(motivo)) {
    return res.status(400).json({ error: `Si no asistes, el motivo debe ser una de: ${MOTIVOS_VALIDOS.join(', ')}` });
  }
  try {
    const { rows: sesion } = await pool.query('SELECT * FROM sesiones WHERE id = $1', [req.params.id]);
    if (!sesion[0]) return res.status(404).json({ error: 'Sesión no encontrada' });
    if (sesion[0].cancelada) return res.status(400).json({ error: 'Esta sesión está cancelada' });

    const esMia = sesion[0].solo_deportista_id
      ? sesion[0].solo_deportista_id === deportistaId
      : (await pool.query(
          `SELECT 1 FROM deportista_equipo_temporada
           WHERE deportista_id = $1 AND equipo_id = $2 AND temporada_id = $3`,
          [deportistaId, sesion[0].equipo_id, sesion[0].temporada_id]
        )).rows.length > 0;
    if (!esMia) return res.status(403).json({ error: 'No tienes permiso para esto' });

    const motivoFinal = estado === 'rechazado' ? motivo : null;
    const motivoTextoFinal = estado === 'rechazado' && motivo === 'otro' ? ((motivoTexto || '').trim() || null) : null;

    await pool.query(
      `INSERT INTO asistencia (sesion_id, deportista_id, confirmacion_previa, motivo, motivo_texto)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (sesion_id, deportista_id) DO UPDATE SET
         confirmacion_previa = EXCLUDED.confirmacion_previa,
         motivo = EXCLUDED.motivo,
         motivo_texto = EXCLUDED.motivo_texto`,
      [req.params.id, deportistaId, estado, motivoFinal, motivoTextoFinal]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al guardar tu confirmación' });
  }
});

// PUT /api/sesiones/:id/asistencia/:deportistaId - marcar/actualizar la
// asistencia de un deportista a esa sesión (asistió sí/no, justificada).
// Nota: esto siempre deja estado_especial a NULL — si el jugador estaba
// marcado lesionado/sancionado desde la vista de cuadrícula mensual y se
// toca su asistencia a esta misma sesión desde la tabla de siempre,
// gana lo último que se haya tocado (deja de estar "lesionado"/"sancionado"
// y pasa a ser solo asistió/falta/justificada, según lo que se mande aquí).
router.put('/:id/asistencia/:deportistaId', autenticar, async (req, res) => {
  const { asistio, justificada } = req.body;
  try {
    const { rows: sesion } = await pool.query('SELECT equipo_id FROM sesiones WHERE id = $1', [req.params.id]);
    if (!sesion[0]) return res.status(404).json({ error: 'Sesión no encontrada' });
    if (!(await puedeGestionarEquipo(req, sesion[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    await pool.query(
      `INSERT INTO asistencia (sesion_id, deportista_id, asistio, justificada, estado_especial, registrado_por)
       VALUES ($1, $2, $3, $4, NULL, $5)
       ON CONFLICT (sesion_id, deportista_id) DO UPDATE SET
         asistio = EXCLUDED.asistio,
         justificada = EXCLUDED.justificada,
         estado_especial = NULL,
         registrado_por = EXCLUDED.registrado_por`,
      [req.params.id, req.params.deportistaId, asistio ?? null, justificada || false, req.usuario.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al registrar la asistencia' });
  }
});

// =====================================================================
// Diseño de sesión: datos generales (objetivos/materiales/observaciones,
// ya en filaASesion/PUT de arriba) + tareas (ejercicios del banco con
// sus minutos, ver sesion_ejercicios) + el concepto de planificación
// (mes y semana) que le toca a esa sesión por equipo y fecha — se
// calcula solo, no se guarda enlace aparte (ver 40_planificacion_calendario_sesiones.sql).
// =====================================================================

// GET /api/sesiones/:id - sesión suelta, con sus datos generales, el
// contenido de mes/semana de planificación que le corresponde y el
// nombre del equipo (para la cabecera del Diseño de sesión).
router.get('/:id', autenticar, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.*, e.nombre AS equipo_nombre
       FROM sesiones s JOIN equipos e ON e.id = s.equipo_id
       WHERE s.id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Sesión no encontrada' });
    const fila = rows[0];
    if (!(await puedeVerEquipo(req, fila.equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    const fecha = fila.fecha.toISOString ? fila.fecha.toISOString().slice(0, 10) : String(fila.fecha).slice(0, 10);
    const [{ rows: mensual }, { rows: semanal }] = await Promise.all([
      pool.query(
        'SELECT contenido FROM planificaciones_mensuales WHERE equipo_id = $1 AND anio = $2 AND mes = $3',
        [fila.equipo_id, Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7))]
      ),
      pool.query(
        'SELECT contenido FROM planificaciones_semanales WHERE equipo_id = $1 AND semana_inicio = $2',
        [fila.equipo_id, lunesDeLaSemana(fecha)]
      ),
    ]);
    res.json({
      ...filaASesion(fila),
      equipoNombre: fila.equipo_nombre,
      conceptoMes: mensual[0]?.contenido || '',
      conceptoSemana: semanal[0]?.contenido || '',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la sesión' });
  }
});

// GET /api/sesiones/:id/tareas - las tareas (ejercicios + minutos) de
// una sesión, en orden.
router.get('/:id/tareas', autenticar, async (req, res) => {
  try {
    const { rows: sesion } = await pool.query('SELECT equipo_id FROM sesiones WHERE id = $1', [req.params.id]);
    if (!sesion[0]) return res.status(404).json({ error: 'Sesión no encontrada' });
    if (!(await puedeVerEquipo(req, sesion[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    const { rows } = await pool.query(
      `SELECT se.*, ej.titulo, ej.descripcion, ej.imagen_url, ej.pdf_url, ej.video_url, ej.naturaleza, ej.tipologia, ej.detalle
       FROM sesion_ejercicios se JOIN ejercicios ej ON ej.id = se.ejercicio_id
       WHERE se.sesion_id = $1
       ORDER BY se.orden`,
      [req.params.id]
    );
    res.json(rows.map(filaATarea));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar las tareas de la sesión' });
  }
});

// PUT /api/sesiones/:id/tareas - sustituye la lista entera de tareas (así
// se guarda de golpe tras añadir/quitar/reordenar en el Diseño de sesión).
// body: { tareas: [{ ejercicioId, duracionMin, notas }, ...] } (el orden
// en la lista ES el orden de la sesión).
router.put('/:id/tareas', autenticar, async (req, res) => {
  const { tareas } = req.body;
  if (!Array.isArray(tareas)) return res.status(400).json({ error: 'tareas debe ser una lista' });
  const { rows: sesion } = await pool.query('SELECT equipo_id FROM sesiones WHERE id = $1', [req.params.id]);
  if (!sesion[0]) return res.status(404).json({ error: 'Sesión no encontrada' });
  if (!(await puedeGestionarEquipo(req, sesion[0].equipo_id))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query('DELETE FROM sesion_ejercicios WHERE sesion_id = $1', [req.params.id]);
    let orden = 0;
    for (const t of tareas) {
      if (!t.ejercicioId) continue;
      orden += 1;
      await cliente.query(
        `INSERT INTO sesion_ejercicios (sesion_id, ejercicio_id, orden, duracion_min, notas)
         VALUES ($1, $2, $3, $4, $5)`,
        [req.params.id, t.ejercicioId, orden, t.duracionMin || null, t.notas || null]
      );
    }
    await cliente.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await cliente.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Error al guardar las tareas de la sesión' });
  } finally {
    cliente.release();
  }
});

module.exports = router;
