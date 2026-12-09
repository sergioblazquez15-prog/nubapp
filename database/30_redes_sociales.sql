-- =====================================================================
-- NUBAPP - Redes sociales: rol de Community Manager + sede del partido
-- =====================================================================
-- Nota de numeración: en la entrega anterior (Scout: jugadores
-- destacados + análisis de vídeo) se dejó pendiente un fichero
-- "29_scout_jugadores.sql" que todavía no se ha subido al VPS. Este
-- fichero se numera 30 a propósito para no chocar con él: aplica
-- primero el 29 (si lo vas a subir) y después este 30, en cualquier
-- orden relativo da igual porque no dependen el uno del otro.
-- =====================================================================

-- Nuevo rol: community_manager. Solo entra al apartado de Redes
-- sociales (carteles de horarios e historias de Instagram) y puede
-- consultar en solo lectura el calendario de partidos (para tener
-- fecha/hora/rival sin depender de pedírselo a nadie) - no ve cuotas,
-- fichas de deportistas ni nada de gestión deportiva.
INSERT INTO roles (id, nombre) VALUES (7, 'community_manager')
ON CONFLICT (id) DO NOTHING;

-- Sede/localidad donde se juega el partido (ej: "Nuevo Baztán", "Campo
-- Real", "Tielmes"). No viene en los datos que trae la RFFM, así que es
-- un campo de texto libre que se rellena a mano al crear/editar el
-- partido - se usa para los carteles de la semana de Redes sociales.
ALTER TABLE partidos ADD COLUMN IF NOT EXISTS sede VARCHAR(120);
