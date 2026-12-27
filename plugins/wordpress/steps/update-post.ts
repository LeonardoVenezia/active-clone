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

type UpdatePostResult =
  | { success: true; data: { id: number; title: string; link: string; status: string } }
  | { success: false; error: { message: string } };

export type UpdatePostCoreInput = {
  postId: string;
  title?: string;
  content?: string;
  status?: string;
};
export type UpdatePostInput = StepInput &
  UpdatePostCoreInput & { integrationId?: string };

async function stepHandler(
  input: UpdatePostCoreInput,
  credentials: WordpressCredentials
): Promise<UpdatePostResult> {
  if (!hasWordpressCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const postId = Number(input.postId);
  if (!Number.isInteger(postId) || postId <= 0) {
    return { success: false, error: { message: "El ID del post tiene que ser un numero" } };
  }

  const body: Record<string, unknown> = {};
  if ((input.title ?? "").trim()) {
    body.title = input.title;
  }
  if ((input.content ?? "").trim()) {
    body.content = input.content;
  }
  if (input.status === "publish" || input.status === "draft" || input.status === "private") {
    body.status = input.status;
  }
  if (!Object.keys(body).length) {
    return {
      success: false,
      error: { message: "No hay nada para cambiar: pasa titulo, contenido o estado" },
    };
  }

  try {
    const updated = await wordpressRequest(credentials, "POST", `/posts/${postId}`, {
      body,
    });
    const post = parsePost(updated);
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
        message: `No se pudo actualizar el post: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function updatePostStep(
  input: UpdatePostInput
): Promise<UpdatePostResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as WordpressCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
updatePostStep.maxRetries = 0;

export const _integrationType = "wordpress";
