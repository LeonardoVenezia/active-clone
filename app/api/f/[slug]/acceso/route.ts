import { NextResponse } from "next/server";
import {
  claveCorrecta,
  cookieParaPublicacion,
  publicacionPorSlug,
} from "@/lib/recursos/publicacion";

/**
 * La puerta de la clave: comprueba y deja una cookie firmada por 7 días.
 *
 * El límite de intentos es por IP y en memoria: alcanza para una instancia y
 * para frenar el martilleo; con varias instancias cada una lleva su cuenta.
 */
const INTENTOS = new Map<string, { count: number; resetAt: number }>();
const MAX_INTENTOS = 10;
const VENTANA_MS = 10 * 60 * 1000;

function dentroDelLimite(ip: string): boolean {
  const ahora = Date.now();
  const actual = INTENTOS.get(ip);
  if (!actual || actual.resetAt < ahora) {
    INTENTOS.set(ip, { count: 1, resetAt: ahora + VENTANA_MS });
    return true;
  }
  actual.count += 1;
  return actual.count <= MAX_INTENTOS;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "desconocida";
  if (!dentroDelLimite(ip)) {
    return NextResponse.json(
      { error: "Demasiados intentos. Esperá unos minutos y probá de nuevo." },
      { status: 429 }
    );
  }
  const publicacion = await publicacionPorSlug(slug);
  if (!(publicacion && publicacion.access === "clave")) {
    return NextResponse.json(
      { error: "Esta página no pide clave." },
      { status: 404 }
    );
  }
  const body = (await request.json().catch(() => ({}))) as { clave?: unknown };
  const clave = typeof body.clave === "string" ? body.clave.slice(0, 200) : "";
  if (!clave) {
    return NextResponse.json({ error: "Falta la clave." }, { status: 400 });
  }
  if (
    !(
      publicacion.passwordHash && claveCorrecta(clave, publicacion.passwordHash)
    )
  ) {
    return NextResponse.json(
      { error: "La clave no es correcta." },
      { status: 401 }
    );
  }
  const cookie = cookieParaPublicacion(
    publicacion.frontendId,
    publicacion.passwordHash
  );
  const respuesta = NextResponse.json({ ok: true });
  respuesta.cookies.set({
    name: cookie.name,
    value: cookie.value,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: cookie.maxAge,
  });
  return respuesta;
}
