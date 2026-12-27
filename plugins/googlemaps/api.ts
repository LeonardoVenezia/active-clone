// Google Maps Platform: Geocoding y Distance Matrix.
// Auth: API key en el query string. La key tiene que tener habilitadas las dos
// APIs en el proyecto de Google Cloud.
export const GEOCODE_API = "https://maps.googleapis.com/maps/api/geocode/json";
export const DISTANCE_API =
  "https://maps.googleapis.com/maps/api/distancematrix/json";

export const NOT_CONFIGURED_ERROR =
  "Google Maps is not configured. Add the API key in Project Integrations.";

type CredentialsLike = { GOOGLEMAPS_API_KEY?: string };

export function hasGooglemapsCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.GOOGLEMAPS_API_KEY);
}

/** Traduce el status de Google a algo que se entienda en el log del paso. */
export function statusMessage(status: string): string {
  switch (status) {
    case "ZERO_RESULTS":
      return "Google no encontro esa direccion";
    case "OVER_QUERY_LIMIT":
      return "La cuenta de Google Maps se quedo sin cuota";
    case "REQUEST_DENIED":
      return "Google rechazo la API key: revisa que este habilitada la API y sin restriccion de referrer";
    case "INVALID_REQUEST":
      return "La direccion o los parametros no son validos";
    case "OK":
      return "";
    default:
      return status ? `Google respondio ${status}` : "Google no respondio";
  }
}

export type GeocodeResult = {
  formattedAddress: string;
  lat: number | null;
  lng: number | null;
  city: string;
  province: string;
  postalCode: string;
  country: string;
};

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function parseGeocode(raw: unknown): GeocodeResult {
  const payload = asObject(raw) ?? {};
  const results = Array.isArray(payload.results) ? payload.results : [];
  const first = asObject(results[0]);
  const geometry = asObject(first?.geometry);
  const location = asObject(geometry?.location);
  const components = Array.isArray(first?.address_components)
    ? first?.address_components
    : [];
  const pick = (type: string): string => {
    for (const component of components) {
      const item = asObject(component);
      const types = Array.isArray(item?.types) ? item?.types : [];
      if (types.includes(type)) {
        const long = item?.long_name;
        return typeof long === "string" ? long : "";
      }
    }
    return "";
  };
  return {
    formattedAddress:
      typeof first?.formatted_address === "string" ? first.formatted_address : "",
    lat: typeof location?.lat === "number" ? location.lat : null,
    lng: typeof location?.lng === "number" ? location.lng : null,
    city: pick("locality") || pick("administrative_area_level_2"),
    province: pick("administrative_area_level_1"),
    postalCode: pick("postal_code"),
    country: pick("country"),
  };
}

export type DistanceResult = {
  meters: number | null;
  durationSeconds: number | null;
  from: string;
  to: string;
};

export function parseDistance(raw: unknown): DistanceResult {
  const payload = asObject(raw) ?? {};
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  const firstRow = asObject(rows[0]);
  const elements = Array.isArray(firstRow?.elements) ? firstRow?.elements : [];
  const element = asObject(elements[0]);
  const distance = asObject(element?.distance);
  const duration = asObject(element?.duration);
  const origins = Array.isArray(payload.origin_addresses) ? payload.origin_addresses : [];
  const destinations = Array.isArray(payload.destination_addresses)
    ? payload.destination_addresses
    : [];
  return {
    meters: typeof distance?.value === "number" ? distance.value : null,
    durationSeconds: typeof duration?.value === "number" ? duration.value : null,
    from: typeof origins[0] === "string" ? origins[0] : "",
    to: typeof destinations[0] === "string" ? destinations[0] : "",
  };
}

export async function googlemapsGet(
  credentials: CredentialsLike,
  url: string,
  query: Record<string, string | undefined>
): Promise<unknown> {
  const target = new URL(url);
  target.searchParams.set("key", credentials.GOOGLEMAPS_API_KEY ?? "");
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") {
      target.searchParams.set(name, value);
    }
  }
  const response = await fetch(target, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) {
    throw new Error(`Google Maps respondio HTTP ${response.status}`);
  }
  return response.json();
}
