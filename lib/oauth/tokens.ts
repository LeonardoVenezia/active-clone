import "server-only";

import {
  type DecryptedIntegration,
  getIntegrationById,
  updateIntegration,
} from "@/lib/db/integrations";
import {
  appCredentials,
  type OAuthApp,
  type OAuthProvider,
  oauthApp,
  tokenUrl,
} from "./apps";

const REFRESH_BUFFER_MS = 2 * 60 * 1000;

export type TokenSet = {
  accessToken: string;
  refreshToken?: string;
  expiresAt: string;
  scope?: string;
};

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

async function postToken(
  provider: OAuthProvider,
  body: Record<string, string>
): Promise<TokenResponse> {
  const response = await fetch(tokenUrl(provider), {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await response.json()) as TokenResponse;
  if (!response.ok) {
    throw new Error(
      data.error_description || data.error || `Token HTTP ${response.status}`
    );
  }
  return data;
}

function toTokenSet(data: TokenResponse, previous?: string): TokenSet {
  if (!data.access_token) {
    throw new Error("El proveedor no devolvió access token");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? previous,
    expiresAt: new Date(
      Date.now() + (data.expires_in ?? 3600) * 1000
    ).toISOString(),
    ...(data.scope ? { scope: data.scope } : {}),
  };
}

/** Exchange the authorization code for the first token pair. */
export async function exchangeCode(
  app: OAuthApp,
  code: string,
  redirectUri: string
): Promise<TokenSet> {
  const client = appCredentials(app.provider);
  if (!client) {
    throw new Error("El cliente OAuth no está configurado en el servidor");
  }
  const data = await postToken(app.provider, {
    grant_type: "authorization_code",
    client_id: client.clientId,
    client_secret: client.clientSecret,
    code,
    redirect_uri: redirectUri,
  });
  return toTokenSet(data);
}

/** Renew an expired access token with the stored refresh token. */
export async function refreshAccessToken(
  app: OAuthApp,
  refreshToken: string
): Promise<TokenSet> {
  const client = appCredentials(app.provider);
  if (!client) {
    throw new Error("El cliente OAuth no está configurado en el servidor");
  }
  const data = await postToken(app.provider, {
    grant_type: "refresh_token",
    client_id: client.clientId,
    client_secret: client.clientSecret,
    refresh_token: refreshToken,
  });
  return toTokenSet(data, refreshToken);
}

export type AccountIdentity = { email: string; name?: string; id?: string };

/** Who this token belongs to, for the connection label. */
export async function fetchIdentity(
  app: OAuthApp,
  accessToken: string
): Promise<AccountIdentity> {
  const url =
    app.provider === "google"
      ? "https://www.googleapis.com/oauth2/v3/userinfo"
      : "https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName";
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    return { email: "" };
  }
  const data = (await response.json()) as {
    email?: string;
    name?: string;
    sub?: string;
    id?: string;
    displayName?: string;
    mail?: string;
    userPrincipalName?: string;
  };
  return {
    email: data.email || data.mail || data.userPrincipalName || "",
    name: data.name || data.displayName,
    id: data.sub || data.id,
  };
}

/**
 * Return the connection with a usable access token, renewing it when it is
 * about to expire. A failed refresh returns the stored token so the real API
 * call shows the auth error instead of a silent empty result.
 */
export async function withFreshOAuthToken(
  integration: DecryptedIntegration
): Promise<DecryptedIntegration> {
  const app = oauthApp(integration.type);
  if (!app) {
    return integration;
  }
  const { accessToken, refreshToken, expiresAt } = integration.config as {
    accessToken?: string;
    refreshToken?: string;
    expiresAt?: string;
  };
  if (!refreshToken) {
    return integration;
  }
  if (accessToken && expiresAt) {
    const expiry = Date.parse(expiresAt);
    if (!Number.isNaN(expiry) && expiry - REFRESH_BUFFER_MS > Date.now()) {
      return integration;
    }
  }
  try {
    const token = await refreshAccessToken(app, refreshToken);
    const config = {
      ...integration.config,
      accessToken: token.accessToken,
      refreshToken: token.refreshToken ?? refreshToken,
      expiresAt: token.expiresAt,
    };
    const updated = await updateIntegration(
      integration.id,
      integration.userId,
      {
        config,
      }
    );
    return updated ?? { ...integration, config };
  } catch (error) {
    console.error("[OAuth] Refresh failed:", error);
    return integration;
  }
}

/** Persist a renewed token pair onto the connection row. */
export async function saveTokenSet(
  integrationId: string,
  userId: string,
  token: TokenSet
): Promise<void> {
  const integration = await getIntegrationById(integrationId, userId);
  if (!integration) {
    return;
  }
  await updateIntegration(integrationId, userId, {
    config: {
      ...integration.config,
      accessToken: token.accessToken,
      refreshToken: token.refreshToken ?? integration.config.refreshToken,
      expiresAt: token.expiresAt,
    },
  });
}
