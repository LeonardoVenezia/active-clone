import assert from "node:assert/strict";
import test from "node:test";
import { type Skeleton, skeletonErrors } from "../../lib/agent/skeleton.ts";
import { branchLandingErrors } from "../../lib/agent/skeleton-landing.ts";

const ctx = { apps: new Set(["gmail", "slack", "sheets"]) };

const branch = (on: string, elseBlocks: unknown[] = []) => ({
  id: "r1",
  kind: "branch",
  on,
  // biome-ignore lint/suspicious/noThenProperty: "then" es la clave de la rama en el esqueleto, no una promesa
  then: [{ id: "s1", kind: "step", does: "aviso por Slack", app: "slack" }],
  else: elseBlocks,
});

const skeleton = (blocks: unknown[]): Skeleton =>
  ({
    name: "Aviso",
    trigger: { kind: "event", what: "llega un mail" },
    blocks,
  }) as Skeleton;

test("una rama con su si no es válida y se declara una sola vez", () => {
  const sk = skeleton([
    { id: "s0", kind: "step", does: "leo el mail", app: "gmail" },
    branch("el mail es urgente", [
      {
        id: "s2",
        kind: "step",
        does: "lo guardo en la planilla",
        app: "sheets",
      },
    ]),
  ]);
  assert.deepEqual(skeletonErrors(sk, ctx), []);
});

test("dos ramas que deciden lo mismo no pasan: es una sola Condition", () => {
  const sk = skeleton([
    { id: "s0", kind: "step", does: "leo el mail", app: "gmail" },
    branch("el mail es urgente"),
    {
      ...branch("el mail es urgente"),
      id: "r2",
      // biome-ignore lint/suspicious/noThenProperty: "then" es la clave de la rama en el esqueleto, no una promesa
      then: [{ id: "s9", kind: "step", does: "aviso por Slack", app: "slack" }],
    },
  ]);
  const errs = skeletonErrors(sk, ctx);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /deciden lo mismo/);
  assert.match(errs[0], /una sola rama/);
});

test("una sola Condition con las dos aristas aterriza la rama con si no", () => {
  const sk = skeleton([
    { id: "s0", kind: "step", does: "leo el mail", app: "gmail" },
    branch("el mail es urgente", [
      { id: "s2", kind: "step", does: "lo guardo", app: "sheets" },
    ]),
  ]);
  const nodes = [
    { id: "c1", type: "condition", data: { label: "¿Es urgente?" } },
    { id: "n1", type: "action" },
    { id: "n2", type: "action" },
  ];
  const edges = [
    { source: "c1", target: "n1", sourceHandle: "true" },
    { source: "c1", target: "n2", sourceHandle: "false" },
  ];
  assert.deepEqual(branchLandingErrors(sk, nodes, edges), []);
});

test("dos Conditions para la misma decisión no aterrizan", () => {
  const sk = skeleton([
    { id: "s0", kind: "step", does: "leo el mail", app: "gmail" },
    branch("el mail es urgente", [
      { id: "s2", kind: "step", does: "lo guardo", app: "sheets" },
    ]),
  ]);
  const nodes = [
    { id: "c1", type: "condition", data: { label: "¿Es urgente?" } },
    { id: "c2", type: "condition", data: { label: "¿No es urgente?" } },
    { id: "n1", type: "action" },
    { id: "n2", type: "action" },
  ];
  const edges = [
    { source: "c1", target: "n1", sourceHandle: "true" },
    { source: "c2", target: "n2", sourceHandle: "true" },
  ];
  const errs = branchLandingErrors(sk, nodes, edges);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /dos Conditions/);
});

test("una Condition con una sola arista cuando la rama pide si no", () => {
  const sk = skeleton([
    { id: "s0", kind: "step", does: "leo el mail", app: "gmail" },
    branch("el mail es urgente", [
      { id: "s2", kind: "step", does: "lo guardo", app: "sheets" },
    ]),
  ]);
  const nodes = [
    { id: "c1", type: "condition", data: { label: "¿Es urgente?" } },
  ];
  const edges = [{ source: "c1", target: "n1", sourceHandle: "true" }];
  const errs = branchLandingErrors(sk, nodes, edges);
  assert.equal(errs.length, 1);
  assert.match(errs[0], /una sola salida/);
});

test("sin rama con si no, nada se exige", () => {
  const sk = skeleton([
    { id: "s0", kind: "step", does: "leo el mail", app: "gmail" },
    branch("el mail es urgente"),
  ]);
  assert.deepEqual(branchLandingErrors(sk, [], []), []);
});

test("un flujo viejo sin esqueleto no cambia de comportamiento", () => {
  const nodes = [{ id: "c1", type: "condition" }];
  const edges = [{ source: "c1", target: "n1" }];
  assert.deepEqual(branchLandingErrors(undefined, nodes, edges), []);
});
