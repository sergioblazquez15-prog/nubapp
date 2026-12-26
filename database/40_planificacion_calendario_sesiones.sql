-- =====================================================================
-- NUBAPP - Calendario de planificación (semanas) + diseño de sesión
-- =====================================================================
-- Ya existía "planificaciones_mensuales" (un contenido de texto por
-- equipo/temporada/mes, ver 03_schema_ejercicios.sql) pero sin pantalla
-- todavía y sin nivel de semana. Esto añade:
--   - planificaciones_semanales: el mismo concepto pero por semana (el
--     lunes de esa semana como clave), para el nuevo calendario de
--     Planificación general.
--   - objetivos/materiales/observaciones en "sesiones": los datos
--     generales del "Diseño de sesión" (como en la referencia que pasó
--     Sergio) — el concepto del mes/semana de una sesión NO se guarda
--     aparte: se calcula solo a partir del equipo y la fecha de la
--     sesión (siempre hay un único mes y una única semana posibles), así
--     que no hace falta ninguna tabla de enlace.
-- "sesion_ejercicios" (las tareas de una sesión, con sus minutos) ya
-- existía también y no se toca.
-- =====================================================================

CREATE TABLE IF NOT EXISTS planificaciones_semanales (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    equipo_id       UUID NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    temporada_id    UUID NOT NULL REFERENCES temporadas(id),
    semana_inicio   DATE NOT NULL, -- el lunes de esa semana
    contenido       TEXT,
    creado_por      UUID REFERENCES usuarios(id),
    creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (equipo_id, temporada_id, semana_inicio)
);

CREATE INDEX IF NOT EXISTS idx_planificaciones_semanales_equipo ON planificaciones_semanales (equipo_id, temporada_id);

ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS objetivos TEXT;
ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS materiales TEXT;
ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS observaciones TEXT;
