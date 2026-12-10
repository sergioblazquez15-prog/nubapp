// Dibuja, sobre un <canvas>, los dos formatos de imagen del apartado
// "Redes sociales": el cartel combinado de la semana (una imagen con
// todos los partidos, altura variable según cuántos haya) y la historia
// individual de un solo partido (formato fijo de Instagram Stories,
// 1080x1920).
//
// Se dibuja con la API nativa de <canvas> (fillRect/fillText/drawImage),
// sin ninguna librería externa: así no depende de nada que haya que
// instalar aparte y es coherente con cómo ya se "quema" la marca de agua
// en Análisis de vídeo. Todo el texto y las posiciones están pensados
// para reproducir el estilo del cartel de ejemplo que pasó Sergio
// (fondo negro + franja dorada + panel claro con las filas + pie negro),
// simplificando la franja lateral a un bloque de color liso en vez de la
// foto del club (no se dispone de esa foto) - si en el futuro se sube esa
// imagen, se puede añadir ahí sin tocar el resto del dibujo.

export const ANCHO_CARTEL = 1080;
export const ANCHO_HISTORIA = 1080;
export const ALTO_HISTORIA = 1920;

const COLOR_NEGRO = '#121212';
const COLOR_PANEL_NEGRO = '#1b1b1e';
const COLOR_DORADO = '#c9a227';
const COLOR_DORADO_SUAVE = '#e4c874';
const COLOR_PAPEL = '#f3efe3';
const COLOR_PAPEL_ALT = '#e9e4d6';
const COLOR_TEXTO_OSCURO = '#171613';
const COLOR_TEXTO_TENUE = '#5b584f';
const COLOR_TEXTO_TENUE_SOBRE_NEGRO = 'rgba(243, 239, 227, 0.55)';
const COLOR_BLANCO_CALIDO = '#f3efe3';
// Mismos colores que ya usa el resto de NUBAPP para victoria/derrota/
// empate (ver global.css .resultado-victoria/.resultado-derrota) - se
// usan tal cual sobre el fondo claro de papel. Sobre fondo negro (el
// chip del resultado, o la historia individual, que es toda oscura) hay
// que aclararlos, porque esos tonos están pensados para un chip CLARO y
// quedan casi invisibles sobre negro.
const COLOR_VICTORIA = '#2f7a45';
const COLOR_DERROTA = '#9a3324';
const COLOR_EMPATE = '#5b584f';
const COLOR_VICTORIA_SOBRE_NEGRO = '#5fd386';
const COLOR_DERROTA_SOBRE_NEGRO = '#e2695c';
const COLOR_EMPATE_SOBRE_NEGRO = 'rgba(243, 239, 227, 0.75)';

// Paleta de acento: todo el cartel es negro + papel igual en los dos
// deportes, lo único que cambia es el color "de marca" (antes siempre
// dorado, pensado solo para fútbol). Baloncesto pidió expresamente negro
// + NARANJA en vez de negro + dorado, para distinguir de un vistazo los
// carteles de un deporte y otro - pero debe llevar el mismo escudo y
// permitir los mismos datos a mano que ya tenía el de fútbol, así que
// todo el resto del dibujo (textos, chips, tarjeta, pie de club...) se
// deja tal cual y solo se le pasa esta paleta distinta.
export const PALETA_FUTBOL = {
  acento: COLOR_DORADO,
  acentoSuave: COLOR_DORADO_SUAVE,
  borde: 'rgba(201,162,39,0.4)',
};
export const PALETA_BALONCESTO = {
  acento: '#e8720f',
  acentoSuave: '#f5b27a',
  borde: 'rgba(232,114,15,0.4)',
};

function colorResultadoSobreNegro(tipo) {
  if (tipo === 'victoria') return COLOR_VICTORIA_SOBRE_NEGRO;
  if (tipo === 'derrota') return COLOR_DERROTA_SOBRE_NEGRO;
  return COLOR_EMPATE_SOBRE_NEGRO;
}

function tipoResultado(resultadoPropio, resultadoRival) {
  if (resultadoPropio > resultadoRival) return 'victoria';
  if (resultadoPropio < resultadoRival) return 'derrota';
  return 'empate';
}

function etiquetaResultado(tipo) {
  if (tipo === 'victoria') return 'VICTORIA';
  if (tipo === 'derrota') return 'DERROTA';
  return 'EMPATE';
}

const FUENTE_TITULO = 'Anton';
const FUENTE_TEXTO = 'Oswald';

