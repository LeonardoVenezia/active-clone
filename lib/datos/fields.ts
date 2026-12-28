/**
 * Optional per-collection fields for Datos (pure logic, no server-only).
 * A collection WITHOUT fields behaves exactly as before (any JSON value).
 * A collection WITH fields only accepts objects that match them on save.
 * Records saved earlier are never rewritten or re-checked.
 */
export type FieldType = "texto" | "numero" | "booleano" | "fecha";

/**
 * Reglas simples de un campo, todas opcionales. Un campo sin reglas se valida
 * como siempre: sólo el tipo y si es obligatorio.
 */
export type FieldRules = {
  /** texto: largo máximo. */
  maxLength?: number;
  /** numero: mínimo y máximo aceptados. */
  min?: number;
  max?: number;
  /** numero: sin decimales. */
  entero?: boolean;
  /** texto: lista cerrada de valores. */
  opciones?: string[];
  /** texto: formato esperado. */
  formato?: "email" | "url";
};

export type FieldDef = {
  name: string;
  type: FieldType;
  required: boolean;
  rules?: FieldRules;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const URL_RE = /^https?:\/\/\S+$/i;

export const RULE_LIMITS = {
  maxOpciones: 20,
  maxOpcionLength: 40,
  maxLengthTope: 1000,
} as const;

export const FIELD_LIMITS = { maxFields: 20, maxTextLength: 1000 } as const;
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const TYPES: FieldType[] = ["texto", "numero", "booleano", "fecha"];

/**
 * Deja los campos en la forma exacta que se guarda: `required` siempre booleano
 * y las reglas sin claves vacías. Sin esto, un campo con `required` indefinido
 * viaja sin la clave y el servidor no puede saber qué quiso decir.
 */
export function normalizarCampos(campos: FieldDef[]): FieldDef[] {
  return campos.map((c) => {
    const rules = c.rules ? sinVacios(c.rules) : undefined;
    return {
      name: c.name.trim(),
      type: c.type,
      required: c.required === true,
      ...(rules && Object.keys(rules).length > 0 ? { rules } : {}),
    };
  });
}

function sinVacios(rules: FieldRules): FieldRules {
  const out: FieldRules = {};
  if (rules.maxLength !== undefined) {
    out.maxLength = rules.maxLength;
  }
  if (rules.min !== undefined) {
    out.min = rules.min;
  }
  if (rules.max !== undefined) {
    out.max = rules.max;
  }
  if (rules.entero !== undefined) {
    out.entero = rules.entero;
  }
  if (rules.opciones !== undefined) {
    out.opciones = rules.opciones;
  }
  if (rules.formato !== undefined) {
    out.formato = rules.formato;
  }
  return out;
}

/** Si el nombre de un campo es aceptable (mismo criterio que al definir campos). */
export function nombreDeCampoValido(name: string): boolean {
  return NAME_RE.test(name);
}

/** "nombre:tipo" or "nombre:tipo:obligatorio", one per line or separated by commas. */
export function parseFieldSpec(
  spec: unknown
): { ok: true; fields: FieldDef[] } | { ok: false; error: string } {
  if (typeof spec !== "string" || spec.trim() === "") {
    return {
      ok: false,
      error: "Escribí al menos un campo, por ejemplo: nombre:texto",
    };
  }
  const parts = spec
    .split(SPLIT_RE)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length > FIELD_LIMITS.maxFields) {
    return { ok: false, error: `Máximo ${FIELD_LIMITS.maxFields} campos.` };
  }
  const fields: FieldDef[] = [];
  for (const p of parts) {
    const [name, type, flag, ...rest] = p.split(":").map((s) => s.trim());
    if (!(name && NAME_RE.test(name))) {
      return {
        ok: false,
        error: `Nombre de campo inválido: "${p.slice(0, 40)}". Usá letras, números y _, empezando con letra.`,
      };
    }
    if (!TYPES.includes(type as FieldType)) {
      return {
        ok: false,
        error: `Tipo inválido en "${name}". Tipos: texto, numero, booleano, fecha.`,
      };
    }
    if (rest.length || (flag !== undefined && flag !== "obligatorio")) {
      return {
        ok: false,
        error: `Formato inválido en "${name}". Usá nombre:tipo o nombre:tipo:obligatorio.`,
      };
    }
    if (fields.some((f) => f.name === name)) {
      return { ok: false, error: `Campo repetido: ${name}.` };
    }
    fields.push({
      name,
      type: type as FieldType,
      required: flag === "obligatorio",
    });
  }
  return { ok: true, fields };
}

