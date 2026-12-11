// Banco de ejercicios: independiente por deporte (siempre se filtra por
// deporte_id), con vídeos vinculados (Instagram/TikTok) por ejercicio.
// Es un recurso compartido entre todo el cuerpo técnico: cualquiera con
// rol técnico puede consultarlo y aportar ejercicios nuevos. Editar o
// borrar uno de otro compañero queda reservado a quien lo creó o a
// dirección deportiva/administrador/coordinador, para que nadie borre por
// error el trabajo de otro entrenador.
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const AdmZip = require('adm-zip');
const pool = require('../config/db');
const { autenticar } = require('../middleware/auth');
const { requiereRol, GESTION_DEPORTIVA, PERSONAL_TECNICO, ACCESO_TOTAL_LECTURA } = require('../middleware/permisos');

// ---- imágenes: esquema del ejercicio (pizarra táctica) y miniatura de
// cada vídeo vinculado. Alcance acordado para "crear ejercicio desde un
// enlace de vídeo": no hay generación automática de imagen ni de
// explicación por IA - quien vincula el vídeo sube su propia miniatura y
// escribe la explicación a mano (título/descripción del ejercicio o del
// vídeo). Mismo patrón que la foto de deportistas.
const CARPETA_IMAGENES = path.join(__dirname, '..', '..', 'uploads', 'ejercicios');
fs.mkdirSync(CARPETA_IMAGENES, { recursive: true });

const almacenImagenes = multer.diskStorage({
  destination: (req, file, cb) => cb(null, CARPETA_IMAGENES),
  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname) || '.jpg';
    const prefijo = req.params.videoId ? `video-${req.params.videoId}` : `ejercicio-${req.params.id}`;
    cb(null, `${prefijo}-${Date.now()}${extension}`);
  },
});
const subidaImagen = multer({
  storage: almacenImagenes,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('El archivo debe ser una imagen'));
    cb(null, true);
  },
});

// ---- importar paquete de ejercicios (ver POST /importar-paquete más
// abajo): Sergio sube un .zip con el formato que él mismo documenta en
// su LEEME.md (ejercicios.json + carpeta medios/<id>/<id>.mp4|.pdf|.png)
// y aquí se descomprime, se copian los vídeos/PDF/imágenes a /uploads y
// se da de alta (o actualiza, por origen_id) cada ejercicio. El .zip en
// sí nunca se sirve ni se guarda más de lo necesario para leerlo: se
// deja en una carpeta temporal y se borra al terminar.
const CARPETA_TEMP_ZIPS = path.join(__dirname, '..', '..', 'uploads', 'tmp');
fs.mkdirSync(CARPETA_TEMP_ZIPS, { recursive: true });
const CARPETA_PAQUETES = path.join(__dirname, '..', '..', 'uploads', 'ejercicios', 'paquete');
fs.mkdirSync(CARPETA_PAQUETES, { recursive: true });

const subidaZip = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, CARPETA_TEMP_ZIPS),
    filename: (req, file, cb) => cb(null, `paquete-${Date.now()}.zip`),
  }),
  limits: { fileSize: 1024 * 1024 * 1024 }, // 1 GB - un bloque entero de 100 ejercicios con vídeo cabe de sobra
  fileFilter: (req, file, cb) => {
    const esZip = file.mimetype === 'application/zip' || file.mimetype === 'application/x-zip-compressed'
      || path.extname(file.originalname).toLowerCase() === '.zip';
    if (!esZip) return cb(new Error('El archivo debe ser un .zip'));
    cb(null, true);
  },
});

// Copia un fichero de dentro del zip a su carpeta pública final
// (uploads/ejercicios/paquete/<origenId>/<nombre-original>) y devuelve la
// ruta pública (para guardar en video_url/pdf_url/imagen_url). rutaEnZip
// es la ruta tal cual viene en ejercicios.json (ej. "medios/ACT-01/ACT-01.mp4"),
// relativa a la raíz del paquete dentro del zip.
function copiarMediaDelZip(zip, rutaEnZip, origenId) {
  if (!rutaEnZip) return null;
  const entrada = zip.getEntries().find((e) => e.entryName.replace(/\\/g, '/').endsWith(rutaEnZip.replace(/\\/g, '/')));
  if (!entrada) return null;
  const carpetaDestino = path.join(CARPETA_PAQUETES, origenId);
  fs.mkdirSync(carpetaDestino, { recursive: true });
  const nombreArchivo = path.basename(rutaEnZip);
  const rutaDestino = path.join(carpetaDestino, nombreArchivo);
  fs.writeFileSync(rutaDestino, entrada.getData());
  return `/uploads/ejercicios/paquete/${origenId}/${nombreArchivo}`;
}

