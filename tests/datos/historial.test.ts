// Historial por registro (lib/datos/historial.ts): qué campo cambió, con el
// antes y el después. Nada se guarda si no cambió nada.

import assert from "node:assert/strict";
import test from "node:test";
import {
  cambioAregistrar,
  cambioDeBorrado,
  cambiosEntre,
  etiquetaDeWorkflow,
} from "@/lib/datos/historial";

test("sin cambios no devuelve nada", () => {
  assert.deepEqual(cambiosEntre({ stock: 2 }, { stock: 2 }), []);
});

test("detecta un campo cambiado", () => {
  const cambios = cambiosEntre(
    { stock: 2, estado: "pendiente" },
    { stock: 5, estado: "pendiente" }
  );
  assert.deepEqual(cambios, [{ campo: "stock", antes: 2, despues: 5 }]);
});

test("un campo nuevo aparece con antes en null", () => {
  const cambios = cambiosEntre({ stock: 2 }, { estado: "pagado", stock: 2 });
  assert.deepEqual(cambios, [
    { campo: "estado", antes: null, despues: "pagado" },
  ]);
});

test("un campo que desaparece aparece con despues en null", () => {
  const cambios = cambiosEntre({ estado: "pagado", stock: 2 }, { stock: 2 });
  assert.deepEqual(cambios, [
    { campo: "estado", antes: "pagado", despues: null },
  ]);
});

test("1 y 1.0 cuentan como iguales", () => {
  assert.deepEqual(cambiosEntre({ stock: 1 }, { stock: 1.0 }), []);
});

test("un valor suelto se compara como el campo valor", () => {
  assert.deepEqual(cambiosEntre(5, 6), [
    { campo: "valor", antes: 5, despues: 6 },
  ]);
});

test("un valor suelto igual no genera cambio", () => {
  assert.deepEqual(cambiosEntre("texto", "texto"), []);
});

test("de objeto a valor suelto se ve campo por campo", () => {
  const cambios = cambiosEntre({ stock: 2 }, 2);
  assert.deepEqual(
    cambios.map((c) => c.campo),
    ["stock"]
  );
});

test("crear un registro anota todos sus campos como nuevos", () => {
  const cambio = cambioAregistrar(null, { sku: "A-1", stock: 2 }, false);
  assert.equal(cambio?.accion, "creado");
  assert.deepEqual(
    cambio?.cambios.map((c) => c.campo),
    ["sku", "stock"]
  );
});

test("guardar el mismo valor no anota nada", () => {
  assert.equal(cambioAregistrar({ stock: 2 }, { stock: 2 }, true), null);
});

test("borrar anota lo que tenía el registro", () => {
  const cambio = cambioDeBorrado({ stock: 2, estado: "pagado" });
  assert.equal(cambio.accion, "borrado");
  assert.deepEqual(
    cambio.cambios.map((c) => [c.campo, c.antes, c.despues]),
    [
      ["estado", "pagado", null],
      ["stock", 2, null],
    ]
  );
});

test("un workflow se nombra por su nombre", () => {
  assert.equal(
    etiquetaDeWorkflow("Conciliación diaria", "wf-1"),
    "Workflow: Conciliación diaria"
  );
});

test("sin nombre, el workflow se nombra por su id", () => {
  assert.equal(etiquetaDeWorkflow(null, "wf-1"), "Workflow: wf-1");
});

test("sin nombre ni id queda 'Un workflow'", () => {
  assert.equal(etiquetaDeWorkflow(undefined, undefined), "Un workflow");
});

test("un nombre en blanco no cuenta como nombre", () => {
  assert.equal(etiquetaDeWorkflow("   ", "wf-9"), "Workflow: wf-9");
});
