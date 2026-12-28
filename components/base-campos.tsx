"use client";

import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import type { Registro } from "@/components/base-tipos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  FIELD_LIMITS,
  type FieldDef,
  type FieldRules,
  type FieldType,
  isValidFieldList,
  nombreDeCampoValido,
  normalizarCampos,
  RULE_LIMITS,
  validateAgainstFields,
  validRules,
} from "@/lib/datos/fields";
import { cn } from "@/lib/utils";

/**
 * Los campos de una base, con sus reglas.
 *
 * Un campo se define con cuatro decisiones: nombre, tipo, reglas y qué pasa si
 * falta. Las reglas se eligen de una lista, no se escriben. Los registros que
 * ya existen nunca se reescriben: la regla nueva vale para el próximo guardado.
 */

const TIPOS: { valor: FieldType; etiqueta: string }[] = [
  { valor: "texto", etiqueta: "Texto" },
  { valor: "numero", etiqueta: "Número" },
  { valor: "booleano", etiqueta: "Sí o no" },
  { valor: "fecha", etiqueta: "Fecha" },
];

const CAMPO_NUEVO: FieldDef = { name: "", type: "texto", required: false };

function etiquetaDeTipo(tipo: FieldType): string {
  return TIPOS.find((t) => t.valor === tipo)?.etiqueta ?? tipo;
}

/** Las reglas de un campo, en palabras, para mostrarlas como chips. */
export function resumenDeReglas(campo: FieldDef): string[] {
  const r = campo.rules ?? {};
  const lineas: string[] = [];
  if (campo.required) {
    lineas.push("Obligatorio");
  }
  if (r.maxLength !== undefined) {
    lineas.push(`Hasta ${r.maxLength} caracteres`);
  }
  if (r.opciones?.length) {
    lineas.push(`Una de: ${r.opciones.join(", ")}`);
  }
  if (r.formato === "email") {
    lineas.push("Correo");
  }
  if (r.formato === "url") {
    lineas.push("Dirección web");
  }
  if (r.min !== undefined && r.max !== undefined) {
    lineas.push(`Entre ${r.min} y ${r.max}`);
  }
  if (r.min !== undefined && r.max === undefined) {
    lineas.push(`Desde ${r.min}`);
  }
  if (r.min === undefined && r.max !== undefined) {
    lineas.push(`Hasta ${r.max}`);
  }
  if (r.entero) {
    lineas.push("Sin decimales");
  }
  return lineas;
}

function opcionesDesdeTexto(texto: string): string[] {
  return texto
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean);
}

/** Cuántos de los registros que se ven dejarían de cumplir las reglas nuevas. */
function registrosQueNoCumplen(
  campos: FieldDef[],
  registros: Registro[]
): number {
  if (!isValidFieldList(campos)) {
    return 0;
  }
  let malos = 0;
  for (const registro of registros) {
    if (!validateAgainstFields(campos, registro.value).ok) {
      malos += 1;
    }
  }
  return malos;
}

