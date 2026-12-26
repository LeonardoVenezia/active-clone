import { NextResponse } from "next/server";
import { SERVER_PLUGIN_TESTS } from "@/lib/server-plugin-tests";
import postgres from "postgres";
import { auth } from "@/lib/auth";
import { getIntegration as getIntegrationFromDb } from "@/lib/db/integrations";
import { runIntegrationSetup } from "@/lib/integration-setup";
import {
  getCredentialMapping,
  getIntegration as getPluginFromRegistry,
} from "@/plugins";

export type TestConnectionResult = {
  status: "success" | "error";
  message: string;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ integrationId: string }> }
) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { integrationId } = await params;

    if (!integrationId) {
      return NextResponse.json(
        { error: "integrationId is required" },
        { status: 400 }
      );
    }

    const integration = await getIntegrationFromDb(
      integrationId,
      session.user.id
    );

    if (!integration) {
      return NextResponse.json(
        { error: "Integration not found" },
        { status: 404 }
      );
    }

    if (integration.type === "database") {
      const result = await testDatabaseConnection(integration.config.url);
      return NextResponse.json(result);
    }

    const plugin = getPluginFromRegistry(integration.type);

    if (!plugin) {
      return NextResponse.json(
        { error: "Invalid integration type" },
        { status: 400 }
      );
    }

    if (!plugin.testConfig) {
      return NextResponse.json(
        { error: "Integration does not support testing" },
        { status: 400 }
      );
    }

    const credentials = getCredentialMapping(plugin, integration.config);

    const serverTest = SERVER_PLUGIN_TESTS[plugin.type];
    const testFn = serverTest ? await serverTest() : await plugin.testConfig.getTestFunction();
    const testResult = await testFn(credentials);

    if (!testResult.success) {
      const result: TestConnectionResult = {
        status: "error",
        message: testResult.error || "Connection failed",
      };
      return NextResponse.json(result);
    }

    // Con la credencial validada se vuelve a registrar el webhook del
    // proveedor: así la URL sigue a este dominio (preview, producción) y el
    // secreto queda al día sin que nadie copie nada a mano.
    const setup = await runIntegrationSetup(integration.type, {
      integrationId: integration.id,
      config: integration.config as Record<string, unknown>,
      origin: new URL(request.url).origin,
    });

    const result: TestConnectionResult =
      setup.registered === false
        ? {
            status: "error",
            message: `La credencial funciona, pero no pudimos registrar el webhook: ${setup.error ?? "error desconocido"}`,
          }
        : {
            status: "success",
            message:
              setup.registered === true
                ? "Connection successful. Webhook registered"
                : "Connection successful",
          };

    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to test connection:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to test connection",
      },
      { status: 500 }
    );
  }
}

async function testDatabaseConnection(
  databaseUrl?: string
): Promise<TestConnectionResult> {
  let connection: postgres.Sql | null = null;

  try {
    if (!databaseUrl) {
      return {
        status: "error",
        message: "Connection failed",
      };
    }

    connection = postgres(databaseUrl, {
      max: 1,
      idle_timeout: 5,
      connect_timeout: 5,
    });

    await connection`SELECT 1`;

    return {
      status: "success",
      message: "Connection successful",
    };
  } catch {
    return {
      status: "error",
      message: "Connection failed",
    };
  } finally {
    if (connection) {
      await connection.end();
    }
  }
}
