# Voltio

Panel en español para solicitar predicciones de consumo eléctrico en kWh y consultar el estado de los servicios. Incluye un gráfico por hora de ejecución, historial local, exportación CSV y modo oscuro.

## Arranque local

Con Node.js 22 o superior, desde la carpeta del frontend, ejecuta `node server.js` y abre [localhost:8000](http://localhost:8000). No hace falta instalar paquetes. Para obtener predicciones deben estar en marcha los servicios de la práctica con MongoDB y KUNNA configurados.

| Variable | Valor predeterminado | Uso |
| --- | --- | --- |
| `PORT` | `8000` | Puerto HTTP del panel |
| `ORCHESTRATOR_URL` | `http://localhost:8080` | `GET /health` y `POST /executions` |
| `ACQUISITION_URL` | `http://localhost:3001` | `GET /health` |
| `PREDICTION_URL` | `http://localhost:3002` | `GET /ready` |

Las direcciones se configuran sin barra final. El navegador consulta rutas del mismo origen bajo `/api/`. El frontend no necesita credenciales de MongoDB ni de KUNNA.

Al abrir `index.html` directamente, solo se puede consultar el orquestador local en el puerto 8080. Para verificar también los otros dos servicios, usa el servidor de Node o Docker Compose.

## Docker Compose

Desde el directorio que contiene los cuatro proyectos, ejecuta `docker compose up --build -d`. Abre el puerto publicado en `PORT_FRONTEND`. Si vale 80, visita [localhost](http://localhost/).

El servicio del frontend en el archivo `docker-compose.yml` del proyecto conjunto usa esta configuración.

```yaml
  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    environment:
      ORCHESTRATOR_URL: http://orchestrator-service:${PORT_ORQ}
      ACQUISITION_URL: ${ACQUISITION_URL}
      PREDICTION_URL: ${PREDICTION_URL}
    depends_on:
      - orchestrator-service
    restart: unless-stopped
    ports:
      - "${PORT_FRONTEND}:8000"
```

## Datos y comprobaciones

- Solo el botón **Generar predicción** solicita una ejecución. La comprobación de estado se repite cada minuto con la página visible.
- El historial conserva hasta 100 respuestas correctas en el almacenamiento local de cada navegador y origen. Las marcas de tiempo corresponden a las ejecuciones, no a las mediciones de entrada. La ficha y el CSV conservan la precisión del valor devuelto.
- Si una consulta falla, el panel conserva la predicción anterior y permite volver a intentarlo.
- Ejecuta `node --test server.test.js` para comprobar los archivos estáticos, las rutas, las respuestas y los errores con servicios simulados.

La tipografía Adwaita Sans se distribuye bajo la [licencia SIL OFL 1.1](public/OFL.txt).
