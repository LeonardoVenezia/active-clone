import { NOT_CONFIGURED_ERROR, telegramFetch } from "./api";

type TelegramMe = {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  username?: string;
};

export async function testTelegram(credentials: Record<string, string>) {
  const token = credentials.TELEGRAM_BOT_TOKEN;

  if (!token) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  // getMe valida el token sin enviar nada ni tocar el webhook del bot.
  const me = await telegramFetch<TelegramMe>(token, "getMe");
  if (!me.ok) {
    return { success: false, error: me.error };
  }
  if (me.data?.is_bot === false) {
    return {
      success: false,
      error: "Ese token no es de un bot de Telegram.",
    };
  }
  return { success: true };
}
