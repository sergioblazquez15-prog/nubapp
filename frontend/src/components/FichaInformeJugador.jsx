// Informe de jugador: la tarjeta visual (negro/dorado) con foto, datos,
// esquema de posición, barras de valoración y texto de fortalezas/mejora/
// observaciones — y el formulario que la edita, con la propia tarjeta
// como vista previa en directo mientras se rellena.
//
// Se usa en dos sitios:
//   - Equipos.jsx: al "editar ficha" de un jugador de la plantilla.
//   - Deportistas.jsx: dentro de la ficha individual del deportista,
//     una tarjeta por cada equipo/temporada en el que esté fichado.
// Reutiliza el esquema de campo/pista ya existente (EsquemaPosiciones),
// no dibuja uno nuevo.
import { useState } from 'react';
import { urlMedia } from '../api/client';
import {
  POSICIONES_FUTBOL,
  POSICIONES_BALONCESTO,
  catalogoPosicionesPara,
  nombrePosicion,
  EsquemaPosiciones,
} from './EsquemaPosiciones';

const CAMPOS_VALORACION = [
  ['valoracionTecnica', 'Técnica'],
  ['valoracionTactica', 'Táctica'],
  ['valoracionFisica', 'Física'],
  ['valoracionPsicologica', 'Psicológica'],
  ['valoracionPersonalidad', 'Personalidad'],
];

const LATERALIDAD_TEXTO = {
  derecho: 'Derecho',
  zurdo: 'Zurdo',
  ambidiestro: 'Ambidiestro',
  desconocido: 'Desconocido',
};

function edadDesde(fechaNacimiento) {
  if (!fechaNacimiento) return null;
  const nacimiento = new Date(fechaNacimiento);
  if (Number.isNaN(nacimiento.getTime())) return null;
  const hoy = new Date();
  let edad = hoy.getFullYear() - nacimiento.getFullYear();
  const aunNoCumplida = hoy.getMonth() < nacimiento.getMonth()
    || (hoy.getMonth() === nacimiento.getMonth() && hoy.getDate() < nacimiento.getDate());
  if (aunNoCumplida) edad--;
  return edad >= 0 ? edad : null;
}

