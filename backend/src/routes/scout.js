// Scout: jugadores destacados de equipos rivales. Es una libreta de
// scouting del cuerpo técnico (ver middleware/permisos.js,
// PERSONAL_TECNICO) con dos alcances distintos:
//
//  - Administración y dirección deportiva (ACCESO_TOTAL_LECTURA) ven y
//    gestionan TODAS las fichas del club, las haya creado quien las haya
//    creado.
//  - Coordinador y entrenador solo ven "lo suyo": las fichas que han
//    apuntado ellos mismos, más cualquier ficha (la haya creado quien
//    sea) enlazada a un partido de alguno de sus propios equipos (ver
//    equipo_personal, igual que en routes/partidos.js).
//
// Además, borrar tiene dos comportamientos distintos según quién lo haga
// (ver DELETE más abajo): administración/dirección deportiva SÍ borran
// la ficha de verdad; coordinador/entrenador nunca la borran para los
// demás, solo dejan de vérsela ellos (tabla scout_jugadores_ocultos).
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { autenticar } = require('../middleware/auth');
const { requiereRol, PERSONAL_TECNICO, ACCESO_TOTAL_LECTURA } = require('../middleware/permisos');

// ¿Puede este usuario ver/editar esta ficha ya existente? "fila" trae
// creado_por (de scout_jugadores_rivales) y equipo_id (del partido
// enlazado, si lo hay - puede ser null). Administración/dirección
// deportiva: siempre. El resto: si la creó él, o si está enlazada a un
// partido de uno de sus propios equipos.
async function puedeVerFicha(usuario, fila) {
  if (usuario.roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) return true;
  if (fila.creado_por === usuario.id) return true;
  if (!fila.equipo_id) return false;
  const { rows } = await pool.query(
    'SELECT 1 FROM equipo_personal WHERE equipo_id = $1 AND usuario_id = $2',
    [fila.equipo_id, usuario.id]
  );
  return rows.length > 0;
}

function filaAJugador(fila) {
  return {
    id: fila.id,
    nombre: fila.nombre,
    dorsal: fila.dorsal,
    equipoRival: fila.equipo_rival,
    categoria: fila.categoria,
    posicion: fila.posicion,
    pieDominante: fila.pie_dominante,
    valoracion: fila.valoracion,
    fortalezas: fila.fortalezas,
    aTenerEnCuenta: fila.a_tener_en_cuenta,
    notas: fila.notas,
    videoUrl: fila.video_url,
    vistoEnPartidoId: fila.visto_en_partido_id,
    vistoEnPartido: fila.partido_rival
      ? { rival: fila.partido_rival, fecha: fila.partido_fecha, equipoNombre: fila.partido_equipo_nombre }
      : null,
    creadoPor: fila.creado_por_nombre,
    creadoEn: fila.creado_en,
    actualizadoEn: fila.actualizado_en,
  };
}

// GET /api/scout/jugadores-rivales?q= - las fichas que puede ver este
// usuario (la propia pantalla las agrupa por equipo rival), con el
// nombre de quien la apuntó y, si está enlazada, un resumen del partido
// donde se vio. "q" filtra por nombre del jugador o del equipo rival
// (para el buscador de la pantalla); se hace aquí y no solo en el
// frontend para no tener que traer de golpe años de fichas según vaya
// creciendo la libreta.
router.get('/jugadores-rivales', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const { q } = req.query;
  const { roles, id: usuarioId } = req.usuario;
  const veTodo = roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r));
  const condiciones = [];
  const parametros = [];

  // Una ficha que este usuario haya "borrado" (coordinador/entrenador:
  // ver DELETE) nunca debe volver a salirle, aunque el resto del cuerpo
  // técnico la siga viendo perfectamente.
  parametros.push(usuarioId);
  condiciones.push(`NOT EXISTS (SELECT 1 FROM scout_jugadores_ocultos o WHERE o.jugador_id = j.id AND o.usuario_id = $${parametros.length})`);

  if (!veTodo) {
    parametros.push(usuarioId);
    const marcadorCreador = parametros.length;
    parametros.push(usuarioId);
    const marcadorEquipo = parametros.length;
    condiciones.push(
      `(j.creado_por = $${marcadorCreador} OR EXISTS (SELECT 1 FROM equipo_personal ep WHERE ep.equipo_id = p.equipo_id AND ep.usuario_id = $${marcadorEquipo}))`
    );
  }
  if (q && q.trim()) {
    parametros.push(`%${q.trim()}%`);
    condiciones.push(`(j.nombre ILIKE $${parametros.length} OR j.equipo_rival ILIKE $${parametros.length})`);
  }
  try {
    const { rows } = await pool.query(
      `SELECT j.*, u.nombre_completo AS creado_por_nombre,
              p.rival AS partido_rival, p.fecha AS partido_fecha, e.nombre AS partido_equipo_nombre
       FROM scout_jugadores_rivales j
       JOIN usuarios u ON u.id = j.creado_por
       LEFT JOIN partidos p ON p.id = j.visto_en_partido_id
       LEFT JOIN equipos e ON e.id = p.equipo_id
       ${condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : ''}
       ORDER BY j.equipo_rival, j.nombre`,
      parametros
    );
    res.json(rows.map(filaAJugador));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la libreta de scout' });
  }
});

