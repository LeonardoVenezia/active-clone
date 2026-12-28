import { PublicGate } from "@/components/render/public-gate";

/** Un link a una página despublicada o inexistente responde 404, con su pantalla. */
export default function NoEncontrada() {
  return <PublicGate pantalla="no-publicada" />;
}