function numeroFinito(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function leerReglasNumero(
  r: Record<string, unknown>,
  type: FieldType,
  out: FieldRules
): { ok: true } | { ok: false; error: string } {
  for (const clave of ["min", "max"] as const) {
    if (r[clave] === undefined) {
      continue;
    }
    if (type !== "numero" || !numeroFinito(r[clave])) {
      return { ok: false, error: `${clave} es sólo para números.` };
    }
    out[clave] = r[clave];
  }
  if (out.min !== undefined && out.max !== undefined && out.min > out.max) {
    return { ok: false, error: "El mínimo no puede ser mayor que el máximo." };
  }
  if (r.entero !== undefined) {
    if (type !== "numero" || typeof r.entero !== "boolean") {
      return {
        ok: false,
        error: "entero es sólo para números y es verdadero o falso.",
      };
    }
    out.entero = r.entero;
  }
  return { ok: true };
}

function leerReglasTexto(
  r: Record<string, unknown>,
  type: FieldType,
  out: FieldRules
): { ok: true } | { ok: false; error: string } {
  if (r.maxLength !== undefined) {
    if (
      type !== "texto" ||
      !numeroFinito(r.maxLength) ||
      r.maxLength < 1 ||
      r.maxLength > RULE_LIMITS.maxLengthTope
    ) {
      return {
        ok: false,
        error: `maxLength es sólo para texto, entre 1 y ${RULE_LIMITS.maxLengthTope}.`,
      };
    }
    out.maxLength = r.maxLength;
  }
  if (r.opciones !== undefined) {
    const opciones = leerOpciones(r.opciones, type);
    if (!opciones.ok) {
      return opciones;
    }
    out.opciones = opciones.opciones;
  }
  if (r.formato !== undefined) {
    if (type !== "texto" || (r.formato !== "email" && r.formato !== "url")) {
      return {
        ok: false,
        error: "formato es sólo para texto y vale email o url.",
      };
    }
    out.formato = r.formato;
  }
  return { ok: true };
}

function leerOpciones(
  valor: unknown,
  type: FieldType
): { ok: true; opciones: string[] } | { ok: false; error: string } {
  if (type !== "texto" || !Array.isArray(valor) || valor.length === 0) {
    return {
      ok: false,
      error: "opciones es sólo para texto y necesita al menos un valor.",
    };
  }
  if (valor.length > RULE_LIMITS.maxOpciones) {
    return { ok: false, error: `Máximo ${RULE_LIMITS.maxOpciones} opciones.` };
  }
  const opciones: string[] = [];
  for (const o of valor) {
    if (
      typeof o !== "string" ||
      !o.trim() ||
      o.length > RULE_LIMITS.maxOpcionLength
    ) {
      return {
        ok: false,
        error: `Cada opción es texto de hasta ${RULE_LIMITS.maxOpcionLength} caracteres.`,
      };
    }
    if (!opciones.includes(o.trim())) {
      opciones.push(o.trim());
    }
  }
  return { ok: true, opciones };
}

/** Las reglas declaradas, si son válidas y coherentes con el tipo del campo. */
export function validRules(
  rules: unknown,
  type: FieldType
): { ok: true; rules?: FieldRules } | { ok: false; error: string } {
  if (rules === undefined || rules === null) {
    return { ok: true };
  }
  if (typeof rules !== "object" || Array.isArray(rules)) {
    return { ok: false, error: "Las reglas tienen que ser un objeto." };
  }
  const r = rules as Record<string, unknown>;
  const out: FieldRules = {};
  const numero = leerReglasNumero(r, type, out);
  if (!numero.ok) {
    return numero;
  }
  const texto = leerReglasTexto(r, type, out);
  if (!texto.ok) {
    return texto;
  }
  return { ok: true, rules: Object.keys(out).length > 0 ? out : undefined };
}

export function isValidFieldList(v: unknown): v is FieldDef[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.length <= FIELD_LIMITS.maxFields &&
    v.every(
      (f) =>
        f &&
        typeof f.name === "string" &&
        NAME_RE.test(f.name) &&
        TYPES.includes(f.type) &&
        typeof f.required === "boolean" &&
        validRules(f.rules, f.type).ok
    )
  );
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SPLIT_RE = /[\n,]+/;

function validDate(s: string): boolean {
  if (!DATE_RE.test(s)) {
    return false;
  }
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

type Valor = { ok: true; valor: unknown } | { ok: false; error: string };

function valorTexto(f: FieldDef, v: unknown): Valor {
  const tope = f.rules?.maxLength ?? FIELD_LIMITS.maxTextLength;
  if (typeof v !== "string" || v.length > tope) {
    return {
      ok: false,
      error: `"${f.name}" debe ser texto de hasta ${tope} caracteres.`,
    };
  }
  if (f.rules?.opciones && !f.rules.opciones.includes(v)) {
    return {
      ok: false,
      error: `"${f.name}" tiene que ser una de: ${f.rules.opciones.join(", ")}.`,
    };
  }
  if (f.rules?.formato === "email" && !EMAIL_RE.test(v)) {
    return { ok: false, error: `"${f.name}" tiene que ser un correo.` };
  }
  if (f.rules?.formato === "url" && !URL_RE.test(v)) {
    return {
      ok: false,
      error: `"${f.name}" tiene que ser una dirección que empiece con http:// o https://.`,
    };
  }
  return { ok: true, valor: v };
}

function aNumero(v: unknown): number {
  if (typeof v === "number") {
    return v;
  }
  if (typeof v === "string" && v.trim() !== "") {
    return Number(v);
  }
  return Number.NaN;
}

function valorNumero(f: FieldDef, v: unknown): Valor {
  const n = aNumero(v);
  if (!Number.isFinite(n)) {
    return { ok: false, error: `"${f.name}" debe ser un número.` };
  }
  if (f.rules?.entero && !Number.isInteger(n)) {
    return { ok: false, error: `"${f.name}" no admite decimales.` };
  }
  if (f.rules?.min !== undefined && n < f.rules.min) {
    return {
      ok: false,
      error: `"${f.name}" no puede ser menor que ${f.rules.min}.`,
    };
  }
  if (f.rules?.max !== undefined && n > f.rules.max) {
    return {
      ok: false,
      error: `"${f.name}" no puede ser mayor que ${f.rules.max}.`,
    };
  }
  return { ok: true, valor: n };
}

function valorBooleano(f: FieldDef, v: unknown): Valor {
  if (v === true || v === "true") {
    return { ok: true, valor: true };
  }
  if (v === false || v === "false") {
    return { ok: true, valor: false };
  }
  return { ok: false, error: `"${f.name}" debe ser verdadero o falso.` };
}

function valorFecha(f: FieldDef, v: unknown): Valor {
  if (typeof v !== "string" || !validDate(v)) {
    return {
      ok: false,
      error: `"${f.name}" debe ser una fecha AAAA-MM-DD válida.`,
    };
  }
  return { ok: true, valor: v };
}

function valorDeCampo(f: FieldDef, v: unknown): Valor {
  if (f.type === "texto") {
    return valorTexto(f, v);
  }
  if (f.type === "numero") {
    return valorNumero(f, v);
  }
  if (f.type === "booleano") {
    return valorBooleano(f, v);
  }
  return valorFecha(f, v);
}

/** Validate (and normalize) a value against fields. Unknown fields are rejected. */
export function validateAgainstFields(
  fields: FieldDef[],
  value: unknown
): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {
      ok: false,
      error:
        "Esta colección tiene campos definidos: el valor debe ser un objeto con esos campos.",
    };
  }
  const input = value as Record<string, unknown>;
  const desconocido = Object.keys(input).find(
    (k) => !fields.some((f) => f.name === k)
  );
  if (desconocido !== undefined) {
    return {
      ok: false,
      error: `El campo "${desconocido.slice(0, 40)}" no existe en esta colección.`,
    };
  }
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = input[f.name];
    if (v === undefined || v === null || v === "") {
      if (f.required) {
        return { ok: false, error: `Falta el campo obligatorio "${f.name}".` };
      }
      continue;
    }
    const r = valorDeCampo(f, v);
    if (!r.ok) {
      return r;
    }
    out[f.name] = r.valor;
  }
  return { ok: true, value: out };
}