function filaAEjercicio(fila) {
  return {
    id: fila.id,
    deporteId: fila.deporte_id,
    deporteNombre: fila.deporte_nombre,
    titulo: fila.titulo,
    descripcion: fila.descripcion,
    tipologia: fila.tipologia,
    naturaleza: fila.naturaleza,
    categoriaEdad: fila.categoria_edad,
    espacio: fila.espacio,
    numJugadores: fila.num_jugadores,
    duracionMin: fila.duracion_min,
    imagenUrl: fila.imagen_url,
    videoUrl: fila.video_url,
    pdfUrl: fila.pdf_url,
    destacado: fila.destacado,
    detalle: fila.detalle || null,
    creadoPor: fila.creado_por,
  };
}

function filaAVideo(fila) {
  return {
    id: fila.id,
    ejercicioId: fila.ejercicio_id,
    titulo: fila.titulo,
    urlOriginal: fila.url_original,
    plataforma: fila.plataforma,
    autor: fila.autor,
    procesadoEstado: fila.procesado_estado,
    imagenGeneradaUrl: fila.imagen_generada_url,
  };
}

async function puedeEditar(req, ejercicioId) {
  const { roles, id: usuarioId } = req.usuario;
  if (roles.some((r) => GESTION_DEPORTIVA.includes(r))) return true;
  const { rows } = await pool.query('SELECT creado_por FROM ejercicios WHERE id = $1', [ejercicioId]);
  return rows[0] && rows[0].creado_por === usuarioId;
}

// GET /api/ejercicios?deporteId=&tipologia=&naturaleza=&q=
router.get('/', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const { deporteId, tipologia, naturaleza, q, destacado } = req.query;
  if (!deporteId) return res.status(400).json({ error: 'deporteId es obligatorio (el banco es independiente por deporte)' });

  const condiciones = ['e.deporte_id = $1'];
  const parametros = [deporteId];
  const nuevoParametro = (valor) => {
    parametros.push(valor);
    return `$${parametros.length}`;
  };
  if (tipologia) condiciones.push(`e.tipologia = ${nuevoParametro(tipologia)}`);
  if (naturaleza) condiciones.push(`e.naturaleza = ${nuevoParametro(naturaleza)}`);
  if (q) condiciones.push(`(e.titulo ILIKE ${nuevoParametro(`%${q}%`)} OR e.descripcion ILIKE ${nuevoParametro(`%${q}%`)})`);
  // "Destacados" (ejercicios tigre): pestaña aparte en el banco - ver
  // Ejercicios.jsx. Sin este parámetro se listan todos, estén o no
  // marcados (el destacado sigue viéndose también en su bloque normal).
  if (destacado === 'true') condiciones.push('e.destacado = true');

  try {
    const { rows } = await pool.query(
      `SELECT e.*, dep.nombre AS deporte_nombre
       FROM ejercicios e
       JOIN deportes dep ON dep.id = e.deporte_id
       WHERE ${condiciones.join(' AND ')}
       ORDER BY e.creado_en DESC`,
      parametros
    );
    res.json(rows.map(filaAEjercicio));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar el banco de ejercicios' });
  }
});

// GET /api/ejercicios/:id - detalle con sus vídeos.
router.get('/:id', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT e.*, dep.nombre AS deporte_nombre FROM ejercicios e
       JOIN deportes dep ON dep.id = e.deporte_id WHERE e.id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Ejercicio no encontrado' });
    const { rows: videos } = await pool.query(
      'SELECT * FROM ejercicios_videos WHERE ejercicio_id = $1 ORDER BY creado_en DESC',
      [req.params.id]
    );
    res.json({ ...filaAEjercicio(rows[0]), videos: videos.map(filaAVideo) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar el ejercicio' });
  }
});

