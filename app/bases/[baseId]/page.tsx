"use client";

import { use } from "react";
import { BaseDetalle } from "@/components/base-detalle";

/** Una base: registros, campos y (pronto) configuración. */
export default function BasePage({
  params,
}: {
  params: Promise<{ baseId: string }>;
}) {
  const { baseId } = use(params);
  return <BaseDetalle baseId={baseId} />;
}
