# Lab 5 — BluePrints en Tiempo Real (STOMP)

Front en React + Vite con dibujo colaborativo en tiempo real, integrado con el backend del Lab 4.

- **Front (este repo):** `brandoeci/Lab-5-ARSW`
- **Backend:** `brandoeci/Lab-4-ARSW`

---

## Decision de arquitectura

El laboratorio propone dos opciones de backend de tiempo real: un servidor Node.js con Socket.IO o un proyecto Spring Boot separado con STOMP. Se decidio extender el mismo backend del Lab 4 (Spring Boot + PostgreSQL) agregandole soporte STOMP/WebSocket. La razon es que el CRUD y el tiempo real comparten el mismo servicio y la misma capa de persistencia, lo que evita duplicar logica y mantener dos servidores sincronizados.

```
React (Vite, :5173)
  |
  |-- HTTP (REST CRUD) ---------> Spring Boot API REST (/api/v1/blueprints, :8080)
  |
  |-- STOMP/WebSocket ----------> mismo Spring Boot   (/ws-blueprints, :8080)
```

---

## Que se agrego al backend del Lab 4

| Archivo | Proposito |
|---|---|
| config/WebSocketConfig.java | Registra el endpoint /ws-blueprints (WebSocket nativo, sin SockJS), configura el broker /topic y el prefijo /app |
| controllers/BlueprintsStompController.java | Recibe el punto por @MessageMapping("/draw"), lo persiste con BlueprintsServices.addPoint() y transmite el blueprint completo actualizado a /topic/blueprints.{author}.{name} |
| dto/DrawEvent.java | DTO de entrada con los campos author, name y point que llega desde el front |
| config/CorsConfig.java | Habilita el origen http://localhost:5173 para todas las rutas /api/** |
| DELETE /api/v1/blueprints/{author}/{bpname} | Endpoint nuevo agregado al controlador REST, con su metodo en BlueprintsServices y en ambas implementaciones de BlueprintPersistence (memoria y PostgreSQL) |

Nota importante: el repo guia de referencia del curso transmite solo el punto nuevo al hacer broadcast. Esto genera un bug: el front siempre redibuja el canvas desde cero a partir de la lista completa de puntos, por lo que si recibe solo un punto, borra todo el dibujo anterior y muestra solo ese punto. La solucion implementada es que el controlador STOMP, despues de persistir el punto nuevo, consulta el blueprint completo y transmite ese objeto entero. Asi el front siempre recibe la lista actualizada y redibuja correctamente.

---

## Endpoints REST

| Metodo | Ruta | Descripcion |
|---|---|---|
| GET | /api/v1/blueprints | Todos los blueprints |
| GET | /api/v1/blueprints/{author} | Blueprints de un autor (usado para la tabla de totales) |
| GET | /api/v1/blueprints/{author}/{name} | Un blueprint especifico (carga inicial del canvas) |
| POST | /api/v1/blueprints | Crear blueprint con { author, name, points } |
| PUT | /api/v1/blueprints/{author}/{name}/points | Agregar un punto { x, y } |
| DELETE | /api/v1/blueprints/{author}/{name} | Eliminar blueprint (borra primero los puntos, luego el blueprint) |

Todas las respuestas usan el wrapper ApiResponse con los campos code, message y data.

---

## STOMP

- **Endpoint de conexion WebSocket:** /ws-blueprints (sin SockJS, WebSocket nativo)
- **Publicar un punto desde el front:** client.publish({ destination: '/app/draw', body: JSON.stringify({ author, name, point }) })
- **Suscribirse a actualizaciones:** /topic/blueprints.{author}.{name} recibe el Blueprint completo { author, name, points }

---

## Puesta en marcha

**Backend**
```powershell
cd Lab_P1_BluePrints_Java21_API

# Opcion A: en memoria (datos de ejemplo, sin Docker)
mvn spring-boot:run

# Opcion B: PostgreSQL (requiere Docker)
docker compose up -d
$env:SPRING_PROFILES_ACTIVE="postgres"
mvn spring-boot:run
```

<img width="921" height="368" alt="image" src="https://github.com/user-attachments/assets/5bf075e2-b192-4156-8531-e8cbc9e3e278" />

**Front**
```powershell
cd Lab_P4_BluePrints_RealTime-Sokets
npm i
npm run dev
# http://localhost:5173
```

Variables de entorno (.env.local):
```
VITE_API_BASE=http://localhost:8080
VITE_IO_BASE=http://localhost:3001
```

---

## Selector de tecnologia en el front

| Modo | Comportamiento |
|---|---|
| STOMP (Spring) | Cada clic publica el punto por WebSocket. El backend lo persiste y transmite el blueprint completo a todos los suscritos. Colaboracion en vivo entre pestanas. |
| Socket.IO (Node) | Referencia del repo guia del curso. No conectado al CRUD real del Lab 4. |
| None | Los clics dibujan localmente sin llamar al backend. El boton Guardar sube los puntos pendientes uno por uno via PUT /points. Util para probar el CRUD sin tiempo real. |

