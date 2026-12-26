import { NextResponse } from "next/server";
import { activeBuildJob, latestBuildJob, requestBuildCancel, sweepStaleBuildJobs } from "@/lib/agent/build-job";
import { buildJobView } from "@/lib/agent/build-job-view";
import { auth } from "@/lib/auth";
import { validWorkflowId } from "@/lib/workflow-chat";

export const dynamic = "force-dynamic";

async function user(r: Request) {
  const s = await auth.api.getSession({ headers: r.headers });
  return s?.user && !s.user.isAnonymous ? s.user.id : null;
}

/** Estado del armado en curso (o del último) para este flujo. */
export async function GET(r: Request) {
  const id = await user(r);
  if (!id) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const workflowId = new URL(r.url).searchParams.get("workflowId");
  if (!validWorkflowId(workflowId)) return NextResponse.json({ error: "Bad workflow." }, { status: 400 });
  try {
    await sweepStaleBuildJobs(workflowId, id);
    const job = (await activeBuildJob(workflowId, id)) ?? (await latestBuildJob(workflowId, id));
    if (!job) return NextResponse.json({ job: null });
    return NextResponse.json(
      {
        job: buildJobView({
          id: job.id,
          status: job.status,
          phase: job.phase,
          nodes: job.state.nodes,
          edges: job.state.edges,
          name: job.state.name,
          text: job.text,
          outline: job.state.outline ?? "",
          missing: job.missing,
          rounds: job.state.rounds.length,
          createdAt: job.createdAt,
          finishedAt: job.finishedAt,
          result: job.result,
        }),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json({ error: "No pude leer el estado del armado." }, { status: 503 });
  }
}

/** Cancelar el armado en curso. Se corta en el próximo control (≤5 s). */
export async function POST(r: Request) {
  const origin = r.headers.get("origin");
  const previewOk = process.env.VERCEL_ENV === "preview" && !!origin && origin.endsWith(".vercel.app");
  const allowed = ["https://active-clone.vercel.app", "https://active-clone-leonardo-venezias-projects.vercel.app"];
  if (!origin || (!allowed.includes(origin) && !previewOk) || new URL(r.url).origin !== origin) {
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  }
  const id = await user(r);
  if (!id) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  let body: { jobId?: unknown; action?: unknown };
  try {
    body = await r.json();
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const jobId = typeof body.jobId === "string" ? body.jobId : "";
  if (body.action !== "cancel" || !jobId) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  const ok = await requestBuildCancel(jobId, id);
  return NextResponse.json({ canceled: ok }, { headers: { "Cache-Control": "no-store" } });
}