function fechaCorta(valor) {
  if (!valor) return '—';
  return new Date(valor).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function mediaValoraciones(datos) {
  const valores = CAMPOS_VALORACION
    .map(([campo]) => datos[campo])
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map(Number);
  return valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
}

function nivelNota(n) {
  if (n >= 9) return 'Excelente';
  if (n >= 7.5) return 'Muy bueno';
  if (n >= 6) return 'Bueno';
  if (n >= 4.5) return 'Aceptable';
  return 'A mejorar';
}

// Fortalezas / áreas de mejora / observaciones son un historial que se va
// sumando, no un texto que se sobrescribe (lo pidió Sergio explícitamente:
// si dirección deportiva escribe algo y luego escribe el entrenador, se
// suman las dos notas, no se pierde la primera). Cada entrada trae su
// autor y su fecha; `creadoEn` a null es una nota todavía sin guardar (la
// vista previa del formulario la añade encima, ver más abajo).
function ListaNotas({ notas }) {
  if (!notas || notas.length === 0) return <p className="infj-nota-vacia">—</p>;
  return (
    <div className="infj-notas">
      {notas.map((n, i) => (
        <div key={i} className={`infj-nota${n.creadoEn ? '' : ' infj-nota-borrador'}`}>
          <p>{n.texto}</p>
          <span>{n.creadoEn ? <>{n.autor || '—'} · {fechaCorta(n.creadoEn)}</> : n.autor}</span>
        </div>
      ))}
    </div>
  );
}

// ---------- tarjeta (presentacional, de solo lectura) ----------
export function TarjetaInformeJugador({
  nombre, apellidos, nombreDeportivo, fotoUrl, fechaNacimiento, alturaCm, pesoKg, nacionalidad,
  equipoNombre, categoria, deporteNombre, dorsal,
  lateralidad, posicionPrincipal, posicionSecundaria,
  valoracionTecnica, valoracionTactica, valoracionFisica, valoracionPsicologica, valoracionPersonalidad,
  notaGlobal, fortalezas, areasMejora, observaciones, elaboradoPor, actualizadoEn,
  lesionado, lesionDetalle, lesionFechaAltaPrevista,
}) {
  const datos = { valoracionTecnica, valoracionTactica, valoracionFisica, valoracionPsicologica, valoracionPersonalidad };
  const media = mediaValoraciones(datos);
  const nota = notaGlobal !== null && notaGlobal !== undefined && notaGlobal !== '' ? Number(notaGlobal) : media;
  const tieneNota = nota !== null && nota !== undefined && !Number.isNaN(nota);
  const catalogo = catalogoPosicionesPara(deporteNombre);
  const edad = edadDesde(fechaNacimiento);

  const datosPersonales = [
    ['Fecha nac.', fechaNacimiento ? fechaCorta(fechaNacimiento) : '—'],
    ['Edad', edad !== null ? `${edad} años` : '—'],
    ['Nacionalidad', nacionalidad || '—'],
    ['Pie dominante', LATERALIDAD_TEXTO[lateralidad] || '—'],
    ['Altura', alturaCm ? `${alturaCm} cm` : '—'],
    ['Peso', pesoKg ? `${pesoKg} kg` : '—'],
  ];

  return (
    <div className="infj-tarjeta">
      <div className="infj-cabecera">
        <div>
          <small>AD Nuevo Baztán</small>
          <h2>Informe de jugador</h2>
        </div>
        {equipoNombre && (
          <div className="infj-cabecera-equipo">
            <span>Equipo</span>
            <strong>{equipoNombre}{categoria ? ` · ${categoria}` : ''}</strong>
          </div>
        )}
      </div>

      {lesionado && (
        <div className="infj-lesion">
          <span>🩹 Lesionado</span>
          {lesionDetalle && <b>{lesionDetalle}</b>}
          <small>Vuelta prevista: {lesionFechaAltaPrevista ? fechaCorta(lesionFechaAltaPrevista) : 'sin fecha indicada'}</small>
        </div>
      )}

      <div className="infj-id">
        <div className="infj-foto">
          {fotoUrl ? (
            <img src={urlMedia(fotoUrl)} alt="" />
          ) : (
            <div className="infj-foto-vacia" aria-hidden="true">{nombre?.[0] || '?'}</div>
          )}
          {dorsal !== null && dorsal !== undefined && dorsal !== '' && <span className="infj-dorsal">{dorsal}</span>}
        </div>
        <div className="infj-nombre">
          <small>{`${nombre || ''} ${apellidos || ''}`.trim() || 'Nombre y apellidos'}</small>
          <h3>{nombreDeportivo || apellidos || 'Apellidos'}</h3>
          <div className="infj-datos-grid">
            {datosPersonales.map(([etiqueta, valor]) => (
              <div key={etiqueta}><span>{etiqueta}</span><b>{valor}</b></div>
            ))}
          </div>
        </div>
      </div>

      <div className="infj-mid">
        <div>
          <h4 className="infj-tt">Posición</h4>
          {catalogo ? (
            <EsquemaPosiciones
              posiciones={catalogo}
              tipoCancha={deporteNombre === 'Baloncesto' ? 'baloncesto' : 'futbol'}
              posicionPrincipal={posicionPrincipal}
              posicionSecundaria={posicionSecundaria}
            />
          ) : (
            <p className="nota">Sin esquema de posiciones para este deporte.</p>
          )}
          <div className="infj-pos">
            <div className={posicionPrincipal ? 'on' : ''}>
              <span>Principal</span>
              <b>{posicionPrincipal ? nombrePosicion(deporteNombre, posicionPrincipal) : '—'}</b>
            </div>
            <div>
              <span>Secundaria</span>
              <b>{posicionSecundaria ? nombrePosicion(deporteNombre, posicionSecundaria) : '—'}</b>
            </div>
          </div>
        </div>
        <div>
          <h4 className="infj-tt">Valoración</h4>
          <div className="infj-barras">
            {CAMPOS_VALORACION.map(([campo, etiqueta]) => {
              const v = Number(datos[campo]) || 0;
              return (
                <div key={campo}>
                  <span>{etiqueta}</span>
                  <i><u className={v >= 8 ? 'alta' : ''} style={{ width: `${v * 10}%` }} /></i>
                  <b>{datos[campo] ? v : '—'}</b>
                </div>
              );
            })}
          </div>
          <div className="infj-global">
            <b>{tieneNota ? nota.toFixed(1) : '—'}</b>
            <div>
              <strong>{tieneNota ? nivelNota(nota) : 'Sin valorar'}</strong>
              <span>Nota global{tieneNota && (notaGlobal === '' || notaGlobal === null || notaGlobal === undefined) ? ' · media de valoraciones' : ''}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="infj-texto">
        <div><h4 className="infj-tt">Fortalezas</h4><ListaNotas notas={fortalezas} /></div>
        <div><h4 className="infj-tt">Áreas de mejora</h4><ListaNotas notas={areasMejora} /></div>
        <div className="infj-full"><h4 className="infj-tt">Observaciones</h4><ListaNotas notas={observaciones} /></div>
      </div>

      <div className="infj-pie">
        <span>Elaborado por <b>{elaboradoPor || '—'}</b></span>
        <span>Fecha del informe <b>{actualizadoEn ? fechaCorta(actualizadoEn) : '—'}</b></span>
      </div>
    </div>
  );
}

// ---------- formulario de edición + vista previa en directo ----------
// `jugador` trae, mezclados, los datos generales del deportista (nombre,
// apellidos, fotoUrl, fechaNacimiento, alturaCm, pesoKg, nacionalidad,
// dorsal) y los de su ficha técnica en este equipo (lateralidad, genero,
// posiciones, valoraciones, notaGlobal, fortalezas, areasMejora,
// observaciones). onSubirFoto es opcional: si no se pasa, no se muestra
// el control para cambiar la foto (p.ej. desde la ficha del deportista,
// donde la foto se gestiona en "Datos generales").
export function FormularioInformeJugador({ jugador, deporteNombre, equipoNombre, categoria, onGuardar, onSubirFoto, onGuardarLesion }) {
  const [lesion, setLesion] = useState({
    lesionado: jugador.lesionado || false,
    lesionDetalle: jugador.lesionDetalle || '',
    lesionFechaAltaPrevista: jugador.lesionFechaAltaPrevista ? jugador.lesionFechaAltaPrevista.slice(0, 10) : '',
  });
  const [enviandoLesion, setEnviandoLesion] = useState(false);
  const [datos, setDatos] = useState({
    lateralidad: jugador.lateralidad || '',
    genero: jugador.genero || '',
    posicionPrincipal: jugador.posicionPrincipal || '',
    posicionSecundaria: jugador.posicionSecundaria || '',
    valoracionTecnica: jugador.valoracionTecnica ?? '',
    valoracionTactica: jugador.valoracionTactica ?? '',
    valoracionFisica: jugador.valoracionFisica ?? '',
    valoracionPsicologica: jugador.valoracionPsicologica ?? '',
    valoracionPersonalidad: jugador.valoracionPersonalidad ?? '',
    notaGlobal: jugador.notaGlobal ?? '',
    // Estas tres son solo la nota NUEVA que se va a añadir — las que ya
    // hubiera antes no se tocan ni se pueden editar desde aquí, se quedan
    // en el historial tal cual (ver nota más abajo, junto a ListaNotas).
    nuevaFortaleza: '',
    nuevaAreaMejora: '',
    nuevaObservacion: '',
  });
  const [enviando, setEnviando] = useState(false);
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [errorFoto, setErrorFoto] = useState('');

  const catalogoPosiciones = deporteNombre === 'Baloncesto' ? POSICIONES_BALONCESTO
    : deporteNombre === 'Futbol' ? POSICIONES_FUTBOL
    : null;

  function actualizarCampo(campo, valor) {
    setDatos((actuales) => ({ ...actuales, [campo]: valor }));
  }

  // Clic en el esquema: la primera posición marcada es la principal, la
  // segunda la secundaria. Volver a hacer clic en una ya marcada la quita
  // (y si quitas la principal, la secundaria pasa a serlo).
  function alClicPosicion(id) {
    setDatos((actuales) => {
      if (actuales.posicionPrincipal === id) {
        return { ...actuales, posicionPrincipal: actuales.posicionSecundaria, posicionSecundaria: '' };
      }
      if (actuales.posicionSecundaria === id) {
        return { ...actuales, posicionSecundaria: '' };
      }
      if (!actuales.posicionPrincipal) {
        return { ...actuales, posicionPrincipal: id };
      }
      return { ...actuales, posicionSecundaria: id };
    });
  }

  function actualizarLesion(campo, valor) {
    setLesion((actuales) => ({ ...actuales, [campo]: valor }));
  }

  async function manejarGuardarLesion() {
    if (!onGuardarLesion) return;
    setEnviandoLesion(true);
    try {
      await onGuardarLesion({
        lesionado: lesion.lesionado,
        lesionDetalle: lesion.lesionado ? (lesion.lesionDetalle || undefined) : undefined,
        lesionFechaAltaPrevista: lesion.lesionado ? (lesion.lesionFechaAltaPrevista || undefined) : undefined,
      });
    } finally {
      setEnviandoLesion(false);
    }
  }

  async function manejarSubidaFoto(evento) {
    const archivo = evento.target.files?.[0];
    evento.target.value = '';
    if (!archivo || !onSubirFoto) return;
    setErrorFoto('');
    setSubiendoFoto(true);
    try {
      await onSubirFoto(archivo);
    } catch (err) {
      setErrorFoto(err.message);
    } finally {
      setSubiendoFoto(false);
    }
  }

  async function manejarEnvio(evento) {
    evento.preventDefault();
    setEnviando(true);
    try {
      await onGuardar({
        lateralidad: datos.lateralidad || undefined,
        genero: datos.genero || undefined,
        posicionPrincipal: datos.posicionPrincipal || undefined,
        posicionSecundaria: datos.posicionSecundaria || undefined,
        valoracionTecnica: datos.valoracionTecnica === '' ? undefined : Number(datos.valoracionTecnica),
        valoracionTactica: datos.valoracionTactica === '' ? undefined : Number(datos.valoracionTactica),
        valoracionFisica: datos.valoracionFisica === '' ? undefined : Number(datos.valoracionFisica),
        valoracionPsicologica: datos.valoracionPsicologica === '' ? undefined : Number(datos.valoracionPsicologica),
        valoracionPersonalidad: datos.valoracionPersonalidad === '' ? undefined : Number(datos.valoracionPersonalidad),
        notaGlobal: datos.notaGlobal === '' ? undefined : Number(datos.notaGlobal),
        nuevaFortaleza: datos.nuevaFortaleza || undefined,
        nuevaAreaMejora: datos.nuevaAreaMejora || undefined,
        nuevaObservacion: datos.nuevaObservacion || undefined,
      });
      // Las notas que se acaban de enviar ya están guardadas (y llegarán
      // en jugador.fortalezas/areasMejora/observaciones en el próximo
      // refresco) — se vacían los campos para dejar sitio a la siguiente.
      setDatos((actuales) => ({ ...actuales, nuevaFortaleza: '', nuevaAreaMejora: '', nuevaObservacion: '' }));
    } finally {
      setEnviando(false);
    }
  }

  // Vista previa en directo: a lo ya guardado le añade encima, sin
  // guardarla todavía, la nota que se está escribiendo ahora mismo.
  function conBorrador(notasGuardadas, textoNuevo) {
    const guardadas = notasGuardadas || [];
    if (!textoNuevo) return guardadas;
    return [{ texto: textoNuevo, autor: 'Nueva nota (sin guardar todavía)', creadoEn: null }, ...guardadas];
  }

  return (
    <div className="infj-editor">
      <form className="tarjeta ficha-tecnica-form" onSubmit={manejarEnvio}>
        <div className="ficha-tecnica-cabecera">
          {onSubirFoto && (
            <div className="foto-subida">
              {jugador.fotoUrl ? (
                <img className="foto-jugador foto-jugador-grande" src={urlMedia(jugador.fotoUrl)} alt="" />
              ) : (
                <span className="foto-jugador foto-jugador-grande foto-jugador-vacia" aria-hidden="true">
                  {jugador.nombre?.[0]}
                </span>
              )}
              <label className="boton-enlace foto-subida-boton">
                {subiendoFoto ? 'Subiendo…' : 'Cambiar foto'}
                <input type="file" accept="image/*" onChange={manejarSubidaFoto} disabled={subiendoFoto} hidden />
              </label>
              {errorFoto && <p className="error">{errorFoto}</p>}
            </div>
          )}

          {catalogoPosiciones && (
            <div className="esquema-posiciones-envoltorio">
              <EsquemaPosiciones
                posiciones={catalogoPosiciones}
                tipoCancha={deporteNombre === 'Baloncesto' ? 'baloncesto' : 'futbol'}
                posicionPrincipal={datos.posicionPrincipal}
                posicionSecundaria={datos.posicionSecundaria}
                onClicPosicion={alClicPosicion}
              />
              <p className="nota">
                {datos.posicionPrincipal
                  ? <>Principal: <strong>{nombrePosicion(deporteNombre, datos.posicionPrincipal)}</strong></>
                  : 'Toca una posición para marcarla como principal'}
                {datos.posicionSecundaria && <> · Secundaria: <strong>{nombrePosicion(deporteNombre, datos.posicionSecundaria)}</strong></>}
              </p>
            </div>
          )}
        </div>

        {onGuardarLesion && (
          <div className="infj-lesion-editor">
            <label className="infj-lesion-check">
              <input
                type="checkbox"
                checked={lesion.lesionado}
                onChange={(e) => actualizarLesion('lesionado', e.target.checked)}
              />
              Lesionado actualmente
            </label>
            {lesion.lesionado && (
              <>
                <label>
                  Detalle de la lesión
                  <input
                    type="text"
                    placeholder="p. ej. esguince de tobillo"
                    value={lesion.lesionDetalle}
                    onChange={(e) => actualizarLesion('lesionDetalle', e.target.value)}
                  />
                </label>
                <label>
                  Fecha prevista de alta
                  <input
                    type="date"
                    value={lesion.lesionFechaAltaPrevista}
                    onChange={(e) => actualizarLesion('lesionFechaAltaPrevista', e.target.value)}
                  />
                </label>
              </>
            )}
            <button type="button" disabled={enviandoLesion} onClick={manejarGuardarLesion}>
              {enviandoLesion ? 'Guardando…' : 'Guardar lesión'}
            </button>
          </div>
        )}

        <label>
          Pie dominante
          <select value={datos.lateralidad} onChange={(e) => actualizarCampo('lateralidad', e.target.value)}>
            <option value="">Sin indicar</option>
            <option value="derecho">Derecho</option>
            <option value="zurdo">Zurdo</option>
            <option value="ambidiestro">Ambidiestro</option>
            <option value="desconocido">Desconocido</option>
          </select>
        </label>

        <div className="valoraciones-grid">
          {CAMPOS_VALORACION.map(([campo, etiqueta]) => (
            <label key={campo}>
              {etiqueta} (0-10)
              <input
                type="number"
                min="0"
                max="10"
                step="0.5"
                value={datos[campo]}
                onChange={(e) => actualizarCampo(campo, e.target.value)}
              />
            </label>
          ))}
        </div>

        <label>
          Nota global (opcional — vacío = media de las valoraciones de arriba)
          <input
            type="number"
            min="0"
            max="10"
            step="0.1"
            value={datos.notaGlobal}
            onChange={(e) => actualizarCampo('notaGlobal', e.target.value)}
          />
        </label>
        <p className="nota" style={{ margin: '4px 0 0' }}>
          Fortalezas, áreas de mejora y observaciones no se sobrescriben: cada nota que añadas se suma al historial
          con tu nombre y la fecha de hoy, sin tocar las que ya haya escrito otra persona.
        </p>

        <label>
          Añadir fortaleza
          <textarea
            rows={2}
            placeholder="Escribe una fortaleza nueva…"
            value={datos.nuevaFortaleza}
            onChange={(e) => actualizarCampo('nuevaFortaleza', e.target.value)}
          />
        </label>
        {jugador.fortalezas?.length > 0 && <ListaNotas notas={jugador.fortalezas} />}

        <label>
          Añadir área de mejora
          <textarea
            rows={2}
            placeholder="Escribe un área de mejora nueva…"
            value={datos.nuevaAreaMejora}
            onChange={(e) => actualizarCampo('nuevaAreaMejora', e.target.value)}
          />
        </label>
        {jugador.areasMejora?.length > 0 && <ListaNotas notas={jugador.areasMejora} />}

        <label>
          Añadir observación
          <textarea
            rows={2}
            placeholder="Escribe una observación nueva…"
            value={datos.nuevaObservacion}
            onChange={(e) => actualizarCampo('nuevaObservacion', e.target.value)}
          />
        </label>
        {jugador.observaciones?.length > 0 && <ListaNotas notas={jugador.observaciones} />}

        <button type="submit" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar informe'}
        </button>
      </form>

      <div className="infj-vista-previa">
        <p className="nota" style={{ marginBottom: 8 }}>Así se verá la ficha:</p>
        <TarjetaInformeJugador
          nombre={jugador.nombre}
          apellidos={jugador.apellidos}
          nombreDeportivo={jugador.nombreDeportivo}
          fotoUrl={jugador.fotoUrl}
          fechaNacimiento={jugador.fechaNacimiento}
          alturaCm={jugador.alturaCm}
          pesoKg={jugador.pesoKg}
          nacionalidad={jugador.nacionalidad}
          equipoNombre={equipoNombre}
          categoria={categoria}
          deporteNombre={deporteNombre}
          dorsal={jugador.dorsal}
          elaboradoPor={jugador.elaboradoPor}
          actualizadoEn={jugador.fichaActualizadaEn}
          lateralidad={datos.lateralidad}
          genero={datos.genero}
          posicionPrincipal={datos.posicionPrincipal}
          posicionSecundaria={datos.posicionSecundaria}
          valoracionTecnica={datos.valoracionTecnica}
          valoracionTactica={datos.valoracionTactica}
          valoracionFisica={datos.valoracionFisica}
          valoracionPsicologica={datos.valoracionPsicologica}
          valoracionPersonalidad={datos.valoracionPersonalidad}
          notaGlobal={datos.notaGlobal}
          lesionado={lesion.lesionado}
          lesionDetalle={lesion.lesionDetalle}
          lesionFechaAltaPrevista={lesion.lesionFechaAltaPrevista}
          fortalezas={conBorrador(jugador.fortalezas, datos.nuevaFortaleza)}
          areasMejora={conBorrador(jugador.areasMejora, datos.nuevaAreaMejora)}
          observaciones={conBorrador(jugador.observaciones, datos.nuevaObservacion)}
        />
      </div>
    </div>
  );
}
