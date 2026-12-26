import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGateway, generateText } from "ai";

export async function testAiGateway(credentials: Record<string, string>) {
  const gatewayKey = credentials.AI_GATEWAY_API_KEY;
  const geminiKey = credentials.GEMINI_API_KEY || process.env.GEMINI_API_KEY;

  if (!(gatewayKey || geminiKey)) {
    return {
      success: false,
      error: "AI_GATEWAY_API_KEY is required",
    };
  }

  try {
    if (gatewayKey) {
      const gateway = createGateway({ apiKey: gatewayKey });
      await generateText({
        model: gateway("openai/gpt-4o-mini"),
        prompt: "Say 'test' if you can read this.",
      });
      return { success: true };
    }

    // Sin AI Gateway, la conexión sirve igual si la clave de Gemini responde.
    const google = createGoogleGenerativeAI({ apiKey: geminiKey });
    await generateText({
      model: google("gemini-3.5-flash-lite"),
      prompt: "Say 'test' if you can read this.",
    });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
