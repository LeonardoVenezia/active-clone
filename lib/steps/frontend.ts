/**
 * Frontend node step (prototype): presentation only. It does not touch data or
 * services. It reports where the page lives and hands the page the payload it
 * was given, so /frontend/<id> can show the result of the previous step.
 */
import "server-only";

import { type StepInput, withStepLogging } from "./step-handler";

export type FrontendInput = StepInput & {
  /** Resultado del paso anterior, resuelto desde la configuración. */
  input?: unknown;
};

export async function frontendStep(input: FrontendInput) {
  "use step";

  const { _context, input: datos } = input;
  const resultado = await withStepLogging(
    { _context } as FrontendInput,
    async () => ({
      success: true as const,
      page: _context?.workflowId ? `/frontend/${_context.workflowId}` : "",
      datos: datos ?? null,
    })
  );
  return resultado;
}
frontendStep.maxRetries = 0;
