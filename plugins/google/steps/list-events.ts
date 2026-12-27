import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { calendarFetch, calendarIdOf, NOT_CONNECTED_ERROR } from "../calendar-api";
import type { GoogleCredentials } from "../credentials";

type EventSummary = {
  id: string;
  summary: string;
  start: string;
  end: string;
  location: string;
  attendees: string[];
  link: string;
};

type ListEventsResult =
  | { success: true; data: { events: EventSummary[]; count: number } }
  | { success: false; error: { message: string } };

export type ListEventsCoreInput = {
  calendarId?: string;
  timeMin?: string;
  timeMax?: string;
  query?: string;
  limit?: string | number;
};

export type ListEventsInput = StepInput &
  ListEventsCoreInput & { integrationId?: string };

type EventTime = { dateTime?: string; date?: string };

async function stepHandler(
  input: ListEventsCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<ListEventsResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  const limit = Math.min(Math.max(Number(input.limit ?? 10) || 10, 1), 100);
  const params = new URLSearchParams({
    maxResults: String(limit),
    singleEvents: "true",
    orderBy: "startTime",
  });
  if (input.timeMin) {
    params.set("timeMin", input.timeMin);
  }
  if (input.timeMax) {
    params.set("timeMax", input.timeMax);
  }
  if (input.query) {
    params.set("q", input.query);
  }

  const result = await calendarFetch(
    integrationId,
    credentials,
    `/calendars/${calendarIdOf(input.calendarId)}/events?${params.toString()}`
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as {
    items?: {
      id?: string;
      summary?: string;
      start?: EventTime;
      end?: EventTime;
      location?: string;
      htmlLink?: string;
      attendees?: { email?: string }[];
    }[];
  };
  const events = (data.items ?? []).map((event) => ({
    id: event.id ?? "",
    summary: event.summary ?? "(sin titulo)",
    start: event.start?.dateTime ?? event.start?.date ?? "",
    end: event.end?.dateTime ?? event.end?.date ?? "",
    location: event.location ?? "",
    attendees: (event.attendees ?? []).map((a) => a.email ?? "").filter(Boolean),
    link: event.htmlLink ?? "",
  }));
  return { success: true, data: { events, count: events.length } };
}

export async function listEventsStep(
  input: ListEventsInput
): Promise<ListEventsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
listEventsStep.maxRetries = 0;

export const _integrationType = "google";
