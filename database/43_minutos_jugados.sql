-- =====================================================================
-- NUBAPP - Minutos jugados por partido
-- =====================================================================
-- Para las nuevas estadísticas de jugador que pidió Sergio (convocado,
-- jugados, MINUTOS, goles, tarjetas), hace falta saber cuántos minutos
-- jugó cada deportista en cada partido.
--
-- minutos_jugados: se calcula solo AUTOMÁTICAMENTE cuando el partido se
-- siguió con el Directo (hay configuracion_partes, o sea duración real
-- conocida, y eventos de tipo 'cambio' con el minuto exacto de entrada/
-- salida). Si el partido no se jugó con Directo no se inventa un número:
-- se queda NULL salvo que el entrenador lo escriba a mano en el informe
-- (igual que ya hace con la valoración 1-10).
-- minutos_manual: TRUE si el valor lo ha escrito el entrenador a mano
-- (en ese caso el recálculo automático ya no lo toca, para no pisar su
-- corrección).
-- =====================================================================

ALTER TABLE partidos_alineacion ADD COLUMN IF NOT EXISTS minutos_jugados SMALLINT CHECK (minutos_jugados IS NULL OR minutos_jugados >= 0);
ALTER TABLE partidos_alineacion ADD COLUMN IF NOT EXISTS minutos_manual BOOLEAN NOT NULL DEFAULT FALSE;