// POST /api/ejercicios - crear ejercicio nuevo en el banco.
router.post('/', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const {
    deporteId, titulo, descripcion, tipologia, naturaleza,
    categoriaEdad, espacio, numJugadores, duracionMin,
  } = req.body;
  if (!deporteId || !titulo) {
    return res.status(400).json({ error: 'deporteId y titulo son obligatorios' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO ejercicios (deporte_id, titulo, descripcion, tipologia, naturaleza,
                                categoria_edad, espacio, num_jugadores, duracion_min, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        deporteId, titulo, descripcion || null, tipologia || null, naturaleza || null,
        categoriaEdad || null, espacio || null, numJugadores || null, duracionMin || null,
        req.usuario.id,
      ]
    );
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear el ejercicio' });
  }
});

// PUT /api/ejercicios/:id - editar (el autor o dirección deportiva/admin/coordinador).
router.put('/:id', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  if (!(await puedeEditar(req, req.params.id))) {
    return res.status(403).json({ error: 'Solo quien creó este ejercicio (o dirección deportiva) puede editarlo' });
  }
  const {
    titulo, descripcion, tipologia, naturaleza,
    categoriaEdad, espacio, numJugadores, duracionMin,
  } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE ejercicios SET
         titulo = COALESCE($1, titulo),
         descripcion = COALESCE($2, descripcion),
         tipologia = COALESCE($3, tipologia),
         naturaleza = COALESCE($4, naturaleza),
         categoria_edad = COALESCE($5, categoria_edad),
         espacio = COALESCE($6, espacio),
         num_jugadores = COALESCE($7, num_jugadores),
         duracion_min = COALESCE($8, duracion_min)
       WHERE id = $9
       RETURNING id`,
      [titulo, descripcion, tipologia, naturaleza, categoriaEdad, espacio, numJugadores, duracionMin, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Ejercicio no encontrado' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar el ejercicio' });
  }
});

// PUT /api/ejercicios/:id/destacado - marcar/desmarcar "ejercicio tigre".
// Reservado a administrador y dirección deportiva (ni siquiera
// coordinador): son quienes curan qué se destaca para todo el cuerpo
// técnico. El ejercicio sigue saliendo también en su bloque normal -
// esto solo añade una etiqueta, no lo mueve de sitio.
router.put('/:id/destacado', autenticar, requiereRol(...ACCESO_TOTAL_LECTURA), async (req, res) => {
  const { destacado } = req.body;
  try {
    const { rows } = await pool.query(
      'UPDATE ejercicios SET destacado = $1 WHERE id = $2 RETURNING id',
      [!!destacado, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Ejercicio no encontrado' });
    res.json({ ok: true, destacado: !!destacado });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al marcar el ejercicio' });
  }
});

// DELETE /api/ejercicios/vaciar?deporteId= - vacía TODO el banco de ese
// deporte de golpe. Pensado para usarse una sola vez, justo antes de
// cargar un paquete nuevo que lo sustituye entero (p. ej. sustituir el
// banco de fútbol por el paquete de 350 ejercicios propios de Sergio).
// IMPORTANTE: debe ir declarado antes que DELETE /:id en este archivo -
// si no, Express interpretaría "vaciar" como si fuera un :id.
router.delete('/vaciar', autenticar, requiereRol(...ACCESO_TOTAL_LECTURA), async (req, res) => {
  const { deporteId } = req.query;
  if (!deporteId) return res.status(400).json({ error: 'deporteId es obligatorio' });
  try {
    const { rowCount } = await pool.query('DELETE FROM ejercicios WHERE deporte_id = $1', [deporteId]);
    res.json({ ok: true, borrados: rowCount });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al vaciar el banco de ejercicios' });
  }
});

// POST /api/ejercicios/importar-paquete - sube un .zip con un paquete de
// ejercicios (formato de Sergio: ejercicios.json + medios/<id>/<id>.mp4|
// .pdf|.png) y da de alta o actualiza (por origen_id) cada uno. Los
// vídeos/PDF/imágenes se copian a uploads/ejercicios/paquete/<origenId>/
// (mismo volumen que ya usan las fotos de deportistas y los esquemas de
// ejercicios - persiste aunque se reconstruya el contenedor). Reservado
// a administrador/dirección deportiva: es quien cura el banco completo.
router.post('/importar-paquete', autenticar, requiereRol(...ACCESO_TOTAL_LECTURA), subidaZip.single('zip'), async (req, res) => {
  const { deporteId } = req.body;
  if (!req.file) return res.status(400).json({ error: 'Falta el archivo .zip' });
  if (!deporteId) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: 'deporteId es obligatorio' });
  }

  let zip;
  try {
    zip = new AdmZip(req.file.path);
  } catch (err) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: 'No se ha podido abrir el .zip (¿está corrupto?)' });
  }

  try {
    const entradaJson = zip.getEntries().find((e) => e.entryName.replace(/\\/g, '/').endsWith('ejercicios.json'));
    if (!entradaJson) {
      return res.status(400).json({ error: 'El .zip no contiene ningún "ejercicios.json"' });
    }

    let paquete;
    try {
      paquete = JSON.parse(entradaJson.getData().toString('utf8'));
    } catch (err) {
      return res.status(400).json({ error: 'El "ejercicios.json" del .zip no es un JSON válido' });
    }

    const lista = Array.isArray(paquete) ? paquete : paquete.ejercicios;
    if (!Array.isArray(lista)) {
      return res.status(400).json({ error: 'El "ejercicios.json" no tiene el campo "ejercicios" esperado' });
    }

    let creados = 0;
    let actualizados = 0;
    const errores = [];

    for (const j of lista) {
      if (!j.id || !j.nombre) {
        errores.push(`Ejercicio sin "id" o sin "nombre", se omite: ${JSON.stringify(j).slice(0, 80)}…`);
        continue;
      }
      try {
        const videoUrl = copiarMediaDelZip(zip, j.medios?.video, j.id);
        const pdfUrl = copiarMediaDelZip(zip, j.medios?.pdf, j.id);
        const imagenUrl = copiarMediaDelZip(zip, j.medios?.imagen, j.id);

        const duracionMin = (() => {
          const numero = parseInt(j.duracion, 10);
          return Number.isFinite(numero) ? numero : null;
        })();

        const detalle = {
          enfoque: j.enfoque || null,
          especificidad: j.especificidad || null,
          momento: j.momento || null,
          modalidad: j.modalidad || null,
          sistema: j.sistema || null,
          parteSesion: j.parte_sesion || null,
          series: j.series || null,
          intensidad: j.intensidad || null,
          objetivos: j.objetivos || [],
          reglas: j.reglas || [],
          consignas: j.consignas || [],
          variantes: j.variantes || [],
          material: j.material || [],
          autor: j.autor || null,
          autoria: j.autoria || null,
          duracionVideoS: j.medios?.duracion_video_s ?? null,
        };

        const { rows } = await pool.query(
          `INSERT INTO ejercicios
             (deporte_id, titulo, descripcion, tipologia, naturaleza, categoria_edad,
              espacio, num_jugadores, duracion_min, imagen_url, video_url, pdf_url,
              origen_id, detalle)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
           ON CONFLICT (origen_id) DO UPDATE SET
             titulo = EXCLUDED.titulo, descripcion = EXCLUDED.descripcion,
             tipologia = EXCLUDED.tipologia, naturaleza = EXCLUDED.naturaleza,
             categoria_edad = EXCLUDED.categoria_edad, espacio = EXCLUDED.espacio,
             num_jugadores = EXCLUDED.num_jugadores, duracion_min = EXCLUDED.duracion_min,
             imagen_url = COALESCE(EXCLUDED.imagen_url, ejercicios.imagen_url),
             video_url = COALESCE(EXCLUDED.video_url, ejercicios.video_url),
             pdf_url = COALESCE(EXCLUDED.pdf_url, ejercicios.pdf_url),
             detalle = EXCLUDED.detalle
           RETURNING id, (xmax = 0) AS es_nuevo`,
          [
            deporteId, j.nombre, j.descripcion || null, j.contenido || null, j.bloque || null,
            j.categorias || null, j.espacio || null, j.num_jugadores || null, duracionMin,
            imagenUrl, videoUrl, pdfUrl, j.id, JSON.stringify(detalle),
          ]
        );
        if (rows[0].es_nuevo) creados += 1; else actualizados += 1;
      } catch (err) {
        console.error(err);
        errores.push(`${j.id} (${j.nombre}): ${err.message}`);
      }
    }

    res.json({ ok: true, total: lista.length, creados, actualizados, errores });
  } finally {
    fs.unlink(req.file.path, () => {});
  }
});

// DELETE /api/ejercicios/:id
router.delete('/:id', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  if (!(await puedeEditar(req, req.params.id))) {
    return res.status(403).json({ error: 'Solo quien creó este ejercicio (o dirección deportiva) puede eliminarlo' });
  }
  try {
    const { rows } = await pool.query('DELETE FROM ejercicios WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Ejercicio no encontrado' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar el ejercicio' });
  }
});

// POST /api/ejercicios/:id/imagen - sube/sustituye el esquema visual del
// ejercicio (imagen de la pizarra táctica, dibujada fuera de la app y
// subida aquí como foto/captura - primera versión sencilla, sin editor
// de diagramas propio).
router.post('/:id/imagen', autenticar, requiereRol(...PERSONAL_TECNICO), subidaImagen.single('imagen'), async (req, res) => {
  if (!(await puedeEditar(req, req.params.id))) {
    return res.status(403).json({ error: 'Solo quien creó este ejercicio (o dirección deportiva) puede editarlo' });
  }
  if (!req.file) return res.status(400).json({ error: 'Falta la imagen' });
  try {
    const rutaPublica = `/uploads/ejercicios/${req.file.filename}`;
    const { rows } = await pool.query(
      'UPDATE ejercicios SET imagen_url = $1 WHERE id = $2 RETURNING id',
      [rutaPublica, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Ejercicio no encontrado' });
    res.json({ ok: true, imagenUrl: rutaPublica });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al subir la imagen' });
  }
});

// POST /api/ejercicios/:id/videos - vincular un vídeo (Instagram/TikTok).
router.post('/:id/videos', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const { titulo, urlOriginal, plataforma, autor } = req.body;
  if (!urlOriginal) return res.status(400).json({ error: 'urlOriginal es obligatorio' });
  const plataformasValidas = ['instagram', 'tiktok', 'otro'];
  const plataformaFinal = plataformasValidas.includes(plataforma) ? plataforma : 'otro';
  try {
    const ejercicio = await pool.query('SELECT id FROM ejercicios WHERE id = $1', [req.params.id]);
    if (!ejercicio.rows[0]) return res.status(404).json({ error: 'Ejercicio no encontrado' });
    const { rows } = await pool.query(
      `INSERT INTO ejercicios_videos (ejercicio_id, titulo, url_original, plataforma, autor)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [req.params.id, titulo || null, urlOriginal, plataformaFinal, autor || null]
    );
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al vincular el vídeo' });
  }
});

