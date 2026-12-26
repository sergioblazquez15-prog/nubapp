-- =====================================================================
-- NUBAPP - Perfiles de acceso familiares (padre/madre de un deportista)
-- =====================================================================
-- Hasta ahora un deportista solo podía tener UN acceso propio a "Mi app"
-- (deportistas.usuario_id). Sergio pidió poder dar acceso también al
-- padre y a la madre, cada uno con su propio email/contraseña, viendo
-- exactamente la misma ficha/calendario del hijo/a y pudiendo confirmar
-- asistencia en su nombre (por ejemplo cuando el jugador/a no tiene móvil
-- propio todavía).
--
-- Además, un mismo padre/madre puede tener VARIOS hijos en el club en
-- equipos/deportes distintos (ej: uno juega al fútbol, otra al
-- baloncesto) y quiere verlos todos con el MISMO login, sin tener que
-- entrar y salir de cuentas distintas. Por eso esto es una tabla de
-- relación (un usuario puede estar vinculado a varios deportistas, y un
-- deportista puede tener un padre y una madre, cada uno su propio
-- usuario o, si ya lo tenían por otro hermano, el mismo).
--
-- "usuario_id" en deportistas (ya existente) sigue significando "acceso
-- del propio deportista" - no cambia nada de lo que ya había para eso.
CREATE TABLE deportista_familiares (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    deportista_id   UUID NOT NULL REFERENCES deportistas(id) ON DELETE CASCADE,
    usuario_id      UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    parentesco      VARCHAR(10) NOT NULL CHECK (parentesco IN ('padre', 'madre')),
    creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (deportista_id, usuario_id)
);

-- Como mucho UN "padre" y UNA "madre" por deportista (no dos personas
-- distintas con el mismo parentesco a la vez) - si hace falta cambiarlo,
-- se quita el vínculo viejo y se crea el nuevo.
CREATE UNIQUE INDEX idx_deportista_familiar_parentesco_unico
    ON deportista_familiares (deportista_id, parentesco);

-- Para resolver rápido "a qué deportistas tiene acceso este usuario"
-- (se consulta en cada petición autenticada, ver middleware/auth.js).
CREATE INDEX idx_deportista_familiares_usuario ON deportista_familiares (usuario_id);
