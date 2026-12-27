"use client";

import { useAtomValue, useSetAtom } from "jotai";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { authClient, useSession } from "@/lib/auth-client";
import {
  currentWorkflowNameAtom,
  edgesAtom,
  hasSidebarBeenShownAtom,
  isTransitioningFromHomepageAtom,
  nodesAtom,
} from "@/lib/workflow-store";

/** Nodos iniciales: ninguno. El workflow nace vacío y el lienzo ofrece el primer paso. */
type InitialNode = import("@/lib/workflow-store").WorkflowNode;

const Home = () => {
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const setNodes = useSetAtom(nodesAtom);
  const setEdges = useSetAtom(edgesAtom);
  const setCurrentWorkflowName = useSetAtom(currentWorkflowNameAtom);
  const setHasSidebarBeenShown = useSetAtom(hasSidebarBeenShownAtom);
  const setIsTransitioningFromHomepage = useSetAtom(
    isTransitioningFromHomepageAtom
  );
  const hasCreatedWorkflowRef = useRef(false);
  const [initialNodes, setInitialNodes] = useState<InitialNode[] | null>(null);
  const currentWorkflowName = useAtomValue(currentWorkflowNameAtom);

  // Reset sidebar animation state when on homepage
  useEffect(() => {
    setHasSidebarBeenShown(false);
  }, [setHasSidebarBeenShown]);

  // Update page title when workflow name changes
  useEffect(() => {
    document.title = `${currentWorkflowName} - Active-clone`;
  }, [currentWorkflowName]);

  // Helper to create anonymous session if needed
  const ensureSession = useCallback(async () => {
    if (!session) {
      await authClient.signIn.anonymous();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }, [session]);

  // El workflow arranca vacío: el primer paso lo elige la persona (o el chat).
  useEffect(() => {
    const freshNodes: InitialNode[] = [];
    setNodes(freshNodes as never);
    setInitialNodes(freshNodes);
    setEdges([]);
    setCurrentWorkflowName("Nuevo workflow");
    hasCreatedWorkflowRef.current = false;
  }, [setNodes, setEdges, setCurrentWorkflowName]);

  // Create only from this page's fresh snapshot, never the previous editor atoms.
  useEffect(() => {
    const createWorkflowAndRedirect = async () => {
      // Wait for the session to load so we never replace a real login
      // with an anonymous one.
      if (isPending || !initialNodes) {
        return;
      }
      // El workflow vacío también se crea: el lienzo le pide el primer paso.
      const realNodes = initialNodes;

      // Create once per visit, after the session is ready.
      if (hasCreatedWorkflowRef.current) {
        return;
      }
      hasCreatedWorkflowRef.current = true;

      try {
        await ensureSession();

        // Create workflow with all real nodes
        const newWorkflow = await api.workflow.create({
          name: "Nuevo workflow",
          description: "",
          nodes: realNodes,
          edges: [],
          organizationId:
            new URLSearchParams(window.location.search).get("organizationId") ||
            undefined,
          projectId:
            new URLSearchParams(window.location.search).get("proyecto") ||
            undefined,
        } as Parameters<typeof api.workflow.create>[0]);

        // Set flags to indicate we're coming from homepage (for sidebar animation)
        sessionStorage.setItem("animate-sidebar", "true");
        setIsTransitioningFromHomepage(true);

        // Redirect to the workflow page
        console.log("[Homepage] Navigating to workflow page");
        router.replace(`/workflows/${newWorkflow.id}`);
      } catch (error) {
        console.error("Failed to create workflow:", error);
        toast.error("Failed to create workflow");
      }
    };

    createWorkflowAndRedirect();
  }, [
    initialNodes,
    router,
    ensureSession,
    setIsTransitioningFromHomepage,
    isPending,
  ]);

  // Canvas and toolbar are rendered by PersistentCanvas in the layout
  return null;
};

export default Home;
