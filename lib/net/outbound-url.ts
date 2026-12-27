// Salidas de red: qué destinos no se permiten nunca.
//
// Un paso que arma la URL con datos del usuario o de una conexión puede terminar
// pegándole a la red interna de la plataforma o a los servicios de metadata del
// cloud, que reparten credenciales del entorno. Esto corta los destinos que no
// tienen ningún uso legítimo: loopback, link-local y metadata.
//
// Los rangos privados quedan permitidos a propósito: Chatwoot y PrestaShop
// self-hosted en una red interna son un caso real. Cerrarlos del todo es una
// decisión de producto (allowlist por conexión), no un default.
//
// El chequeo mira el texto de la URL, sin resolver DNS: un hostname que resuelve
// a una IP bloqueada pasa igual. Para cerrar eso hace falta un proxy de salida.

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

export class BlockedOutboundUrlError extends Error {
  constructor(target: string) {
    super(
      `No se permite salir hacia "${target}": es una dirección interna o de metadata del cloud.`
    );
    this.name = "BlockedOutboundUrlError";
  }
}

function isBlockedIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4) {
    return false;
  }
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b, c, d] = nums;
  if (a === 0) {
    return true; // 0.0.0.0/8
  }
  if (a === 127) {
    return true; // loopback
  }
  if (a === 169 && b === 254) {
    return true; // link-local, incluido 169.254.169.254
  }
  if (a === 100 && b === 100 && c === 100 && d === 200) {
    return true; // metadata de Alibaba
  }
  return false;
}

function isBlockedIpv6(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (clean === "::1" || clean === "::") {
    return true;
  }
  if (clean.startsWith("fe80:")) {
    return true; // link-local
  }
  if (clean === "fd00:ec2::254") {
    return true; // metadata de AWS
  }
  if (clean.startsWith("::ffff:")) {
    // IPv4 mapeada: WHATWG la normaliza a hex (::ffff:7f00:1), así que hay que
    // volver a armarla antes de mirar el rango.
    const rest = clean.slice("::ffff:".length);
    if (rest.includes(".")) {
      return isBlockedIpv4(rest);
    }
    const groups = rest.split(":");
    if (groups.length !== 2) {
      return false;
    }
    const high = Number.parseInt(groups[0], 16);
    const low = Number.parseInt(groups[1], 16);
    if (!(Number.isFinite(high) && Number.isFinite(low))) {
      return false;
    }
    return isBlockedIpv4(
      [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".")
    );
  }
  return false;
}

export function isBlockedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!host) {
    return true;
  }
  if (BLOCKED_HOSTNAMES.has(host)) {
    return true;
  }
  if (host.includes(":")) {
    return isBlockedIpv6(host);
  }
  if (/^[\d.]+$/.test(host)) {
    return isBlockedIpv4(host);
  }
  return false;
}

/**
 * Valida una URL de salida y la devuelve ya parseada. Tira
 * BlockedOutboundUrlError si el esquema no es http/https o el host es interno.
 */
export function assertOutboundUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedOutboundUrlError(raw.slice(0, 80));
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BlockedOutboundUrlError(url.protocol.replace(":", "") || "sin esquema");
  }
  if (isBlockedHost(url.hostname)) {
    throw new BlockedOutboundUrlError(url.hostname);
  }
  return url;
}
