import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MicrosoftCredentials } from "../credentials";
import { graphFetch, NOT_CONNECTED_ERROR } from "../graph-api";

type EventSummary = {
  id: string;
  subject: string;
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
  start: string;
  end: string;
  limit?: string | number;
};

export type ListEventsInput = StepInput &
  ListEventsCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListEventsCoreInput,
  credentials: MicrosoftCredentials,
  integrationId?: string
): Promise<ListEventsResult> {
  if (!credentials.MICROSOFT_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  if (!(input.start && input.end)) {
    return { success: false, error: { message: "Faltan las fechas desde y hasta" } };
  }
  const limit = Math.min(Math.max(Number(input.limit ?? 10) || 10, 1), 100);
  const params = new URLSearchParams({
    startDateTime: input.start,
    endDateTime: input.end,
    $top: String(limit),
    $select: "id,subject,start,end,location,attendees,webLink",
    $orderby: "start/dateTime",
  });

  const result = await graphFetch(
    integrationId,
    credentials,
    `/me/calendarView?${params.toString()}`
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as {
    value?: {
      id?: string;
      subject?: string;
      start?: { dateTime?: string };
      end?: { dateTime?: string };
      location?: { displayName?: string };
      webLink?: string;
      attendees?: { emailAddress?: { address?: string } }[];
    }[];
  };
  const events = (data.value ?? []).map((event) => ({
    id: event.id ?? "",
    subject: event.subject ?? "(sin titulo)",
    start: event.start?.dateTime ?? "",
    end: event.end?.dateTime ?? "",
    location: event.location?.displayName ?? "",
    attendees: (event.attendees ?? [])
      .map((a) => a.emailAddress?.address ?? "")
      .filter(Boolean),
    link: event.webLink ?? "",
  }));
  return { success: true, data: { events, count: events.length } };
}

export async function listEventsStep(
  input: ListEventsInput
): Promise<ListEventsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MicrosoftCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
listEventsStep.maxRetries = 0;

export const _integrationType = "microsoft";
