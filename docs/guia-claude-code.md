# Conectar Claude Code (o cualquier agente) a active-clone

Cinco pasos, sin ayuda de nadie. Tiempo: dos minutos.

## 1. Creá una clave

1. Entrá a la app y abrí el menú de tu usuario (arriba a la derecha).
2. Elegí **API Keys**.
3. **Crear clave**, ponele un nombre que después reconozcas (por ejemplo `claude-code`).
4. Copiala en ese momento: se muestra una sola vez. Empieza con `wfb_`.

Si la perdés, no se puede recuperar: borrala y creá otra.

## 2. Conectá Claude Code

En la terminal, con la URL de la app (producción o el preview que te pasaron):

```bash
claude mcp add --transport http active-clone https://active-clone.vercel.app/api/mcp \
  --header "Authorization: Bearer wfb_TU_CLAVE"
```

Si preferís un archivo, creá `.mcp.json` en la carpeta del proyecto:

```json
{
  "mcpServers": {
    "active-clone": {
      "type": "http",
      "url": "https://active-clone.vercel.app/api/mcp",
      "headers": { "Authorization": "Bearer wfb_TU_CLAVE" }
    }
  }
}
```

## 3. Comprobá que anda

Abrí Claude Code y pedile algo chico:

> Listá mis workflows de active-clone.

Si contesta con la lista (o dice que no hay ninguno), está conectado.

## 4. Pedile algo de verdad

> Creá un workflow que reciba un SKU y un stock, y guarde los dos en la colección `productos`.

Claude va a usar `workflow_crear`, después `datos_definir_campos` y `datos_guardar`, y te va a devolver el id del workflow. El workflow queda **como borrador**: lo abrís en la app, lo revisás en el canvas y lo activás vos.

Después podés pedirle:

> Corré el workflow con SKU-1 y 10, y contame cómo terminó.

## 5. Si tu cuenta tiene más de una empresa

Agregá el header `X-empresa` con el id o el slug:

```bash
claude mcp add --transport http active-clone https://active-clone.vercel.app/api/mcp \
  --header "Authorization: Bearer wfb_TU_CLAVE" \
  --header "X-empresa: mi-empresa"
```

## Qué puede hacer y qué no

| Puede | No puede |
| --- | --- |
| Listar, leer, crear y editar workflows (quedan como borrador) | Tocar conexiones o credenciales de servicios |
| Borrar un workflow en borrador o pausado (si tiene corridas, avisa cuántas y pide confirmar) | Borrar un workflow activo: se pausa primero en la app |
| Ejecutar workflows sin pasos de pago ni de integración | Ejecutar un workflow con un paso de pago |
| Leer, escribir y borrar registros de Datos | Invitar, quitar o cambiar roles de personas |
| Publicar y leer la página de un workflow | Ver datos de otra empresa |
| Leer el historial y los pasos de cada corrida | Borrar la empresa o cambiar la facturación |

Si un workflow tiene un paso que mueve plata o que habla con un servicio externo, el agente lo arma y lo deja listo, y la corrida la dispara una persona desde la app.

## Si algo falla

| Lo que ves | Qué significa | Qué hacer |
| --- | --- | --- |
| `Falta la API key` o `API key inválida` | La clave no llegó o se revocó | Revisá el header `Authorization: Bearer ...` o creá otra clave |
| `Esa empresa no es de la cuenta` | El header `X-empresa` apunta a una empresa que no es tuya | Sacá el header si tenés una sola, o poné el slug correcto |
| `La cuenta pertenece a varias empresas` | Hay más de una y no dijiste cuál | Mandá `X-empresa` |
| `No ejecuto este workflow: el paso ... puede mover plata` | Tiene un paso de pago | Corrélo desde la app |
| `Datos está apagado en esta instalación` | Falta prender el almacenamiento | Lo prende quien administra la app |
| `El workflow no pasa la validación` | El grafo tiene un problema | El mensaje dice qué nodo y qué le falta |
| `No borro "...": está activo` | Un workflow activo no se borra | Pausalo en `/workflows/<id>` y pedí el borrado otra vez |
| `... tiene N corrida(s) guardada(s)` | Borrar se lleva el historial | Si es lo que querés, repetí con `confirmar: true` |

## Cómo cortar el acceso

**API Keys** → la clave → borrar. La llamada siguiente ya no entra.
