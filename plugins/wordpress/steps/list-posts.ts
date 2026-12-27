import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasWordpressCredentials,
  NOT_CONFIGURED_ERROR,
  parsePost,
  wordpressRequest,
  type WpPost,
} from "../api";
import type { WordpressCredentials } from "../credentials";

type ListPostsResult =
  | { success: true; data: { posts: WpPost[]; count: number } }
  | { success: false; error: { message: string } };

export type ListPostsCoreInput = {
  search?: string;
  status?: string;
  perPage?: string;
};
export type ListPostsInput = StepInput &
  ListPostsCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListPostsCoreInput,
  credentials: WordpressCredentials
): Promise<ListPostsResult> {
  if (!hasWordpressCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const perPage = Math.min(Math.max(Number(input.perPage) || 10, 1), 100);

  try {
    const raw = await wordpressRequest(credentials, "GET", "/posts", {
      query: {
        search: input.search ?? "",
        status: input.status ?? "any",
        per_page: perPage,
      },
    });
    const posts = (Array.isArray(raw) ? raw : []).map(parsePost);
    return { success: true, data: { posts, count: posts.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar los posts: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listPostsStep(
  input: ListPostsInput
): Promise<ListPostsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as WordpressCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listPostsStep.maxRetries = 0;

export const _integrationType = "wordpress";
