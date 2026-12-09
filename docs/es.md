# MOBOTIX

Las cámaras y porteros MOBOTIX en Gladys, en su red local, mediante la API HTTP
de las cámaras: la imagen de la cámara, el movimiento de vídeo, el sensor PIR,
la luminosidad, las temperaturas y la entrada de señal de cada cámara, los
eventos que graba, y acciones de escena para reproducir un sonido, enviar un
mensaje a la cámara o activar una salida de señal. Nada pasa por una nube.

> **Desarrollada sin el hardware: sus comentarios son bienvenidos** («Developed without the hardware: feedback welcome»). La integración sigue la
> documentación de la API HTTP de MOBOTIX y se probó con una cámara simulada, no
> con una real. Díganos qué funciona y qué no en
> [GitHub](https://github.com/guim31/gladys-mobotix/issues).

## Qué necesita

- Una cámara o un portero MOBOTIX con el firmware MOBOTIX clásico (cámaras MX
  como M16, S16, D16, Q26, T26, M26, S26, c26, p26, v26), accesible desde Gladys
  en su red.
- Una cuenta de la cámara cuyo grupo de usuarios tenga el derecho **API HTTP**
  (menú Admin → Seguridad → listas de control de acceso de grupos). La cuenta
  `admin` sirve; una cuenta dedicada es mejor.
- Gladys 5.1 o posterior.

## Configuración

### Ajustes

- **Direcciones de las cámaras**: las direcciones IP o nombres de sus cámaras,
  separados por comas. Añada `:puerto` si el servidor web de la cámara no
  escucha en el 80, y `https://` delante para HTTPS (se acepta un certificado
  autofirmado).
- **Nombre de usuario** y **Contraseña**: la cuenta de las cámaras (la misma en
  cada cámara). Al primer rechazo, la integración deja de consultar la cámara,
  para no insistir con una contraseña incorrecta: corríjala y guarde, o use
  **Probar la conexión**.
- **Lectura de los sensores**: frecuencia de lectura del movimiento, los
  sensores y los nuevos eventos (cada 5 segundos por defecto, de 2 segundos a un
  minuto).
- **Imágenes de las cámaras**: frecuencia de actualización de la imagen de las
  cámaras añadidas a Gladys (cada 5 minutos por defecto). Un nuevo evento
  siempre envía una nueva.
- **Umbral del sensor PIR (%)**: el nivel PIR a partir del cual el sensor PIR
  indica movimiento (50 por defecto). Use el umbral del evento PIR de su cámara.
- **Permitir las salidas de señal**: permite que las escenas activen los
  perfiles de salida de las cámaras. Desactivado por defecto: en un portero, una
  salida abre la puerta.
- **Idioma de los nombres**: el idioma de los nombres de funciones (fijados al
  añadir una cámara) y de los mensajes de las acciones.

### Acciones de configuración

- **Probar la conexión**: lee cada cámara una vez e indica, para cada una, su
  firmware y los sensores encontrados, o por qué no responde.

## Los dispositivos

Cada cámara aparece en la pestaña **Descubrimiento** en cuanto ha respondido,
con su nombre de cámara. Sus funciones, cada una solo si la cámara tiene el
sensor:

- **Imagen**: la imagen de la cámara (640×480, más pequeña si hace falta para
  quedar por debajo de los 150 KB que acepta Gladys).
- **Movimiento de vídeo**: activo mientras una ventana de detección de
  movimiento de vídeo de la cámara ve movimiento (las ventanas VM configuradas en
  la cámara).
- **Sensor PIR**: activo mientras el nivel PIR alcanza el **Umbral del sensor
  PIR (%)**.
- **Luminosidad**: en lux, del objetivo derecho, si no del izquierdo.
- **Temperatura interna**: dentro de la cámara.
- **Temperatura exterior**: el sensor ambiental de los modelos que lo tienen.
- **Entrada de señal**: el estado de la primera entrada de señal (en la cámara,
  o en un ExtIO o un MX-232-IO-Box).

Un sensor encontrado una vez se queda: la función no desaparece cuando falla una
lectura. Las salidas de señal nunca son un interruptor de un dispositivo: son
solo una acción de escena.

## Panel de control

El widget **MOBOTIX** muestra las cámaras en línea, los eventos grabados en 24
horas, los últimos eventos con su hora y el estado de cada cámara (con su
temperatura cuando tiene un sensor). Sus ajustes eligen una cámara o todas, y
ocultan los últimos eventos o el estado de las cámaras.

## Escenas

### Disparadores

- **Evento grabado por una cámara MOBOTIX**: la cámara grabó un nuevo evento,
  sea cual sea lo que lo dispara según su configuración (movimiento, PIR,
  entrada, sonido…). La imagen de la cámara está al día: una acción siguiente
  «enviar la imagen de la cámara» la envía. Las variables dan el nombre de la
  cámara y la fecha del evento (reloj de la cámara).
- **Cámara MOBOTIX sin conexión**: una cámara que respondía deja de responder
  (dos lecturas seguidas) o rechaza la contraseña.

### Acciones

- **Actualizar la imagen de una cámara**: toma una imagen nueva, para enviarla
  después en un mensaje.
- **Reproducir un sonido en una cámara**: reproduce un archivo de sonido de la
  cámara (cámaras con altavoz), por su nombre en los perfiles de sonido de la
  cámara, por ejemplo `Alarm`.
- **Enviar un MxMessage a una cámara**: envía un mensaje MxMessageSystem (por
  ejemplo `gladys_alarma`): los grupos de acciones de la cámara que esperan este
  mensaje reaccionan (grabar, encender una luz, reproducir un sonido, enviar un
  correo…).
- **Activar una salida de señal**: activa un perfil de salida de la cámara, por
  su nombre en los perfiles de salida. Solo si **Permitir las salidas de señal**
  está activado; la orden se envía una vez, nunca se repite.

Un fallo (cámara que no responde, archivo o perfil desconocido, campo vacío) se
muestra en rojo en los registros de la escena.

## Actualización y límites

- Una petición por cámara en cada lectura: la acción `gettext` de la API HTTP,
  que imprime las variables de la cámara (`$(SEN.PIR)`, `$(SEN.TIN.CELSIUS)`,
  `$(LEV.DATE)`…). Solo los cambios se envían a Gladys.
- El movimiento se lee, no se recibe: un movimiento más corto que el intervalo
  de lectura puede escapar a la función de movimiento, pero no el evento que
  dispara en la cámara (la fecha del evento cambia).
- Imágenes: como máximo una cada 10 segundos por cámara, 5 segundos con un
  evento o una acción de escena (se reutiliza una imagen reciente).

## Solución de problemas

- **Nombre de usuario o contraseña rechazados**: compruebe la cuenta, y que su
  grupo tenga el derecho API HTTP. Luego guarde, o **Probar la conexión**.
- **La cámara no responde**: compruebe la dirección, el puerto, y que Gladys
  alcance la red de la cámara.
- **Falta un sensor**: la cámara no dio un número para él. Compruebe que el
  sensor existe en el modelo y está activado.
- Registros detallados: configure `LOG_LEVEL=debug` en la integración.

## Límites

- Firmware MOBOTIX clásico (cámaras MX). La plataforma MOBOTIX 7 (M73, S74,
  c71, p71…) no está verificada.
- Sin vídeo en directo en Gladys: la imagen es una instantánea.
- Solo se lee la primera entrada de señal; el estado de las salidas no.
- Desarrollada sin el hardware: sus comentarios son bienvenidos.

Esta integración no está afiliada a MOBOTIX AG. Informe de los problemas en
[GitHub](https://github.com/guim31/gladys-mobotix/issues).
