import {
  enviaRequest,
  hasEnviacomCredentials,
  NOT_CONFIGURED_ERROR,
} from "./api";

export async function testEnviacom(credentials: Record<string, string>) {
  try {
    if (!hasEnviacomCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // Cotizar una ruta minima prueba token y entorno. Si el token es de otro
    // entorno, Envia contesta "Authentication error." y el request lo traduce.
    await enviaRequest(credentials, "/ship/rate/", {
      origin: {
        name: "Test",
        phone: "5511111111",
        street: "Insurgentes Sur",
        number: "1",
        city: "Ciudad de Mexico",
        state: "CX",
        country: "MX",
        postalCode: "03100",
      },
      destination: {
        name: "Test",
        phone: "5511111111",
        street: "Insurgentes Sur",
        number: "2",
        city: "Ciudad de Mexico",
        state: "CX",
        country: "MX",
        postalCode: "03100",
      },
      packages: [
        {
          type: "box",
          content: "test",
          amount: 1,
          declaredValue: 100,
          weight: 1,
          weightUnit: "KG",
          lengthUnit: "CM",
          dimensions: { length: 10, width: 10, height: 10 },
        },
      ],
      shipment: { type: 1, carrier: "dhl" },
    });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
