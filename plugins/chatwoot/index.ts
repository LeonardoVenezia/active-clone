import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { ChatwootIcon } from "./icon";

const textField = (
  key: string,
  label: string,
  placeholder: string,
  extra: Record<string, unknown> = {}
) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...extra,
});

const chatwootPlugin: IntegrationPlugin = {
  type: "chatwoot",
  label: "Chatwoot",
  description: "Bandeja de atención omnicanal (nube o self-hosted)",

  icon: ChatwootIcon,

  formFields: [
    {
      id: "baseUrl",
      label: "URL de Chatwoot",
      type: "url",
      placeholder: "https://app.chatwoot.com",
      configKey: "baseUrl",
      envVar: "CHATWOOT_BASE_URL",
      helpText: "app.chatwoot.com para la nube, o la URL de tu instancia self-hosted.",
    },
    {
      id: "apiToken",
      label: "Access token",
      type: "password",
      placeholder: "Token de perfil",
      configKey: "apiToken",
      envVar: "CHATWOOT_API_TOKEN",
      helpText: "En Chatwoot: tu avatar > Profile Settings > Access Token.",
    },
    {
      id: "accountId",
      label: "Account ID",
      type: "text",
      placeholder: "1",
      configKey: "accountId",
      envVar: "CHATWOOT_ACCOUNT_ID",
      helpText: "El número que aparece en /app/accounts/{id}/ de tu panel.",
    },
    {
      id: "webhookSecret",
      label: "Webhook secret",
      type: "password",
      placeholder: "Secreto del webhook",
      configKey: "webhookSecret",
      envVar: "CHATWOOT_WEBHOOK_SECRET",
      helpText: "Se muestra al crear el webhook en Chatwoot; se usa para verificar la firma.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testChatwoot } = await import("./test");
      return testChatwoot;
    },
  },

  triggers: [
    {
      slug: "message-created",
      label: "New Message",
      description: "Entra un mensaje nuevo de un cliente en una conversación.",
      category: "Chatwoot",
      configFields: [],
      outputFields: [
        { field: "conversationId", description: "ID de la conversación (usalo para responder)" },
        { field: "content", description: "Texto del mensaje" },
        { field: "senderName", description: "Nombre del contacto" },
        { field: "senderEmail", description: "Email del contacto" },
      ],
    },
    {
      slug: "conversation-created",
      label: "Conversation Created",
      description: "Se abre una conversación nueva.",
      category: "Chatwoot",
      configFields: [],
      outputFields: [
        { field: "conversationId", description: "ID de la conversación" },
        { field: "senderName", description: "Nombre del contacto" },
      ],
    },
    {
      slug: "conversation-status-changed",
      label: "Conversation Status Changed",
      description: "Cambia el estado de una conversación (abierta, pendiente, resuelta).",
      category: "Chatwoot",
      configFields: [],
      outputFields: [
        { field: "conversationId", description: "ID de la conversación" },
        { field: "status", description: "Estado nuevo" },
      ],
    },
  ],

  actions: [
    {
      slug: "send-message",
      label: "Send Message",
      description: "Manda un mensaje en una conversación de Chatwoot",
      category: "Chatwoot",
      stepFunction: "sendMessageStep",
      stepImportPath: "send-message",
      outputFields: [
        { field: "messageId", description: "ID del mensaje creado" },
        { field: "conversationId", description: "ID de la conversación" },
        { field: "status", description: "Estado del envío" },
      ],
      configFields: [
        textField("conversationId", "ID de la conversación", "{{Trigger.conversationId}}", {
          required: true,
        }),
        {
          key: "content",
          label: "Mensaje",
          type: "template-textarea",
          placeholder: "Hola, recibimos tu consulta",
          example: "Hola, recibimos tu consulta",
          required: true,
          rows: 4,
        },
        {
          key: "private",
          label: "Nota privada",
          type: "select",
          options: [
            { value: "false", label: "No, lo ve el cliente" },
            { value: "true", label: "Sí, nota interna" },
          ],
          defaultValue: "false",
        },
      ],
    },
    {
      slug: "create-contact",
      label: "Create Contact",
      description: "Crea un contacto en una bandeja de Chatwoot",
      category: "Chatwoot",
      stepFunction: "createContactStep",
      stepImportPath: "create-contact",
      outputFields: [{ field: "contactId", description: "ID del contacto" }],
      configFields: [
        textField("inboxId", "ID de la bandeja", "1", { required: true }),
        textField("name", "Nombre", "Ana Pérez", { required: true }),
        textField("email", "Email", "ana@correo.com"),
        textField("phone", "Teléfono", "+51999888777"),
      ],
    },
    {
      slug: "create-conversation",
      label: "Create Conversation",
      description: "Abre una conversación para un contacto existente",
      category: "Chatwoot",
      stepFunction: "createConversationStep",
      stepImportPath: "create-conversation",
      outputFields: [{ field: "conversationId", description: "ID de la conversación creada" }],
      configFields: [
        textField("inboxId", "ID de la bandeja", "1", { required: true }),
        textField("contactId", "ID del contacto", "{{Create Contact.contactId}}", { required: true }),
        textField("sourceId", "source_id", "pedido-1234"),
      ],
    },
    {
      slug: "list-conversations",
      label: "List Conversations",
      description: "Lista conversaciones por estado o bandeja",
      category: "Chatwoot",
      stepFunction: "listConversationsStep",
      stepImportPath: "list-conversations",
      outputFields: [
        { field: "count", description: "Cantidad de conversaciones" },
        { field: "conversations", description: "Conversaciones" },
      ],
      configFields: [
        {
          key: "status",
          label: "Estado",
          type: "select",
          options: [
            { value: "open", label: "open" },
            { value: "pending", label: "pending" },
            { value: "resolved", label: "resolved" },
            { value: "", label: "Todas" },
          ],
          defaultValue: "open",
        },
        textField("inboxId", "ID de la bandeja", "1"),
      ],
    },
  ],
};

registerIntegration(chatwootPlugin);

export default chatwootPlugin;
