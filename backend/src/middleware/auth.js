// Verifica el token JWT enviado por el frontend y carga el usuario
// (con sus roles) en req.usuario para que las rutas y el middleware
// de permisos puedan usarlo.
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { perfilesDeUsuario } = require('../utils/perfilesFamiliares');

async function autenticar(req, res, next) {
  const cabecera = req.headers.authorization;
  if (!cabecera || !cabecera.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No autenticado' });
  }

  const token = cabecera.split(' ')[1];

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    const { rows } = await pool.query(
      `SELECT u.id, u.nombre_completo, u.email, u.inactivo, u.debe_cambiar_contrasena,
              array_agg(r.nombre) AS roles
       FROM usuarios u
       JOIN usuario_roles ur ON ur.usuario_id = u.id
       JOIN roles r ON r.id = ur.rol_id
       WHERE u.id = $1
       GROUP BY u.id`,
      [payload.usuarioId]
    );

    const usuario = rows[0];
    if (!usuario || usuario.inactivo) {
      return res.status(401).json({ error: 'Usuario no válido' });
    }

    // Perfiles de deportista a los que puede entrar este usuario: el suyo
    // propio (si él mismo es deportista) y el de cada hijo/a del que sea
    // padre o madre - puede haber más de uno (varios hermanos en el
    // club), ver utils/perfilesFamiliares.js. El perfil "activo" en ESTA
    // petición es el que pide la cabecera X-Deportista-Id (la manda el
    // frontend cuando se cambia de perfil dentro de "Mi app"); si no la
    // manda, o pide uno al que no tiene acceso, se usa por defecto el
    // suyo propio o, si no tiene, el primero de la lista. Siempre se
    // recalcula fresco en cada petición contra lo que de verdad tiene
    // vinculado ahora mismo, así que revocar un acceso (ver
    // routes/deportistas.js DELETE /:id/acceso) corta el acceso al
    // momento, sin esperar a que caduque el token.
    const perfiles = await perfilesDeUsuario(usuario.id);
    const solicitado = req.headers['x-deportista-id'];
    const activo = (solicitado && perfiles.find((p) => p.deportistaId === solicitado))
      || perfiles.find((p) => p.parentesco === 'titular')
      || perfiles[0]
      || null;

    usuario.perfiles = perfiles;
    usuario.deportistaId = activo ? activo.deportistaId : null;
    usuario.parentesco = activo ? activo.parentesco : null;
    usuario.debeCambiarContrasena = usuario.debe_cambiar_contrasena;
    req.usuario = usuario;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido o caducado' });
  }
}

module.exports = { autenticar };
