export type AiGatewayCredentials = {
  AI_GATEWAY_API_KEY?: string;
  /** Optional: lets Generate Text use Gemini with this connection's key instead of the project one. */
  GEMINI_API_KEY?: string;
  /** Optional: lets Generate Text use DeepSeek with this connection's key instead of the project one. */
  DEEPSEEK_API_KEY?: string;
};
