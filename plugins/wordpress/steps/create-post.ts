import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasWordpressCredentials,
  NOT_CONFIGURED_ERROR,
  parsePost,
  wordpressRequest,
} from "../api";
import type { WordpressCredentials } from "../credentials";

type CreatePostResult =
  | {
      success: true;
      data: { id: number; title: string; link: string; status: string };
    }
  | { success: false; error: { message: string } };

export type CreatePostCoreInput = {
  title: string;
  content: string;
  status?: string;
  excerpt?: string;
};
export type CreatePostInput = StepInput &
  CreatePostCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreatePostCoreInput,
  credentials: WordpressCredentials
): Promise<CreatePostResult> {
  if (!hasWordpressCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const title = (input.title ?? "").trim();
  if (!title) {
    return { success: false, error: { message: "Falta el titulo del post" } };
  }
  if (!(input.content ?? "").trim()) {
    return { success: false, error: { message: "Falta el contenido del post" } };
  }

  try {
    const created = await wordpressRequest(credentials, "POST", "/posts", {
      body: {
        title,
        content: input.content,
        status: input.status === "publish" ? "publish" : "draft",
        ...(input.excerpt ? { excerpt: input.excerpt } : {}),
      },
    });
    const post = parsePost(created);
    return {
      success: true,
      data: {
        id: post.id,
        title: post.title,
        link: post.link,
        status: post.status,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo crear el post: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function createPostStep(
  input: CreatePostInput
): Promise<CreatePostResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as WordpressCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createPostStep.maxRetries = 0;

export const _integrationType = "wordpress";
