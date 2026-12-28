import type { FieldDef } from "@/lib/datos/fields";

/** La base tal como la devuelve la API: nombre visible, clave interna y proyecto. */
export type BaseResumen = {
  id: string;
  nombre: string;
  clave: string;
  organizationId: string;
  projectId: string | null;
  proyecto: string | null;
};

/** Un registro guardado: la clave y el valor (objeto cuando la base tiene campos). */
export type Registro = {
  key: string;
  value: unknown;
  updatedAt: string;
};

export type RespuestaBase = {
  base: BaseResumen;
  enabled: boolean;
  fields: FieldDef[] | null;
  records: Registro[];
};
