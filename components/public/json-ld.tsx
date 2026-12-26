/**
 * Emite datos estructurados schema.org. El contenido es estático y se arma en el
 * servidor a partir de constantes del proyecto: no incluye entrada de usuarios.
 */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json">{JSON.stringify(data)}</script>;
}
