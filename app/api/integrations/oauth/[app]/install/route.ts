import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  appCredentials,
  authorizeUrl,
  notConfiguredMessage,
  oauthApp,
} from "@/lib/oauth/apps";

/**
 * GET /api/integrations/oauth/{app}/install
 * Sends the signed-in user to the provider's consent screen for one app
 * (gmail, google-sheets, outlook, ...). The app's own OAuth client is used,
 * so the user only authorizes; no client id is typed by them.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ app: string }> }
) {
  const { app: appType } = await params;
  const app = oauthApp(appType);
  if (!app) {
    return NextResponse.json(
      { error: "Integracion desconocida" },
      { status: 404 }
    );
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const client = appCredentials(app.provider);
  if (!client) {
    return NextResponse.json(
      { error: notConfiguredMessage(app.provider) },
      { status: 503 }
    );
  }

  const state = randomBytes(24).toString("hex");
  const redirectUri = new URL(
    `/api/integrations/oauth/${appType}/callback`,
    request.url
  ).toString();

  const url = new URL(authorizeUrl(app.provider));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", client.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", app.scopes.join(" "));
  if (app.provider === "google") {
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    url.searchParams.set("include_granted_scopes", "true");
  } else {
    url.searchParams.set("response_mode", "query");
  }

  const response = NextResponse.redirect(url.toString());
  response.cookies.set(`oauth_state_${appType}`, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: `/api/integrations/oauth/${appType}`,
    maxAge: 600,
  });
  if (new URL(request.url).searchParams.get("popup") === "1") {
    response.cookies.set(`oauth_popup_${appType}`, "1", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: `/api/integrations/oauth/${appType}`,
      maxAge: 600,
    });
  }
  return response;
}
