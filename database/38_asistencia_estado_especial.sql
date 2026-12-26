-- =====================================================================
-- Estado especial de asistencia: lesionado / sancionado
-- =====================================================================
-- Para la nueva vista de "asistencia mensual" (cuadrícula de toda la
-- plantilla x días del mes), además de asistió/falta/falta justificada
-- hace falta poder marcar a un jugador como lesionado o sancionado ese
-- día. En vez de montar un sistema de estados paralelo, se añade una
-- columna adicional a la tabla "asistencia" que ya existe: para
-- lesionado/sancionado se guarda también asistio = FALSE y
-- justificada = TRUE (así no cuenta como "falta sin justificar" en el
-- aviso del dashboard ni en el resumen de temporada — ver
-- resumen-asistencia en sesiones.js), y estado_especial distingue cuál
-- de los dos es. Cuando estado_especial es NULL, todo funciona exactamente
-- igual que hasta ahora (asistió/falta/justificada normales).
-- =====================================================================

ALTER TABLE asistencia
    ADD COLUMN IF NOT EXISTS estado_especial VARCHAR(20)
        CHECK (estado_especial IN ('lesionado', 'sancionado'));