async function esperarFuentes() {
  const specs = [
    `400 20px ${FUENTE_TITULO}`,
    `700 20px ${FUENTE_TEXTO}`,
    `600 20px ${FUENTE_TEXTO}`,
    `500 20px ${FUENTE_TEXTO}`,
  ];
  try {
    await Promise.all(specs.map((s) => document.fonts.load(s)));
    await document.fonts.ready;
  } catch {
    // Si el navegador no soporta la Font Loading API simplemente se
    // dibuja con la fuente de sistema que toque - no es crítico.
  }
}

export function cargarImagen(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Reduce el tamaño de fuente hasta que el texto quepa en anchoMax (sin
// bajar de tamanoMin); si aun así no cabe, trunca con "…". Devuelve el
// tamaño final usado, para que quien llama pueda fijar ctx.font antes de
// pintar el texto de verdad.
function ajustarYTruncar(ctx, texto, pesoYFuente, tamanoInicial, tamanoMin, anchoMax) {
  let tamano = tamanoInicial;
  let txt = texto;
  ctx.font = `${pesoYFuente} ${tamano}px ${FUENTE_TEXTO}`;
  while (tamano > tamanoMin && ctx.measureText(txt).width > anchoMax) {
    tamano -= 1;
    ctx.font = `${pesoYFuente} ${tamano}px ${FUENTE_TEXTO}`;
  }
  if (ctx.measureText(txt).width > anchoMax) {
    while (txt.length > 1 && ctx.measureText(`${txt}…`).width > anchoMax) {
      txt = txt.slice(0, -1);
    }
    txt = `${txt}…`;
  }
  return { tamano, texto: txt };
}

// Pinta texto con letter-spacing manual (fillText no lo soporta de
// forma nativa) y devuelve el ancho total ya ocupado, para poder situar
// con precisión cualquier adorno alrededor (líneas, iconos...).
function textoEspaciado(ctx, texto, x, y, espaciado) {
  const anchoTotal = [...texto].reduce((acc, letra) => acc + ctx.measureText(letra).width, 0)
    + espaciado * (texto.length - 1);
  let cursor = x - anchoTotal / 2;
  for (const letra of texto) {
    const anchoLetra = ctx.measureText(letra).width;
    ctx.fillText(letra, cursor + anchoLetra / 2, y);
    cursor += anchoLetra + espaciado;
  }
  return anchoTotal;
}

function dibujarPinSede(ctx, cx, cy, radio, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy - radio * 0.3, radio, 0, Math.PI * 2);
  ctx.moveTo(cx - radio * 0.9, cy);
  ctx.lineTo(cx, cy + radio * 1.6);
  ctx.lineTo(cx + radio * 0.9, cy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLOR_NEGRO;
  ctx.beginPath();
  ctx.arc(cx, cy - radio * 0.3, radio * 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function dibujarPieClub(ctx, x, w, y, alto, paleta = PALETA_FUTBOL) {
  ctx.fillStyle = COLOR_NEGRO;
  ctx.fillRect(x, y, w, alto);
  ctx.fillStyle = paleta.acento;
  ctx.font = `600 22px ${FUENTE_TEXTO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const anchoTexto = textoEspaciado(ctx, 'AGRUPACIÓN DEPORTIVA NUEVO BAZTÁN', x + w / 2, y + alto / 2, 4);
  const anchoLinea = 70;
  const huecoLinea = 24;
  ctx.strokeStyle = paleta.acento;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + w / 2 - anchoTexto / 2 - huecoLinea - anchoLinea, y + alto / 2);
  ctx.lineTo(x + w / 2 - anchoTexto / 2 - huecoLinea, y + alto / 2);
  ctx.moveTo(x + w / 2 + anchoTexto / 2 + huecoLinea, y + alto / 2);
  ctx.lineTo(x + w / 2 + anchoTexto / 2 + huecoLinea + anchoLinea, y + alto / 2);
  ctx.stroke();
}

// --- Cartel combinado de la semana -------------------------------------
//
// datos = {
//   grupos: [{ etiqueta: 'VIERNES 13 DE NOVIEMBRE', partidos: [
//     { hora, equipoNombre, rival, sede }
//   ] }],
//   descansos: [{ equipoNombre }],
//   escudoImg: HTMLImageElement,
// }
//
// Devuelve el alto final usado (el canvas se deja ya con ese tamaño).
export async function dibujarCartelSemana(canvas, datos) {
  await esperarFuentes();
  const { grupos, descansos, escudoImg, paleta = PALETA_FUTBOL } = datos;
  const W = ANCHO_CARTEL;
  const stripW = 190;
  const dividerW = 10;
  const mainX = stripW + dividerW;
  const mainW = W - mainX;
  const padInterno = 36;

  const altoHeader = 430;
  const altoDia = 68;
  const altoFila = 76;
  const altoDescansoTitulo = descansos.length > 0 ? 68 : 0;
  const altoDescansoFila = 64;
  const altoFooter = 90;
  const espacioEntreGrupos = 14;

  const altoFilas = grupos.reduce((acc, g) => acc + altoDia + g.partidos.length * altoFila + espacioEntreGrupos, 0);
  const altoDescansos = altoDescansoTitulo + descansos.length * altoDescansoFila + (descansos.length > 0 ? 14 : 0);
  const altoTotal = altoHeader + altoFilas + altoDescansos + altoFooter;

  canvas.width = W;
  canvas.height = altoTotal;
  const ctx = canvas.getContext('2d');

  // Fondo general (franja lateral + área de contenido)
  ctx.fillStyle = COLOR_PAPEL;
  ctx.fillRect(0, 0, W, altoTotal);
  ctx.fillStyle = COLOR_NEGRO;
  ctx.fillRect(0, 0, stripW, altoTotal);
  ctx.fillStyle = paleta.acento;
  ctx.fillRect(stripW, 0, dividerW, altoTotal);

  // Escudo en la franja negra
  if (escudoImg) {
    const escW = 120;
    const escH = (escudoImg.height / escudoImg.width) * escW;
    ctx.drawImage(escudoImg, (stripW - escW) / 2, 46, escW, escH);
  }

  // Cabecera
  ctx.fillStyle = paleta.acento;
  ctx.font = `600 24px ${FUENTE_TEXTO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  textoEspaciado(ctx, 'AGRUPACIÓN DEPORTIVA', mainX + mainW / 2, 70, 4);
  textoEspaciado(ctx, 'NUEVO BAZTÁN', mainX + mainW / 2, 100, 4);

  ctx.fillStyle = COLOR_TEXTO_OSCURO;
  ctx.font = `400 128px ${FUENTE_TITULO}`;
  ctx.fillText('PARTIDOS', mainX + mainW / 2, 230);

  ctx.fillStyle = paleta.acento;
  ctx.font = `400 58px ${FUENTE_TITULO}`;
  ctx.fillText('DEL FIN DE SEMANA', mainX + mainW / 2, 300);

  ctx.strokeStyle = paleta.acento;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(mainX + mainW / 2 - 140, 330);
  ctx.lineTo(mainX + mainW / 2 + 140, 330);
  ctx.stroke();

  // Filas de partidos, agrupadas por día
  let y = altoHeader;
  for (const grupo of grupos) {
    ctx.fillStyle = COLOR_NEGRO;
    ctx.fillRect(mainX, y, mainW, altoDia);
    ctx.fillStyle = COLOR_BLANCO_CALIDO;
    ctx.font = `700 26px ${FUENTE_TEXTO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(grupo.etiqueta, mainX + padInterno, y + altoDia / 2);
    y += altoDia;

    grupo.partidos.forEach((p, i) => {
      ctx.fillStyle = i % 2 === 0 ? COLOR_PAPEL : COLOR_PAPEL_ALT;
      ctx.fillRect(mainX, y, mainW, altoFila);

      // Chip de la hora
      const horaTxt = p.hora ? p.hora.slice(0, 5) : '--:--';
      ctx.font = `700 22px ${FUENTE_TEXTO}`;
      const chipW = Math.max(74, ctx.measureText(horaTxt).width + 24);
      const chipH = 38;
      const chipX = mainX + padInterno;
      const chipY = y + (altoFila - chipH) / 2;
      ctx.fillStyle = COLOR_NEGRO;
      ctx.beginPath();
      ctx.roundRect(chipX, chipY, chipW, chipH, 8);
      ctx.fill();
      ctx.fillStyle = paleta.acentoSuave;
      ctx.textAlign = 'center';
      ctx.fillText(horaTxt, chipX + chipW / 2, chipY + chipH / 2 + 1);

      // Zona de texto: equipo / rival, con sede a la derecha. El nombre
      // del recinto lo da tal cual la RFFM y a veces es larguísimo (p.ej.
      // "BELMONTE DE TAJO - COMPLEJO MPAL. ALEJANDRO GARCÍA (HA)(HA)") -
      // antes se dibujaba sin acotar ni encoger, así que invadía la zona
      // de equipo/rival (y además el hueco que se reservaba para ella se
      // medía con una fuente, pero el texto se pintaba después con OTRA
      // -la que hubiera quedado puesta tras pintar el rival-, así que ni
      // siquiera esa reserva era fiable). Ahora la sede se acota con el
      // mismo mecanismo de encoger-y-truncar que ya usan equipo/rival, y
      // esa medida final (ya acotada) es la que se usa tanto para
      // reservar hueco como para dibujarla, así las cuentas siempre
      // coinciden.
      const textoX = chipX + chipW + 20;
      const sedeTxtCompleto = (p.sede || '').toUpperCase();
      const anchoMaxSede = Math.min(300, mainW * 0.34);
      const { tamano: tamSede, texto: sedeTxt } = sedeTxtCompleto
        ? ajustarYTruncar(ctx, sedeTxtCompleto, 600, 15, 11, anchoMaxSede)
        : { tamano: 15, texto: '' };
      ctx.font = `600 ${tamSede}px ${FUENTE_TEXTO}`;
      const anchoSede = sedeTxt ? ctx.measureText(sedeTxt).width + 30 : 0;
      const anchoDisponibleTexto = mainX + mainW - padInterno - textoX - anchoSede - 10;

      const equipoTxt = (p.equipoNombre || '').toUpperCase();
      const { tamano: tamEquipo, texto: equipoFinal } = ajustarYTruncar(
        ctx, equipoTxt, 700, 22, 14, anchoDisponibleTexto
      );
      ctx.font = `700 ${tamEquipo}px ${FUENTE_TEXTO}`;
      ctx.fillStyle = COLOR_TEXTO_OSCURO;
      ctx.textAlign = 'left';
      ctx.fillText(equipoFinal, textoX, y + altoFila / 2 - 12);

      const rivalTxt = p.rival || '';
      const { tamano: tamRival, texto: rivalFinal } = ajustarYTruncar(
        ctx, rivalTxt, 500, 19, 13, anchoDisponibleTexto
      );
      ctx.font = `500 ${tamRival}px ${FUENTE_TEXTO}`;
      ctx.fillStyle = COLOR_TEXTO_TENUE;
      ctx.fillText(rivalFinal, textoX, y + altoFila / 2 + 14);

      if (sedeTxt) {
        ctx.font = `600 ${tamSede}px ${FUENTE_TEXTO}`;
        const sedeX = mainX + mainW - padInterno - ctx.measureText(sedeTxt).width - 22;
        dibujarPinSede(ctx, sedeX - 14, y + altoFila / 2, 7, paleta.acento);
        ctx.fillStyle = COLOR_TEXTO_TENUE;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(sedeTxt, sedeX, y + altoFila / 2);
        ctx.textBaseline = 'alphabetic';
      }

      y += altoFila;
    });
    y += espacioEntreGrupos;
  }

  // Equipos que descansan esta semana
  if (descansos.length > 0) {
    ctx.fillStyle = COLOR_NEGRO;
    ctx.fillRect(mainX, y, mainW, altoDescansoTitulo);
    ctx.fillStyle = paleta.acento;
    ctx.font = `700 24px ${FUENTE_TEXTO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('DESCANSAN ESTA SEMANA', mainX + padInterno, y + altoDescansoTitulo / 2);
    y += altoDescansoTitulo;

    descansos.forEach((d, i) => {
      ctx.fillStyle = i % 2 === 0 ? COLOR_PAPEL : COLOR_PAPEL_ALT;
      ctx.fillRect(mainX, y, mainW, altoDescansoFila);
      ctx.font = `700 22px ${FUENTE_TEXTO}`;
      ctx.fillStyle = COLOR_TEXTO_OSCURO;
      ctx.textAlign = 'left';
      ctx.fillText((d.equipoNombre || '').toUpperCase(), mainX + padInterno, y + altoDescansoFila / 2);
      ctx.font = `600 18px ${FUENTE_TEXTO}`;
      ctx.fillStyle = paleta.acento;
      ctx.textAlign = 'right';
      ctx.fillText('DESCANSA', mainX + mainW - padInterno, y + altoDescansoFila / 2);
      y += altoDescansoFila;
    });
    y += 14;
  }

  dibujarPieClub(ctx, 0, W, y, altoFooter, paleta);

  return altoTotal;
}

// --- Historia individual de un partido ---------------------------------
//
// datos = { equipoNombre, rival, fechaTexto, horaTexto, sede, localVisitante, escudoImg }
export async function dibujarHistoriaPartido(canvas, datos) {
  await esperarFuentes();
  const {
    equipoNombre, rival, fechaTexto, horaTexto, sede, localVisitante, escudoImg,
    paleta = PALETA_FUTBOL,
  } = datos;
  const W = ANCHO_HISTORIA;
  const H = ALTO_HISTORIA;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = COLOR_NEGRO;
  ctx.fillRect(0, 0, W, H);

  // Dos franjas diagonales doradas decorativas (arriba y abajo), para
  // que el fondo no se quede vacío en los tramos sin texto.
  function dibujarFranjaDiagonal(yCentro, grosor, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = paleta.acento;
    ctx.beginPath();
    ctx.moveTo(0, yCentro - grosor / 2 + 110);
    ctx.lineTo(W, yCentro - grosor / 2 - 110);
    ctx.lineTo(W, yCentro + grosor / 2 - 110);
    ctx.lineTo(0, yCentro + grosor / 2 + 110);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  dibujarFranjaDiagonal(H * 0.37, 140, 0.13);
  dibujarFranjaDiagonal(H * 0.82, 110, 0.08);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  if (escudoImg) {
    const escW = 200;
    const escH = (escudoImg.height / escudoImg.width) * escW;
    ctx.drawImage(escudoImg, (W - escW) / 2, 140, escW, escH);
  }

  ctx.fillStyle = COLOR_BLANCO_CALIDO;
  ctx.font = `400 76px ${FUENTE_TITULO}`;
  const { tamano: tamEquipo, texto: equipoFinal } = ajustarYTruncar(
    ctx, (equipoNombre || '').toUpperCase(), 400, 76, 40, W - 140
  );
  ctx.font = `400 ${tamEquipo}px ${FUENTE_TITULO}`;
  ctx.fillText(equipoFinal, W / 2, 610);

  ctx.fillStyle = COLOR_TEXTO_TENUE_SOBRE_NEGRO;
  ctx.font = `600 30px ${FUENTE_TEXTO}`;
  ctx.fillText(localVisitante === 'visitante' ? '(FUERA DE CASA)' : '(EN CASA)', W / 2, 665);

  ctx.fillStyle = paleta.acento;
  ctx.font = `400 130px ${FUENTE_TITULO}`;
  ctx.fillText('VS', W / 2, 860);

  ctx.fillStyle = COLOR_BLANCO_CALIDO;
  ctx.font = `400 70px ${FUENTE_TITULO}`;
  const { tamano: tamRival, texto: rivalFinal } = ajustarYTruncar(
    ctx, (rival || '').toUpperCase(), 400, 70, 36, W - 140
  );
  ctx.font = `400 ${tamRival}px ${FUENTE_TITULO}`;
  ctx.fillText(rivalFinal, W / 2, 1015);

  // Tarjeta con fecha/hora/sede
  const tarjetaY = 1160;
  const tarjetaAlto = 260;
  const tarjetaAncho = W - 180;
  ctx.fillStyle = COLOR_PANEL_NEGRO;
  ctx.beginPath();
  ctx.roundRect(90, tarjetaY, tarjetaAncho, tarjetaAlto, 24);
  ctx.fill();
  ctx.strokeStyle = paleta.borde;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = paleta.acentoSuave;
  ctx.font = `700 50px ${FUENTE_TEXTO}`;
  const { tamano: tamFecha, texto: fechaFinal } = ajustarYTruncar(
    ctx, `${fechaTexto || 'Fecha por confirmar'}${horaTexto ? ' · ' + horaTexto : ''}`, 700, 50, 30, tarjetaAncho - 80
  );
  ctx.font = `700 ${tamFecha}px ${FUENTE_TEXTO}`;
  ctx.fillText(fechaFinal, W / 2, tarjetaY + 110);

  if (sede) {
    ctx.save();
    const radioPin = 12;
    const huecoPinTexto = 16;
    // Igual que en el cartel combinado: el nombre del recinto puede ser
    // larguísimo (viene tal cual de la RFFM), así que se acota con
    // encoger-y-truncar en vez de dejarlo salirse de la tarjeta.
    const anchoMaxSede = tarjetaAncho - 80 - radioPin * 2 - huecoPinTexto;
    const { tamano: tamSedeHistoria, texto: sedeFinal } = ajustarYTruncar(
      ctx, sede.toUpperCase(), 600, 36, 22, anchoMaxSede
    );
    ctx.font = `600 ${tamSedeHistoria}px ${FUENTE_TEXTO}`;
    const anchoTxt = ctx.measureText(sedeFinal).width;
    const anchoBloque = radioPin * 2 + huecoPinTexto + anchoTxt;
    const inicioBloque = W / 2 - anchoBloque / 2;
    dibujarPinSede(ctx, inicioBloque + radioPin, tarjetaY + 185, radioPin, paleta.acento);
    ctx.fillStyle = COLOR_BLANCO_CALIDO;
    ctx.textAlign = 'left';
    ctx.fillText(sedeFinal, inicioBloque + radioPin * 2 + huecoPinTexto, tarjetaY + 198);
    ctx.textAlign = 'center';
    ctx.restore();
  }

  dibujarPieClub(ctx, 0, W, H - 130, 130, paleta);

  return H;
}

// --- Cartel combinado de resultados -------------------------------------
//
// Mismo esqueleto que dibujarCartelSemana (franja lateral, cabecera,
// filas agrupadas por día) pero cada fila lleva el resultado final en
// vez de la hora, coloreado según haya sido victoria, empate o derrota
// (mismos colores que ya se usan en el resto de NUBAPP para esto). No
// lleva bloque de "descansos": aquí solo tiene sentido listar partidos
// ya jugados.
//
// datos = {
//   grupos: [{ etiqueta: 'SÁBADO 14 DE NOVIEMBRE', partidos: [
//     { equipoNombre, rival, resultadoPropio, resultadoRival, localVisitante }
//   ] }],
//   escudoImg,
// }
export async function dibujarCartelResultados(canvas, datos) {
  await esperarFuentes();
  const { grupos, escudoImg, paleta = PALETA_FUTBOL } = datos;
  const W = ANCHO_CARTEL;
  const stripW = 190;
  const dividerW = 10;
  const mainX = stripW + dividerW;
  const mainW = W - mainX;
  const padInterno = 36;

  const altoHeader = 430;
  const altoDia = 68;
  const altoFila = 76;
  const altoFooter = 90;
  const espacioEntreGrupos = 14;

  const altoFilas = grupos.reduce((acc, g) => acc + altoDia + g.partidos.length * altoFila + espacioEntreGrupos, 0);
  const altoTotal = altoHeader + altoFilas + altoFooter;

  canvas.width = W;
  canvas.height = altoTotal;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = COLOR_PAPEL;
  ctx.fillRect(0, 0, W, altoTotal);
  ctx.fillStyle = COLOR_NEGRO;
  ctx.fillRect(0, 0, stripW, altoTotal);
  ctx.fillStyle = paleta.acento;
  ctx.fillRect(stripW, 0, dividerW, altoTotal);

  if (escudoImg) {
    const escW = 120;
    const escH = (escudoImg.height / escudoImg.width) * escW;
    ctx.drawImage(escudoImg, (stripW - escW) / 2, 46, escW, escH);
  }

  ctx.fillStyle = paleta.acento;
  ctx.font = `600 24px ${FUENTE_TEXTO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  textoEspaciado(ctx, 'AGRUPACIÓN DEPORTIVA', mainX + mainW / 2, 70, 4);
  textoEspaciado(ctx, 'NUEVO BAZTÁN', mainX + mainW / 2, 100, 4);

  ctx.fillStyle = COLOR_TEXTO_OSCURO;
  ctx.font = `400 128px ${FUENTE_TITULO}`;
  ctx.fillText('RESULTADOS', mainX + mainW / 2, 230);

  ctx.fillStyle = paleta.acento;
  ctx.font = `400 58px ${FUENTE_TITULO}`;
  ctx.fillText('DEL FIN DE SEMANA', mainX + mainW / 2, 300);

  ctx.strokeStyle = paleta.acento;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(mainX + mainW / 2 - 140, 330);
  ctx.lineTo(mainX + mainW / 2 + 140, 330);
  ctx.stroke();

  let y = altoHeader;
  for (const grupo of grupos) {
    ctx.fillStyle = COLOR_NEGRO;
    ctx.fillRect(mainX, y, mainW, altoDia);
    ctx.fillStyle = COLOR_BLANCO_CALIDO;
    ctx.font = `700 26px ${FUENTE_TEXTO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(grupo.etiqueta, mainX + padInterno, y + altoDia / 2);
    y += altoDia;

    grupo.partidos.forEach((p, i) => {
      ctx.fillStyle = i % 2 === 0 ? COLOR_PAPEL : COLOR_PAPEL_ALT;
      ctx.fillRect(mainX, y, mainW, altoFila);

      const tipo = tipoResultado(p.resultadoPropio, p.resultadoRival);
      const colorResultado = tipo === 'victoria' ? COLOR_VICTORIA : tipo === 'derrota' ? COLOR_DERROTA : COLOR_EMPATE;
      const marcadorTxt = `${p.resultadoPropio}-${p.resultadoRival}`;

      // Chip del resultado (mismo estilo que el chip de la hora en el
      // cartel de horarios, pero el texto va coloreado según el tipo).
      ctx.font = `700 22px ${FUENTE_TEXTO}`;
      const chipW = Math.max(74, ctx.measureText(marcadorTxt).width + 24);
      const chipH = 38;
      const chipX = mainX + padInterno;
      const chipY = y + (altoFila - chipH) / 2;
      ctx.fillStyle = COLOR_NEGRO;
      ctx.beginPath();
      ctx.roundRect(chipX, chipY, chipW, chipH, 8);
      ctx.fill();
      ctx.fillStyle = colorResultadoSobreNegro(tipo);
      ctx.textAlign = 'center';
      ctx.fillText(marcadorTxt, chipX + chipW / 2, chipY + chipH / 2 + 1);

      const textoX = chipX + chipW + 20;
      const etiquetaTxt = etiquetaResultado(tipo);
      ctx.font = `700 15px ${FUENTE_TEXTO}`;
      const anchoEtiqueta = ctx.measureText(etiquetaTxt).width + 30;
      const anchoDisponibleTexto = mainX + mainW - padInterno - textoX - anchoEtiqueta - 10;

      const equipoTxt = (p.equipoNombre || '').toUpperCase();
      const { tamano: tamEquipo, texto: equipoFinal } = ajustarYTruncar(
        ctx, equipoTxt, 700, 22, 14, anchoDisponibleTexto
      );
      ctx.font = `700 ${tamEquipo}px ${FUENTE_TEXTO}`;
      ctx.fillStyle = COLOR_TEXTO_OSCURO;
      ctx.textAlign = 'left';
      ctx.fillText(equipoFinal, textoX, y + altoFila / 2 - 12);

      const rivalTxt = `${p.localVisitante === 'visitante' ? '@ ' : 'vs '}${p.rival || ''}`;
      const { tamano: tamRival, texto: rivalFinal } = ajustarYTruncar(
        ctx, rivalTxt, 500, 19, 13, anchoDisponibleTexto
      );
      ctx.font = `500 ${tamRival}px ${FUENTE_TEXTO}`;
      ctx.fillStyle = COLOR_TEXTO_TENUE;
      ctx.fillText(rivalFinal, textoX, y + altoFila / 2 + 14);

      ctx.font = `700 15px ${FUENTE_TEXTO}`;
      ctx.fillStyle = colorResultado;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(etiquetaTxt, mainX + mainW - padInterno, y + altoFila / 2);
      ctx.textBaseline = 'alphabetic';

      y += altoFila;
    });
    y += espacioEntreGrupos;
  }

  dibujarPieClub(ctx, 0, W, y, altoFooter, paleta);

  return altoTotal;
}

// --- Historia individual de un resultado --------------------------------
//
// datos = { equipoNombre, rival, resultadoPropio, resultadoRival, fechaTexto, sede, localVisitante, escudoImg }
export async function dibujarHistoriaResultado(canvas, datos) {
  await esperarFuentes();
  const {
    equipoNombre, rival, resultadoPropio, resultadoRival, fechaTexto, sede, localVisitante, escudoImg,
    paleta = PALETA_FUTBOL,
  } = datos;
  const W = ANCHO_HISTORIA;
  const H = ALTO_HISTORIA;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const tipo = tipoResultado(resultadoPropio, resultadoRival);
  const colorResultado = colorResultadoSobreNegro(tipo);

  ctx.fillStyle = COLOR_NEGRO;
  ctx.fillRect(0, 0, W, H);

  function dibujarFranjaDiagonal(yCentro, grosor, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = paleta.acento;
    ctx.beginPath();
    ctx.moveTo(0, yCentro - grosor / 2 + 110);
    ctx.lineTo(W, yCentro - grosor / 2 - 110);
    ctx.lineTo(W, yCentro + grosor / 2 - 110);
    ctx.lineTo(0, yCentro + grosor / 2 + 110);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  dibujarFranjaDiagonal(H * 0.37, 140, 0.13);
  dibujarFranjaDiagonal(H * 0.82, 110, 0.08);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  if (escudoImg) {
    const escW = 200;
    const escH = (escudoImg.height / escudoImg.width) * escW;
    ctx.drawImage(escudoImg, (W - escW) / 2, 140, escW, escH);
  }

  ctx.fillStyle = COLOR_BLANCO_CALIDO;
  ctx.font = `400 76px ${FUENTE_TITULO}`;
  const { tamano: tamEquipo, texto: equipoFinal } = ajustarYTruncar(
    ctx, (equipoNombre || '').toUpperCase(), 400, 76, 40, W - 140
  );
  ctx.font = `400 ${tamEquipo}px ${FUENTE_TITULO}`;
  ctx.fillText(equipoFinal, W / 2, 610);

  ctx.fillStyle = COLOR_TEXTO_TENUE_SOBRE_NEGRO;
  ctx.font = `600 30px ${FUENTE_TEXTO}`;
  ctx.fillText(localVisitante === 'visitante' ? '(FUERA DE CASA)' : '(EN CASA)', W / 2, 665);

  // Marcador grande, en el color del resultado (victoria/empate/derrota)
  ctx.fillStyle = colorResultado;
  ctx.font = `400 150px ${FUENTE_TITULO}`;
  ctx.fillText(`${resultadoPropio} - ${resultadoRival}`, W / 2, 870);

  ctx.font = `700 34px ${FUENTE_TEXTO}`;
  textoEspaciado(ctx, etiquetaResultado(tipo), W / 2, 915, 6);

  ctx.fillStyle = COLOR_BLANCO_CALIDO;
  ctx.font = `400 70px ${FUENTE_TITULO}`;
  const { tamano: tamRival, texto: rivalFinal } = ajustarYTruncar(
    ctx, (rival || '').toUpperCase(), 400, 70, 36, W - 140
  );
  ctx.font = `400 ${tamRival}px ${FUENTE_TITULO}`;
  ctx.fillText(rivalFinal, W / 2, 1015);

  const tarjetaY = 1160;
  const tarjetaAlto = 260;
  const tarjetaAncho = W - 180;
  ctx.fillStyle = COLOR_PANEL_NEGRO;
  ctx.beginPath();
  ctx.roundRect(90, tarjetaY, tarjetaAncho, tarjetaAlto, 24);
  ctx.fill();
  ctx.strokeStyle = paleta.borde;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = paleta.acentoSuave;
  ctx.font = `700 50px ${FUENTE_TEXTO}`;
  const { tamano: tamFecha, texto: fechaFinal } = ajustarYTruncar(
    ctx, fechaTexto || '', 700, 50, 30, tarjetaAncho - 80
  );
  ctx.font = `700 ${tamFecha}px ${FUENTE_TEXTO}`;
  ctx.fillText(fechaFinal, W / 2, tarjetaY + 110);

  if (sede) {
    ctx.save();
    const radioPin = 12;
    const huecoPinTexto = 16;
    // Igual que en el cartel combinado: el nombre del recinto puede ser
    // larguísimo (viene tal cual de la RFFM), así que se acota con
    // encoger-y-truncar en vez de dejarlo salirse de la tarjeta.
    const anchoMaxSede = tarjetaAncho - 80 - radioPin * 2 - huecoPinTexto;
    const { tamano: tamSedeHistoria, texto: sedeFinal } = ajustarYTruncar(
      ctx, sede.toUpperCase(), 600, 36, 22, anchoMaxSede
    );
    ctx.font = `600 ${tamSedeHistoria}px ${FUENTE_TEXTO}`;
    const anchoTxt = ctx.measureText(sedeFinal).width;
    const anchoBloque = radioPin * 2 + huecoPinTexto + anchoTxt;
    const inicioBloque = W / 2 - anchoBloque / 2;
    dibujarPinSede(ctx, inicioBloque + radioPin, tarjetaY + 185, radioPin, paleta.acento);
    ctx.fillStyle = COLOR_BLANCO_CALIDO;
    ctx.textAlign = 'left';
    ctx.fillText(sedeFinal, inicioBloque + radioPin * 2 + huecoPinTexto, tarjetaY + 198);
    ctx.textAlign = 'center';
    ctx.restore();
  }

  dibujarPieClub(ctx, 0, W, H - 130, 130, paleta);

  return H;
}