// POST /api/scout/jugadores-rivales
router.post('/jugadores-rivales', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const {
    nombre, dorsal, equipoRival, categoria, posicion, pieDominante, valoracion,
    fortalezas, aTenerEnCuenta, notas, videoUrl, vistoEnPartidoId,
  } = req.body;
  if (!nombre || !nombre.trim() || !equipoRival || !equipoRival.trim()) {
    return res.status(400).json({ error: 'El nombre del jugador y el equipo rival son obligatorios' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO scout_jugadores_rivales
         (nombre, dorsal, equipo_rival, categoria, posicion, pie_dominante, valoracion,
          fortalezas, a_tener_en_cuenta, notas, video_url, visto_en_partido_id, creado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING id`,
      [
        nombre.trim(), dorsal || null, equipoRival.trim(), categoria || null, posicion || null,
        pieDominante || null, valoracion || null, fortalezas || null, aTenerEnCuenta || null,
        notas || null, videoUrl || null, vistoEnPartidoId || null, req.usuario.id,
      ]
    );
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al guardar la ficha' });
  }
});

// PUT /api/scout/jugadores-rivales/:id - mismos campos que el POST,
// todos opcionales salvo que ya lleguen vacíos de antes. Un coordinador o
// entrenador solo puede editar fichas que pueda ver (ver puedeVerFicha);
// si prueba con el id de una que no es suya ni de sus equipos, 403 (no
// sabe ni que existe, aunque administración sí la vea).
router.put('/jugadores-rivales/:id', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const {
    nombre, dorsal, equipoRival, categoria, posicion, pieDominante, valoracion,
    fortalezas, aTenerEnCuenta, notas, videoUrl, vistoEnPartidoId,
  } = req.body;
  if (!nombre || !nombre.trim() || !equipoRival || !equipoRival.trim()) {
    return res.status(400).json({ error: 'El nombre del jugador y el equipo rival son obligatorios' });
  }
  try {
    const actual = await pool.query(
      `SELECT j.creado_por, p.equipo_id
       FROM scout_jugadores_rivales j
       LEFT JOIN partidos p ON p.id = j.visto_en_partido_id
       WHERE j.id = $1`,
      [req.params.id]
    );
    if (!actual.rows[0]) return res.status(404).json({ error: 'Ficha no encontrada' });
    if (!(await puedeVerFicha(req.usuario, actual.rows[0]))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }

    const { rows } = await pool.query(
      `UPDATE scout_jugadores_rivales SET
         nombre = $1, dorsal = $2, equipo_rival = $3, categoria = $4, posicion = $5,
         pie_dominante = $6, valoracion = $7, fortalezas = $8, a_tener_en_cuenta = $9,
         notas = $10, video_url = $11, visto_en_partido_id = $12, actualizado_en = now()
       WHERE id = $13
       RETURNING id`,
      [
        nombre.trim(), dorsal || null, equipoRival.trim(), categoria || null, posicion || null,
        pieDominante || null, valoracion || null, fortalezas || null, aTenerEnCuenta || null,
        notas || null, videoUrl || null, vistoEnPartidoId || null, req.params.id,
      ]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Ficha no encontrada' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar la ficha' });
  }
});

// DELETE /api/scout/jugadores-rivales/:id - administración y dirección
// deportiva SÍ la borran de verdad (desaparece para todo el club).
// Coordinador y entrenador nunca la borran para los demás: solo se
// apunta que ellos ya no la quieren ver (scout_jugadores_ocultos), y
// sigue intacta para quien la creó, para administración/dirección
// deportiva y para cualquier otro compañero con acceso.
router.delete('/jugadores-rivales/:id', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  const veTodo = roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r));
  try {
    const actual = await pool.query(
      `SELECT j.creado_por, p.equipo_id
       FROM scout_jugadores_rivales j
       LEFT JOIN partidos p ON p.id = j.visto_en_partido_id
       WHERE j.id = $1`,
      [req.params.id]
    );
    if (!actual.rows[0]) return res.status(404).json({ error: 'Ficha no encontrada' });
    if (!veTodo && !(await puedeVerFicha(req.usuario, actual.rows[0]))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }

    if (veTodo) {
      await pool.query('DELETE FROM scout_jugadores_rivales WHERE id = $1', [req.params.id]);
      return res.json({ ok: true, modo: 'borrado' });
    }

    await pool.query(
      `INSERT INTO scout_jugadores_ocultos (usuario_id, jugador_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [usuarioId, req.params.id]
    );
    res.json({ ok: true, modo: 'oculto' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al borrar la ficha' });
  }
});

module.exports = router;