---

## Evidencia funcional

**Carga inicial del plano**

Al seleccionar un autor y un nombre de plano con tecnologia STOMP, el front hace GET /api/v1/blueprints/{author}/{name} y carga los puntos existentes en el canvas.

<img width="921" height="67" alt="image" src="https://github.com/user-attachments/assets/dbaede7a-d938-4200-9fdc-aedc9d469638" />
<img width="921" height="544" alt="image" src="https://github.com/user-attachments/assets/0304195d-ff76-47d2-b329-41f4d631d83d" />
<img width="921" height="228" alt="image" src="https://github.com/user-attachments/assets/785fe9d0-eb49-451b-b205-95539056ae81" />

**Dibujo en tiempo real y colaboracion multi-pestana**

Cada clic en el canvas publica el punto al backend por STOMP. El backend persiste el punto y hace broadcast del blueprint completo. Todas las pestanas suscritas al mismo plano reciben la actualizacion y redibujan el canvas.

<img width="921" height="490" alt="image" src="https://github.com/user-attachments/assets/179a19a9-dea3-44b5-8ac6-e408fc5f85f5" />

**Tabla de totales actualizandose en vivo**

La tabla de planos por autor se actualiza automaticamente cada vez que llega un mensaje STOMP, sin necesidad de recargar la pagina.

<img width="921" height="228" alt="image" src="https://github.com/user-attachments/assets/bd93dde1-86aa-4fec-8a52-8992c0e0d057" />

**Crear blueprint**

El boton Crear llama a POST /api/v1/blueprints y muestra un mensaje de confirmacion. La tabla se actualiza inmediatamente con el nuevo plano.

<img width="921" height="822" alt="image" src="https://github.com/user-attachments/assets/8bf6a36d-cfa1-46b7-9e0d-6c8909a4761e" />

**Eliminar blueprint**

El boton Eliminar llama a DELETE /api/v1/blueprints/{author}/{name}, borra el plano de la base de datos y actualiza la tabla.

<img width="921" height="822" alt="image" src="https://github.com/user-attachments/assets/81db34c5-7582-4519-840c-c73eaf85e434" />

**Modo None con guardado manual**

En modo None, los clics dibujan localmente. El boton Guardar (visible solo en este modo) sube los puntos nuevos al backend via PUT /points.

<img width="921" height="810" alt="image" src="https://github.com/user-attachments/assets/f5c60e56-6aae-47f7-8976-9577887a93fd" />

**Persistencia en PostgreSQL**

Los puntos dibujados sobreviven al reinicio del backend porque se guardan en PostgreSQL via JdbcTemplate (la misma capa del Lab 4).

<img width="921" height="118" alt="image" src="https://github.com/user-attachments/assets/60e26907-a253-4627-a096-309f6b910972" />
<img width="921" height="914" alt="image" src="https://github.com/user-attachments/assets/0a9cf05c-858a-4ce2-8ef7-544366fdbc49" />

---

## Aislamiento por plano

Cada plano funciona como un canal independiente. Dibujar en juan/plano-2 no afecta los puntos de juan/plano-1. Esto se garantiza porque el topic de STOMP incluye el autor y el nombre del plano: /topic/blueprints.{author}.{name}.

---

## Persistencia

El backend soporta dos perfiles heredados del Lab 4:

- **Memoria** (perfil por defecto): datos de ejemplo al arrancar, se pierden al reiniciar. Util para desarrollo rapido sin Docker.
- **PostgreSQL** (perfil postgres): persistencia real en base de datos. Requiere Docker Compose. Los puntos dibujados sobreviven reinicios del backend.

---

## Comparativa Socket.IO vs STOMP

| | STOMP (Spring) | Socket.IO (Node) |
|---|---|---|
| Integracion con el CRUD | Directa: mismo proceso, misma capa de servicio | Requiere un servidor aparte y sincronizacion manual del estado |
| Modelo de mensajeria | Pub/Sub por topicos estandar | Eventos nombrados con salas (rooms) |
| Curva de aprendizaje | Requiere entender brokers y destinos STOMP | Mas directo para quien conoce eventos JavaScript |
| Implementado en este lab | Si | No (solo referencia) |

---

## Problemas encontrados durante el desarrollo

- **El front borraba el dibujo con cada punto nuevo:** el repo guia transmite solo el punto recibido, pero el front redibuja todo el canvas desde cero. Se corrigio transmitiendo el blueprint completo en cada broadcast.
- **TypeError: unsubRef.current is not a function:** client.subscribe() de @stomp/stompjs devuelve un objeto con .unsubscribe(), no una funcion invocable directamente. Se corrigio usando unsubRef.current?.unsubscribe?.().
- **Tabla de totales no se actualizaba en vivo:** la tabla solo se recargaba al cambiar de autor. Se corrigio llamando a fetchAuthorTable() dentro del callback de cada mensaje STOMP recibido.
- **Error 405 en DELETE:** el metodo delete() quedo pegado dentro del record NewBlueprintRequest en el controlador. Se reubico correctamente fuera del record.