// POST /api/ejercicios/videos/:videoId/miniatura - sube la miniatura del
// vídeo. Alcance acordado: no se genera sola a partir del vídeo, la sube
// a mano quien vincula el enlace (una captura de pantalla del vídeo, por
// ejemplo).
router.post('/videos/:videoId/miniatura', autenticar, requiereRol(...PERSONAL_TECNICO), subidaImagen.single('miniatura'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Falta la imagen' });
  try {
    const rutaPublica = `/uploads/ejercicios/${req.file.filename}`;
    const { rows } = await pool.query(
      'UPDATE ejercicios_videos SET imagen_generada_url = $1, procesado_estado = $2 WHERE id = $3 RETURNING id',
      [rutaPublica, 'procesado', req.params.videoId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Vídeo no encontrado' });
    res.json({ ok: true, imagenGeneradaUrl: rutaPublica });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al subir la miniatura' });
  }
});

// DELETE /api/ejercicios/videos/:videoId
router.delete('/videos/:videoId', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  try {
    const { rows } = await pool.query('DELETE FROM ejercicios_videos WHERE id = $1 RETURNING id', [req.params.videoId]);
    if (!rows[0]) return res.status(404).json({ error: 'Vídeo no encontrado' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar el vídeo' });
  }
});

module.exports = router;