function Chip({
  activo,
  children,
  onClick,
}: {
  activo: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={activo}
      className={cn(
        "rounded-full border px-3 py-1 text-sm transition-colors",
        activo
          ? "border-primary bg-primary/10 text-foreground"
          : "border-input text-muted-foreground hover:text-foreground"
      )}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function ReglasNumero({
  rules,
  setRules,
}: {
  rules: FieldRules;
  setRules: (r: FieldRules) => void;
}) {
  const conRango = rules.min !== undefined || rules.max !== undefined;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Chip
          activo={conRango}
          onClick={() =>
            setRules(
              conRango
                ? { ...rules, min: undefined, max: undefined }
                : { ...rules, min: 0, max: 9999 }
            )
          }
        >
          Entre dos valores
        </Chip>
        <Chip
          activo={rules.entero === true}
          onClick={() =>
            setRules({ ...rules, entero: rules.entero ? undefined : true })
          }
        >
          Sin decimales
        </Chip>
      </div>
      {conRango ? (
        <div className="flex items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="regla-min">Mínimo</Label>
            <Input
              id="regla-min"
              onChange={(e) =>
                setRules({
                  ...rules,
                  min:
                    e.target.value === "" ? undefined : Number(e.target.value),
                })
              }
              type="number"
              value={rules.min ?? ""}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="regla-max">Máximo</Label>
            <Input
              id="regla-max"
              onChange={(e) =>
                setRules({
                  ...rules,
                  max:
                    e.target.value === "" ? undefined : Number(e.target.value),
                })
              }
              type="number"
              value={rules.max ?? ""}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ReglasTexto({
  rules,
  setRules,
  opcionesTexto,
  setOpcionesTexto,
}: {
  rules: FieldRules;
  setRules: (r: FieldRules) => void;
  opcionesTexto: string;
  setOpcionesTexto: (v: string) => void;
}) {
  const conLargo = rules.maxLength !== undefined;
  const conOpciones = rules.opciones !== undefined;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Chip
          activo={conLargo}
          onClick={() =>
            setRules(
              conLargo
                ? { ...rules, maxLength: undefined }
                : { ...rules, maxLength: 120 }
            )
          }
        >
          Largo máximo
        </Chip>
        <Chip
          activo={conOpciones}
          onClick={() =>
            setRules(
              conOpciones
                ? { ...rules, opciones: undefined }
                : { ...rules, opciones: [] }
            )
          }
        >
          Elegir de una lista
        </Chip>
        <Chip
          activo={rules.formato === "email"}
          onClick={() =>
            setRules({
              ...rules,
              formato: rules.formato === "email" ? undefined : "email",
            })
          }
        >
          Correo
        </Chip>
        <Chip
          activo={rules.formato === "url"}
          onClick={() =>
            setRules({
              ...rules,
              formato: rules.formato === "url" ? undefined : "url",
            })
          }
        >
          Dirección web
        </Chip>
      </div>
      {conLargo ? (
        <div className="space-y-1">
          <Label htmlFor="regla-largo">Cuántos caracteres como máximo</Label>
          <Input
            id="regla-largo"
            max={RULE_LIMITS.maxLengthTope}
            min={1}
            onChange={(e) =>
              setRules({ ...rules, maxLength: Number(e.target.value) })
            }
            type="number"
            value={rules.maxLength ?? ""}
          />
        </div>
      ) : null}
      {conOpciones ? (
        <div className="space-y-1">
          <Label htmlFor="regla-opciones">
            Las opciones, una por línea (hasta {RULE_LIMITS.maxOpciones})
          </Label>
          <textarea
            className="min-h-20 w-full rounded-md border bg-transparent px-3 py-2 text-sm"
            id="regla-opciones"
            onChange={(e) => {
              setOpcionesTexto(e.target.value);
              setRules({
                ...rules,
                opciones: opcionesDesdeTexto(e.target.value),
              });
            }}
            placeholder={"pendiente\npagado\ncancelado"}
            value={opcionesTexto}
          />
        </div>
      ) : null}
    </div>
  );
}

function CampoDialog({
  campo,
  nombresTomados,
  onCerrar,
  onGuardar,
}: {
  campo: FieldDef;
  nombresTomados: string[];
  onCerrar: () => void;
  onGuardar: (campo: FieldDef) => void;
}) {
  const [nombre, setNombre] = useState(campo.name);
  const [tipo, setTipo] = useState<FieldType>(campo.type);
  const [required, setRequired] = useState(campo.required);
  const [rules, setRules] = useState<FieldRules>(campo.rules ?? {});
  const [opcionesTexto, setOpcionesTexto] = useState(
    (campo.rules?.opciones ?? []).join("\n")
  );
  const [aviso, setAviso] = useState("");

  function guardar() {
    const limpio = nombre.trim();
    if (!nombreDeCampoValido(limpio)) {
      setAviso(
        "El nombre lleva letras, números y _, y empieza con una letra. Por ejemplo: stock."
      );
      return;
    }
    if (nombresTomados.includes(limpio)) {
      setAviso(`Ya hay un campo llamado ${limpio} en esta base.`);
      return;
    }
    const validas = validRules(rules, tipo);
    if (!validas.ok) {
      setAviso(validas.error);
      return;
    }
    onGuardar({ name: limpio, type: tipo, required, rules: validas.rules });
  }

  function cambiarTipo(nuevo: FieldType) {
    setTipo(nuevo);
    setRules({});
    setOpcionesTexto("");
    setAviso("");
  }

  return (
    <Dialog onOpenChange={(abierto) => !abierto && onCerrar()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {campo.name ? `Campo: ${campo.name}` : "Campo nuevo"}
          </DialogTitle>
          <DialogDescription>
            Cuatro decisiones: nombre, tipo, reglas y qué pasa si falta.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="campo-nombre">Nombre</Label>
            <Input
              id="campo-nombre"
              onChange={(e) => setNombre(e.target.value)}
              placeholder="stock"
              value={nombre}
            />
            <p className="text-muted-foreground text-xs">
              Es el nombre que ven los workflows y los frontends.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="campo-tipo">Tipo</Label>
            <select
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
              id="campo-tipo"
              onChange={(e) => cambiarTipo(e.target.value as FieldType)}
              value={tipo}
            >
              {TIPOS.map((t) => (
                <option key={t.valor} value={t.valor}>
                  {t.etiqueta}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label>Reglas</Label>
            {tipo === "numero" ? (
              <ReglasNumero rules={rules} setRules={setRules} />
            ) : null}
            {tipo === "texto" ? (
              <ReglasTexto
                opcionesTexto={opcionesTexto}
                rules={rules}
                setOpcionesTexto={setOpcionesTexto}
                setRules={setRules}
              />
            ) : null}
            {tipo === "booleano" || tipo === "fecha" ? (
              <p className="text-muted-foreground text-xs">
                {tipo === "booleano"
                  ? "Sí o no: se guarda verdadero o falso, sin reglas extra."
                  : "Fecha con día, mes y año (AAAA-MM-DD). Se rechaza una fecha que no existe."}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="campo-si-falta">Si falta</Label>
            <select
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
              id="campo-si-falta"
              onChange={(e) => setRequired(e.target.value === "obligatorio")}
              value={required ? "obligatorio" : "vacio"}
            >
              <option value="vacio">Se guarda vacío</option>
              <option value="obligatorio">
                No se puede guardar sin este dato
              </option>
            </select>
          </div>
          {aviso ? (
            <p className="text-error text-sm" role="alert">
              {aviso}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button onClick={onCerrar} variant="outline">
            Cancelar
          </Button>
          <Button onClick={guardar}>Listo</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Qué cambia respecto de lo guardado, en palabras, antes de confirmar. */
function motivosDeConfirmacion(
  previos: FieldDef[],
  campos: FieldDef[],
  registros: Registro[]
): string[] {
  const motivos: string[] = [];
  const quitados = previos.filter(
    (p) => !campos.some((c) => c.name === p.name)
  );
  for (const q of quitados) {
    motivos.push(
      `Quitás el campo ${q.name}: los registros viejos lo conservan.`
    );
  }
  for (const c of campos) {
    const previo = previos.find((p) => p.name === c.name);
    if (previo && previo.type !== c.type) {
      motivos.push(
        `El campo ${c.name} pasa de ${etiquetaDeTipo(previo.type)} a ${etiquetaDeTipo(c.type)}.`
      );
    }
  }
  const malos = registrosQueNoCumplen(campos, registros);
  if (malos > 0) {
    motivos.push(
      `${malos} de los ${registros.length} registros que se ven no cumplen las reglas nuevas. No se borran: se guardan así hasta que los edites.`
    );
  }
  return motivos;
}

/** El campo que se está editando, o uno nuevo en blanco. */
function campoEnEdicionDe(
  lista: FieldDef[],
  editando: number | "nuevo" | null
): FieldDef | null {
  if (editando === "nuevo") {
    return CAMPO_NUEVO;
  }
  if (typeof editando === "number") {
    return lista[editando] ?? null;
  }
  return null;
}

export function BaseCampos({
  baseId,
  campos,
  registros,
  onGuardado,
}: {
  baseId: string;
  campos: FieldDef[];
  registros: Registro[];
  onGuardado: () => Promise<void> | void;
}) {
  const [lista, setLista] = useState<FieldDef[]>(campos);
  const [editando, setEditando] = useState<number | "nuevo" | null>(null);
  const [confirmando, setConfirmando] = useState<string[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  const cambios = useMemo(
    () => JSON.stringify(lista) !== JSON.stringify(campos),
    [lista, campos]
  );

  function guardarCampo(campo: FieldDef) {
    if (editando === "nuevo") {
      setLista([...lista, campo]);
    } else if (typeof editando === "number") {
      setLista(lista.map((c, i) => (i === editando ? campo : c)));
    }
    setEditando(null);
    setAviso("");
  }

  function quitar(indice: number) {
    setLista(lista.filter((_, i) => i !== indice));
    setAviso("");
  }

  async function guardar() {
    setGuardando(true);
    setError("");
    try {
      const r = await fetch(`/api/bases/${baseId}/campos`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fields: normalizarCampos(lista) }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setConfirmando(null);
        setAviso("Campos guardados. Valen desde el próximo guardado.");
        await onGuardado();
      } else {
        setError(d.error || "No pudimos guardar los campos.");
      }
    } catch {
      setError("No pudimos guardar los campos.");
    }
    setGuardando(false);
  }

  function intentarGuardar() {
    // Sin campos la base acepta cualquier valor: es un caso válido, no un error.
    if (lista.length === 0) {
      setConfirmando([
        "Dejás la base sin campos: desde ahora acepta cualquier valor, como antes de definir campos.",
      ]);
      return;
    }
    const camposLimpios = normalizarCampos(lista);
    if (!isValidFieldList(camposLimpios)) {
      setError(
        "Revisá los campos: cada uno necesita un nombre válido, distinto de los demás."
      );
      return;
    }
    const motivos = motivosDeConfirmacion(
      normalizarCampos(campos),
      camposLimpios,
      registros
    );
    if (motivos.length > 0) {
      setConfirmando(motivos);
      return;
    }
    guardar();
  }

  const nombresTomados = lista.map((c) => c.name);
  const campoEnEdicion = campoEnEdicionDe(lista, editando);
  const cuantos =
    lista.length === 0
      ? "Sin campos definidos: esta base acepta cualquier valor."
      : `${lista.length} ${lista.length === 1 ? "campo" : "campos"}.`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          {cuantos} Las reglas se aplican al guardar, también desde una página
          publicada.
        </p>
        <div className="flex gap-2">
          <Button
            disabled={lista.length >= FIELD_LIMITS.maxFields}
            onClick={() => setEditando("nuevo")}
            variant="outline"
          >
            <Plus className="size-4" /> Agregar campo
          </Button>
          <Button
            disabled={!(cambios || lista.length === 0) || guardando}
            onClick={intentarGuardar}
          >
            {guardando ? "Guardando…" : "Guardar campos"}
          </Button>
        </div>
      </div>

      {error ? (
        <p className="text-error text-sm" role="alert">
          {error}
        </p>
      ) : null}
      {aviso ? <p className="text-muted-foreground text-sm">{aviso}</p> : null}

      {lista.length > 0 ? (
        <ul className="divide-y rounded-lg border">
          {lista.map((campo, indice) => (
            <li
              className="flex flex-wrap items-start justify-between gap-2 px-4 py-3"
              key={`${campo.name}-${indice}`}
            >
              <div className="space-y-1">
                <p className="font-medium text-sm">
                  {campo.name}{" "}
                  <span className="font-normal text-muted-foreground text-xs">
                    {etiquetaDeTipo(campo.type)}
                  </span>
                </p>
                <div className="flex flex-wrap gap-1">
                  {resumenDeReglas(campo).map((regla) => (
                    <Badge key={regla} variant="secondary">
                      {regla}
                    </Badge>
                  ))}
                  {resumenDeReglas(campo).length === 0 ? (
                    <span className="text-muted-foreground text-xs">
                      Sin reglas
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="flex gap-1">
                <Button
                  onClick={() => setEditando(indice)}
                  size="sm"
                  variant="ghost"
                >
                  Editar
                </Button>
                <Button
                  aria-label={`Quitar el campo ${campo.name}`}
                  onClick={() => quitar(indice)}
                  size="icon"
                  variant="ghost"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {campoEnEdicion ? (
        <CampoDialog
          campo={campoEnEdicion}
          key={String(editando)}
          nombresTomados={nombresTomados.filter(
            (n) => n !== campoEnEdicion.name
          )}
          onCerrar={() => setEditando(null)}
          onGuardar={guardarCampo}
        />
      ) : null}

      <Dialog
        onOpenChange={(abierto) => !abierto && setConfirmando(null)}
        open={confirmando !== null}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Esto cambia lo que ya existe</DialogTitle>
            <DialogDescription>
              Confirmá para guardar. Nada se borra: los registros viejos quedan
              como están.
            </DialogDescription>
          </DialogHeader>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {(confirmando ?? []).map((motivo) => (
              <li key={motivo}>{motivo}</li>
            ))}
          </ul>
          <DialogFooter>
            <Button onClick={() => setConfirmando(null)} variant="outline">
              Volver
            </Button>
            <Button disabled={guardando} onClick={guardar}>
              {guardando ? "Guardando…" : "Guardar igual"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
