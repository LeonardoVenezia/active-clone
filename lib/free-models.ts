// Providers tried in order; the next one is used only when the previous one errors (429 etc.) or returns nothing.
// Every route must be able to finish a build: MIN_BUILD_MAX_TOKENS is the floor, because a route capped at 500 output tokens answers
// the first call and then truncates the build, which is worse than an error (2026-12-26: the OpenRouter fallbacks were capped at 500).
// The builder chat runs on DeepSeek (Refuseless, deepseek-v4.1-flash-fast) since 2026-12-26 (Leo: "usá deepseek para el chat"): it goes
// FIRST, and the free routes stay behind it as fallback so a DeepSeek outage or a 429 does not leave the user without an answer.
// AI_CHAT_MODEL=free restores the old free-first order without a deploy. OpenRouter models are the verified-free ones from its live
// catalog (price 0). Groq is used only when GROQ_API_KEY is set on the server.
export const MIN_BUILD_MAX_TOKENS = 4096;

export type LlmRoute = {
  name: "gemini" | "openrouter" | "groq" | "refuseless";
  baseURL: string;
  apiKey: string;
  model: string;
  maxTokens: number;
};
// `paid: true` is requested ONLY by the explicit QA selector (ai=ds). Automatic chains on Vercel Preview deployments never include the paid route.
export function llmRoutes(opts: { paid?: boolean } = {}): LlmRoute[] {
  const gemini = process.env.GEMINI_API_KEY;
  const or = process.env.OPENROUTER_API_KEY;
  const groq = process.env.GROQ_API_KEY;
  const refuseless =
    opts.paid || process.env.VERCEL_ENV !== "preview"
      ? process.env.REFUSELESS_API_KEY
      : undefined;
  const deepseek: LlmRoute[] = refuseless
    ? [
        {
          name: "refuseless" as const,
          baseURL: "https://api.refuseless.com/v1",
          apiKey: refuseless,
          model: "deepseek-v4.1-flash-fast",
          maxTokens: 16_384,
        },
      ]
    : [];
  const gm = gemini
    ? [
        {
          name: "gemini" as const,
          baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
          apiKey: gemini,
          model: "gemini-3.5-flash-lite",
          maxTokens: 4096,
        },
      ]
    : [];
  const o = (model: string): LlmRoute[] =>
    or
      ? [
          {
            name: "openrouter",
            baseURL: "https://openrouter.ai/api/v1",
            apiKey: or,
            model,
            maxTokens: MIN_BUILD_MAX_TOKENS,
          },
        ]
      : [];
  const g = (model: string): LlmRoute[] =>
    groq
      ? [
          {
            name: "groq",
            baseURL: "https://api.groq.com/openai/v1",
            apiKey: groq,
            model,
            maxTokens: MIN_BUILD_MAX_TOKENS,
          },
        ]
      : [];
  const free = [
    ...gm,
    ...o("google/gemma-4-31b-it:free"),
    ...g("openai/gpt-oss-120b"),
    ...o("nvidia/nemotron-3-super-120b-a12b:free"),
    ...o("openrouter/free"),
  ];
  const freeFirst =
    (process.env.AI_CHAT_MODEL ?? "").trim().toLowerCase() === "free";
  return freeFirst ? [...free, ...deepseek] : [...deepseek, ...free];
}
