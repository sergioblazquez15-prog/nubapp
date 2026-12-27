#!/bin/sh
# =====================================================================
# Deja https://nubapp.msh24.es funcionando con su candado de pagina
# segura, usando el nginx que ya esta instalado en el servidor (el
# mismo que usan Jarvis y Blazquezdiario) en vez de montar uno nuevo
# que chocaria con el puerto 80/443 que ya estan ocupados.
#
# Este script lleva ya escrito todo el contenido con llaves, signos $
# etc - asi Sergio no tiene que teclear ni pegar nada de eso en la
# consola de Hetzner (esa consola invierte mayusculas/minusculas al
# pegar, lo que destroza cualquier cosa que dependa de ellas, como
# base64). Solo hay que ejecutar este archivo entero de una vez.
#
# Uso, desde dentro de la carpeta del repo (p.ej. /root/nubapp):
#   sh deploy/configurar-nginx-dominio.sh
# =====================================================================
set -e

DOMINIO="nubapp.msh24.es"
PUERTO_APP="8091"
ARCHIVO_SITIO="/etc/nginx/sites-available/nubapp"
ENLACE_SITIO="/etc/nginx/sites-enabled/nubapp"
EMAIL_CERTBOT="sergio.blazquez15@gmail.com"

echo "1) Escribiendo la configuracion de nginx para $DOMINIO ..."
cat > "$ARCHIVO_SITIO" <<NGINXCONF
server {
    listen 80;
    server_name $DOMINIO;

    location / {
        proxy_pass http://127.0.0.1:$PUERTO_APP;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
NGINXCONF

echo "2) Activando el sitio (si no estaba activado ya) ..."
if [ ! -e "$ENLACE_SITIO" ]; then
  ln -s "$ARCHIVO_SITIO" "$ENLACE_SITIO"
fi

echo "3) Comprobando que la configuracion de nginx es correcta ..."
nginx -t

echo "4) Recargando nginx con el sitio nuevo ..."
systemctl reload nginx

echo "5) Pidiendo el certificado SSL para $DOMINIO (puede tardar un minuto) ..."
certbot --nginx -d "$DOMINIO" --non-interactive --agree-tos -m "$EMAIL_CERTBOT" --redirect

echo
echo "LISTO. Entra ahora a https://$DOMINIO desde el movil o el ordenador"
echo "para comprobar que sale con el candado de pagina segura."
