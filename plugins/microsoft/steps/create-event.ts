import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MicrosoftCredentials } from "../credentials";
import { graphFetch, NOT_CONNECTED_ERROR, recipients } from "../graph-api";

type CreateEventResult =
  | { success: true; data: { id: string; link: string; start: string } }
  | { success: false; error: { message: string } };

export type CreateEventCoreInput = {
  subject: string;
  start: string;
  end: string;
  timeZone?: string;
  description?: string;
  location?: string;
  attendees?: string;
};

export type CreateEventInput = StepInput &
  CreateEventCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreateEventCoreInput,
  credentials: MicrosoftCredentials,
  integrationId?: string
): Promise<CreateEventResult> {
  if (!credentials.MICROSOFT_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  if (!(input.subject && input.start && input.end)) {
    return { success: false, error: { message: "Faltan titulo, inicio o fin" } };
  }
  const timeZone = input.timeZone || "UTC";

  const result = await graphFetch(integrationId, credentials, "/me/events", {
    method: "POST",
    body: {
      subject: input.subject,
      start: { dateTime: input.start, timeZone },
      end: { dateTime: input.end, timeZone },
      ...(input.description
        ? { body: { contentType: "Text", content: input.description } }
        : {}),
      ...(input.location ? { location: { displayName: input.location } } : {}),
      ...(input.attendees
        ? {
            attendees: recipients(input.attendees).map((item) => ({
              emailAddress: item.emailAddress,
              type: "required",
            })),
          }
        : {}),
    },
  });
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as {
    id?: string;
    webLink?: string;
    start?: { dateTime?: string };
  };
  return {
    success: true,
    data: {
      id: data.id ?? "",
      link: data.webLink ?? "",
      start: data.start?.dateTime ?? input.start,
    },
  };
}

export async function createEventStep(
  input: CreateEventInput
): Promise<CreateEventResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MicrosoftCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
createEventStep.maxRetries = 0;

export const _integrationType = "microsoft";
