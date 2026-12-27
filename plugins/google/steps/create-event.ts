import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  calendarFetch,
  calendarIdOf,
  NOT_CONNECTED_ERROR,
  toEventTime,
} from "../calendar-api";
import type { GoogleCredentials } from "../credentials";

type CreateEventResult =
  | { success: true; data: { id: string; link: string; start: string } }
  | { success: false; error: { message: string } };

export type CreateEventCoreInput = {
  calendarId?: string;
  summary: string;
  start: string;
  end: string;
  description?: string;
  location?: string;
  attendees?: string;
  timeZone?: string;
};

export type CreateEventInput = StepInput &
  CreateEventCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreateEventCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<CreateEventResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  if (!(input.summary && input.start && input.end)) {
    return {
      success: false,
      error: { message: "Faltan titulo, inicio o fin del evento" },
    };
  }

  const emails = (input.attendees ?? "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);

  const result = await calendarFetch(
    integrationId,
    credentials,
    `/calendars/${calendarIdOf(input.calendarId)}/events`,
    {
      method: "POST",
      body: {
        summary: input.summary,
        ...(input.description ? { description: input.description } : {}),
        ...(input.location ? { location: input.location } : {}),
        start: toEventTime(input.start, input.timeZone),
        end: toEventTime(input.end, input.timeZone),
        ...(emails.length ? { attendees: emails.map((email) => ({ email })) } : {}),
      },
    }
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as {
    id?: string;
    htmlLink?: string;
    start?: { dateTime?: string; date?: string };
  };
  return {
    success: true,
    data: {
      id: data.id ?? "",
      link: data.htmlLink ?? "",
      start: data.start?.dateTime ?? data.start?.date ?? input.start,
    },
  };
}

export async function createEventStep(
  input: CreateEventInput
): Promise<CreateEventResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
createEventStep.maxRetries = 0;

export const _integrationType = "google";
