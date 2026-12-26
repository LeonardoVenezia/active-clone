/**
 * Paddle.js del lado del navegador. Paddle Billing no tiene una página de
 * checkout propia: la transacción se abre con el overlay de Paddle.js, usando
 * el token público del cliente (no es un secreto: viaja al navegador).
 */
type PaddleCheckoutEvent = { name?: string };

type PaddleApi = {
  Environment: { set: (environment: string) => void };
  Initialize: (options: {
    token: string;
    eventCallback?: (event: PaddleCheckoutEvent) => void;
  }) => void;
  Checkout: { open: (options: { transactionId: string }) => void };
};

type PaddleWindow = Window & { Paddle?: PaddleApi };

const SCRIPT_SRC = "https://cdn.paddle.com/paddle/v2/paddle.js";
let loading: Promise<PaddleApi | null> | null = null;

function clientToken(): string | null {
  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN?.trim();
  return token ? token : null;
}

function environment(): string {
  return process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT === "production"
    ? "production"
    : "sandbox";
}

export function paddleClientConfigured(): boolean {
  return !!clientToken();
}

function paddleGlobal(): PaddleApi | undefined {
  if (typeof window === "undefined") {
    return;
  }
  return (window as PaddleWindow).Paddle;
}

function loadScript(): Promise<PaddleApi | null> {
  if (typeof window === "undefined") {
    return Promise.resolve(null);
  }
  const existing = paddleGlobal();
  if (existing) {
    return Promise.resolve(existing);
  }
  if (loading) {
    return loading;
  }
  loading = new Promise<PaddleApi | null>((resolve) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve(paddleGlobal() ?? null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
  return loading;
}

/** Abre el overlay para una transacción ya creada en el servidor. */
export async function openPaddleCheckout(
  transactionId: string,
  onPaid: () => void
): Promise<boolean> {
  const token = clientToken();
  const paddle = await loadScript();
  if (!(token && paddle)) {
    return false;
  }
  try {
    if (environment() !== "production") {
      paddle.Environment.set("sandbox");
    }
    paddle.Initialize({
      token,
      eventCallback: (event) => {
        if (event?.name === "checkout.completed") {
          onPaid();
        }
      },
    });
    paddle.Checkout.open({ transactionId });
    return true;
  } catch {
    return false;
  }
}
