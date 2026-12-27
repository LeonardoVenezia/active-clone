import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { createIntegration } from "@/lib/db/integrations";
import { appCredentials, oauthApp } from "@/lib/oauth/apps";
import { exchangeCode, fetchIdentity } from "@/lib/oauth/tokens";
import { getAllIntegrations } from "@/plugins";

function sameState(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function readCookie(request: Request, name: string): string | undefined {
  return request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

/**
 * GET /api/integrations/oauth/{app}/callback
 * The provider redirects here with ?code=...&state=... after consent. Exchanges
 * the code, reads who authorized, and saves the connection with its tokens.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ app: string }> }
) {
  const { app: appType } = await params;
  const app = oauthApp(appType);
  if (!app) {
    return NextResponse.redirect(new URL("/connections", request.url));
  }

  const redirectWithResult = (result: string) => {
    const url = new URL("/connections", request.url);
    url.searchParams.set(appType, result);
    if (readCookie(request, `oauth_popup_${appType}`) === "1") {
      url.searchParams.set("popup", "1");
      url.searchParams.set("returned", appType);
    }
    const response = NextResponse.redirect(url);
    response.cookies.delete({
      name: `oauth_state_${appType}`,
      path: `/api/integrations/oauth/${appType}`,
    });
    response.cookies.delete({
      name: `oauth_popup_${appType}`,
      path: `/api/integrations/oauth/${appType}`,
    });
    return response;
  };

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (!appCredentials(app.provider)) {
    return redirectWithResult("not-configured");
  }

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieState = readCookie(request, `oauth_state_${appType}`);
  if (url.searchParams.get("error")) {
    return redirectWithResult("denied");
  }
  if (!(code && state && cookieState && sameState(state, cookieState))) {
    return redirectWithResult("invalid-state");
  }

  try {
    const redirectUri = new URL(
      `/api/integrations/oauth/${appType}/callback`,
      request.url
    ).toString();
    const token = await exchangeCode(app, code, redirectUri);
    const identity = await fetchIdentity(app, token.accessToken);
    const plugin = getAllIntegrations().find((item) => item.type === appType);
    if (!plugin) {
      return redirectWithResult("unknown-app");
    }
    const created = await createIntegration(
      session.user.id,
      identity.email ? `${plugin.label} ${identity.email}` : plugin.label,
      plugin.type,
      {
        accessToken: token.accessToken,
        refreshToken: token.refreshToken ?? "",
        expiresAt: token.expiresAt,
        accountEmail: identity.email,
        scope: token.scope ?? app.scopes.join(" "),
      }
    );
    if (created.type === "microsoft") {
      // Sin suscripcion no hay trigger de mail nuevo: se crea al conectar y
      // el cron la renueva despues.
      const { ensureMailSubscription } = await import(
        "@/plugins/microsoft/subscriptions"
      );
      await ensureMailSubscription(created);
    }
    if (created.type === "google") {
      // El push del calendario necesita el canal creado; si el dominio todavia
      // no esta verificado, Google lo rechaza y la conexion igual queda.
      const { ensureCalendarWatch } = await import("@/plugins/google/calendar-watch");
      await ensureCalendarWatch(created);
    }
    return redirectWithResult("connected");
  } catch (error) {
    console.error(`[OAuth ${appType}] Token exchange failed:`, error);
    return redirectWithResult("token-failed");
  }
}
