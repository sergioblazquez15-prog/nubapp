-- =====================================================================
-- NUBAPP - Scout: jugadores destacados de equipos rivales
-- =====================================================================
-- Primer contenido real del apartado "Scout" (hasta ahora era solo un
-- boceto con hueco reservado en el menú). El cuerpo técnico (igual que
-- ya puede en el banco de ejercicios o la planificación: cualquiera
-- consulta y aporta) apunta aquí jugadores rivales que le han llamado
-- la atención, para tenerlos a mano antes del próximo cruce con ese
-- equipo.
--
-- "visto_en_partido_id" es opcional: a veces se apunta justo después de
-- ver un partido que ya está cargado en NUBAPP (se enlaza, y de ahí sale
-- solo el rival/fecha) y otras veces viene de un vídeo suelto de
-- YouTube o de verlo en directo sin que haya partido nuestro de por
-- medio - entonces queda sin enlazar, con el equipo escrito a mano en
-- "equipo_rival" (que por eso es siempre obligatorio, no depende de que
-- haya partido enlazado).
CREATE TABLE scout_jugadores_rivales (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nombre              VARCHAR(150) NOT NULL,
    dorsal              SMALLINT,
    equipo_rival        VARCHAR(150) NOT NULL,
    categoria           VARCHAR(80),
    posicion            VARCHAR(30) CHECK (posicion IN ('portero', 'defensa', 'centrocampista', 'delantero', 'varias')),
    pie_dominante       VARCHAR(12) CHECK (pie_dominante IN ('diestro', 'zurdo', 'ambidiestro')),
    valoracion          SMALLINT CHECK (valoracion BETWEEN 1 AND 5),
    fortalezas          TEXT,
    a_tener_en_cuenta   TEXT,
    notas               TEXT,
    video_url           VARCHAR(500),
    visto_en_partido_id UUID REFERENCES partidos(id) ON DELETE SET NULL,
    creado_por          UUID NOT NULL REFERENCES usuarios(id),
    creado_en           TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Para listar/filtrar rápido por equipo rival (la vista agrupa por
-- equipo) y para saber, al borrar un partido, si arrastra fichas de
-- scout enlazadas (la FK ya lo impediría con RESTRICT, pero aquí es
-- SET NULL a propósito: la ficha del jugador vale la pena conservarla
-- aunque se borre el partido donde se vio).
CREATE INDEX idx_scout_jugadores_rivales_equipo ON scout_jugadores_rivales (equipo_rival);
CREATE INDEX idx_scout_jugadores_rivales_partido ON scout_jugadores_rivales (visto_en_partido_id);
