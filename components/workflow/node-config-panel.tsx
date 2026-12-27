import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  Copy,
  Eraser,
  Eye,
  EyeOff,
  FileCode,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CodeEditor } from "@/components/ui/code-editor";
import { ErrorEnDialogo } from "@/components/ui/error-en-dialogo";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { withActionDefaults } from "@/lib/action-config-defaults";
import { api } from "@/lib/api-client";
import {
  type MensajeDeError,
  mensajeDeError,
} from "@/lib/errors/mensaje-de-accion";
import { integrationsAtom } from "@/lib/integrations-store";
import type { IntegrationType } from "@/lib/types/integration";
import { generateWorkflowCode } from "@/lib/workflow-codegen";
import { getWorkflowFunctionName } from "@/lib/workflow-codegen-shared";
import {
  canEditWorkflowAtom,
  clearNodeStatusesAtom,
  clearWorkflowAtom,
  currentWorkflowIdAtom,
  currentWorkflowNameAtom,
  deleteEdgeAtom,
  deleteNodeAtom,
  deleteSelectedItemsAtom,
  edgesAtom,
  isGeneratingAtom,
  isWorkflowOwnerAtom,
  newlyCreatedNodeIdAtom,
  nodesAtom,
  pendingIntegrationNodesAtom,
  propertiesPanelActiveTabAtom,
  selectedEdgeAtom,
  selectedNodeAtom,
  updateNodeDataAtom,
} from "@/lib/workflow-store";
import { findActionById } from "@/plugins";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { ActionConfig } from "./config/action-config";
import { ActionGrid } from "./config/action-grid";

import { TriggerConfig } from "./config/trigger-config";
import { generateNodeCode } from "./utils/code-generators";
import { WorkflowRuns } from "./workflow-runs";

/** Valor del selector de politica de error: sólo "stop"/"continue" explícitos; el resto es legacy. */
function errorPolicyValue(value: unknown): "stop" | "continue" | "legacy" {
  return value === "stop" || value === "continue" ? value : "legacy";
}

// Regex constants

// System actions that need integrations (not in plugin registry)
const SYSTEM_ACTION_INTEGRATIONS: Record<string, IntegrationType> = {
  "Database Query": "database",
};

// Multi-selection panel component
const MultiSelectionPanel = ({
  selectedNodes,
  selectedEdges,
  onDelete,
}: {
  selectedNodes: { id: string; selected?: boolean }[];
  selectedEdges: { id: string; selected?: boolean }[];
  onDelete: () => void;
}) => {
  const [showDeleteAlert, setShowDeleteAlert] = useState(false);

  const nodeText = selectedNodes.length === 1 ? "node" : "nodes";
  const edgeText = selectedEdges.length === 1 ? "line" : "lines";
  const selectionParts: string[] = [];

  if (selectedNodes.length > 0) {
    selectionParts.push(`${selectedNodes.length} ${nodeText}`);
  }
  if (selectedEdges.length > 0) {
    selectionParts.push(`${selectedEdges.length} ${edgeText}`);
  }

  const selectionText = selectionParts.join(" and ");

  const handleDelete = () => {
    onDelete();
    setShowDeleteAlert(false);
  };

  return (
    <>
      <div className="flex size-full flex-col">
        <div className="flex h-14 w-full shrink-0 items-center border-b bg-transparent px-4">
          <h2 className="font-semibold text-foreground">Propiedades</h2>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div className="space-y-2">
            <Label>Selección</Label>
            <p className="text-muted-foreground text-sm">
              {selectionText} seleccionados
            </p>
          </div>

          <div className="flex items-center gap-2 pt-4">
            <Button
              className="text-muted-foreground"
              onClick={() => setShowDeleteAlert(true)}
              size="sm"
              variant="ghost"
            >
              <Trash2 className="mr-2 size-4" />
              Eliminar
            </Button>
          </div>
        </div>
      </div>

      <AlertDialog onOpenChange={setShowDeleteAlert} open={showDeleteAlert}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar seleccionados</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete {selectionText}? This action
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Complex UI logic with multiple conditions
export const PanelInner = () => {
  const [selectedNodeId] = useAtom(selectedNodeAtom);
  const [selectedEdgeId] = useAtom(selectedEdgeAtom);
  const [nodes] = useAtom(nodesAtom);
  const edges = useAtomValue(edgesAtom);
  const [isGenerating] = useAtom(isGeneratingAtom);
  const [currentWorkflowId] = useAtom(currentWorkflowIdAtom);
  const [currentWorkflowName, setCurrentWorkflowName] = useAtom(
    currentWorkflowNameAtom
  );
  const isOwner = useAtomValue(isWorkflowOwnerAtom);
  const canEdit = useAtomValue(canEditWorkflowAtom);
  const updateNodeData = useSetAtom(updateNodeDataAtom);
  const deleteNode = useSetAtom(deleteNodeAtom);
  const deleteEdge = useSetAtom(deleteEdgeAtom);
  const deleteSelectedItems = useSetAtom(deleteSelectedItemsAtom);
  const clearWorkflow = useSetAtom(clearWorkflowAtom);
  const [showClearWorkflowAlert, setShowClearWorkflowAlert] = useState(false);
  const [showDeleteWorkflowAlert, setShowDeleteWorkflowAlert] = useState(false);
  const [isDeletingWorkflow, setIsDeletingWorkflow] = useState(false);
  const [deleteError, setDeleteError] = useState<MensajeDeError | null>(null);
  const [runsError, setRunsError] = useState<MensajeDeError | null>(null);
  const clearNodeStatuses = useSetAtom(clearNodeStatusesAtom);
  const setPendingIntegrationNodes = useSetAtom(pendingIntegrationNodesAtom);
  const [newlyCreatedNodeId, setNewlyCreatedNodeId] = useAtom(
    newlyCreatedNodeIdAtom
  );
  const [showDeleteNodeAlert, setShowDeleteNodeAlert] = useState(false);
  const [showDeleteEdgeAlert, setShowDeleteEdgeAlert] = useState(false);
  const [showDeleteRunsAlert, setShowDeleteRunsAlert] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useAtom(propertiesPanelActiveTabAtom);
  const refreshRunsRef = useRef<(() => Promise<void>) | null>(null);
  const autoSelectAbortControllersRef = useRef<Record<string, AbortController>>(
    {}
  );
  const selectedNode = nodes.find((node) => node.id === selectedNodeId);
  const selectedEdge = edges.find((edge) => edge.id === selectedEdgeId);

  // Count multiple selections
  const selectedNodes = nodes.filter((node) => node.selected);
  const selectedEdges = edges.filter((edge) => edge.selected);
  const hasMultipleSelections = selectedNodes.length + selectedEdges.length > 1;

  // Switch to Properties tab if Code tab is hidden for the selected node
  useEffect(() => {
    if (!selectedNode || activeTab !== "code") {
      return;
    }

    const isConditionAction =
      selectedNode.data.config?.actionType === "Condition" ||
      selectedNode.data.config?.actionType === "Loop" ||
      selectedNode.data.config?.actionType === "Fórmula";
    const isManualTrigger =
      selectedNode.data.type === "trigger" &&
      selectedNode.data.config?.triggerType === "Manual";

    if (isConditionAction || isManualTrigger) {
      setActiveTab("properties");
    }
  }, [selectedNode, activeTab, setActiveTab]);

  // Auto-fix invalid integration references when a node is selected
  const globalIntegrations = useAtomValue(integrationsAtom);
  useEffect(() => {
    if (!(selectedNode && isOwner)) {
      return;
    }

    const actionType = selectedNode.data.config?.actionType as
      | string
      | undefined;
    const currentIntegrationId = selectedNode.data.config?.integrationId as
      | string
      | undefined;

    // Skip if no action type or no integration configured
    if (!(actionType && currentIntegrationId)) {
      return;
    }

    // Get the required integration type for this action
    const action = findActionById(actionType);
    const integrationType: IntegrationType | undefined =
      (action?.integration as IntegrationType | undefined) ||
      SYSTEM_ACTION_INTEGRATIONS[actionType];

    if (!integrationType) {
      return;
    }

    // Check if current integration still exists
    const integrationExists = globalIntegrations.some(
      (i) => i.id === currentIntegrationId
    );

    if (integrationExists) {
      return;
    }

    // Current integration was deleted - find a replacement
    const availableIntegrations = globalIntegrations.filter(
      (i) => i.type === integrationType
    );

    if (availableIntegrations.length === 1) {
      // Auto-select the only available integration
      const newConfig = {
        ...selectedNode.data.config,
        integrationId: availableIntegrations[0].id,
      };
      updateNodeData({ id: selectedNode.id, data: { config: newConfig } });
    } else if (availableIntegrations.length === 0) {
      // No integrations available - clear the invalid reference
      const newConfig = {
        ...selectedNode.data.config,
        integrationId: undefined,
      };
      updateNodeData({ id: selectedNode.id, data: { config: newConfig } });
    }
    // If multiple integrations exist, let the user choose manually
  }, [selectedNode, globalIntegrations, isOwner, updateNodeData]);

  // Generate workflow code
  const workflowCode = useMemo(() => {
    const functionName = getWorkflowFunctionName(currentWorkflowName);
    const { code } = generateWorkflowCode(nodes, edges, { functionName });
    return code;
  }, [nodes, edges, currentWorkflowName]);

  const handleCopyCode = () => {
    if (selectedNode) {
      navigator.clipboard.writeText(generateNodeCode(selectedNode));
    }
  };

  const handleCopyWorkflowCode = () => {
    navigator.clipboard.writeText(workflowCode);
    toast.success("Código copiado");
  };

  const handleDelete = () => {
    if (selectedNodeId) {
      deleteNode(selectedNodeId);
      setShowDeleteNodeAlert(false);
    }
  };

  const handleToggleEnabled = () => {
    if (selectedNode) {
      const currentEnabled = selectedNode.data.enabled ?? true;
      updateNodeData({
        id: selectedNode.id,
        data: { enabled: !currentEnabled },
      });
    }
  };

  const handleDeleteEdge = () => {
    if (selectedEdgeId) {
      deleteEdge(selectedEdgeId);
      setShowDeleteEdgeAlert(false);
    }
  };

  const handleDeleteAllRuns = async () => {
    if (!currentWorkflowId) {
      return;
    }

    setRunsError(null);
    try {
      await api.workflow.deleteExecutions(currentWorkflowId);
      clearNodeStatuses();
      setShowDeleteRunsAlert(false);
    } catch (error) {
      console.error("Failed to delete runs:", error);
      setRunsError(mensajeDeError(error, "borrar-ejecuciones"));
    }
  };

  const handleUpdateLabel = (label: string) => {
    if (selectedNode) {
      updateNodeData({ id: selectedNode.id, data: { label } });
    }
  };

  const handleUpdateDescription = (description: string) => {
    if (selectedNode) {
      updateNodeData({ id: selectedNode.id, data: { description } });
    }
  };
  const autoSelectIntegration = useCallback(
    async (
      nodeId: string,
      actionType: string,
      currentConfig: Record<string, unknown>,
      abortSignal: AbortSignal
    ) => {
      // Get integration type - check plugin registry first, then system actions
      const action = findActionById(actionType);
      const integrationType: IntegrationType | undefined =
        (action?.integration as IntegrationType | undefined) ||
        SYSTEM_ACTION_INTEGRATIONS[actionType];

      if (!integrationType) {
        // No integration needed, remove from pending
        setPendingIntegrationNodes((prev: Set<string>) => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        return;
      }

      try {
        const all = await api.integration.getAll();

        // Check if this operation was aborted (actionType changed)
        if (abortSignal.aborted) {
          return;
        }

        const filtered = all.filter((i) => i.type === integrationType);

        // Auto-select if only one integration exists
        if (filtered.length === 1 && !abortSignal.aborted) {
          const newConfig = {
            ...currentConfig,
            actionType,
            integrationId: filtered[0].id,
          };
          updateNodeData({ id: nodeId, data: { config: newConfig } });
        }
      } catch (error) {
        console.error("Failed to auto-select integration:", error);
      } finally {
        // Always remove from pending set when done (unless aborted)
        if (!abortSignal.aborted) {
          setPendingIntegrationNodes((prev: Set<string>) => {
            const next = new Set(prev);
            next.delete(nodeId);
            return next;
          });
        }
      }
    },
    [updateNodeData, setPendingIntegrationNodes]
  );

  // Los campos que escriben listas (los pasos de un Loop) no entran por clave:
  // reemplazan la config entera del nodo.
  const handleReplaceConfig = (config: Record<string, unknown>) => {
    if (!selectedNode) {
      return;
    }
    updateNodeData({ id: selectedNode.id, data: { config } });
  };

  // Acepta también booleanos y números: la configuración de reintento los usa.
  const handleUpdateConfig = (
    key: string,
    value: string | number | boolean | undefined
  ) => {
    if (!selectedNode) {
      return;
    }
    let newConfig =
      key === "actionType"
        ? withActionDefaults(selectedNode.data.config || {}, String(value))
        : { ...selectedNode.data.config, [key]: value };

    // When action type changes, clear the integrationId since it may not be valid for the new action
    if (key === "actionType" && selectedNode.data.config?.integrationId) {
      newConfig = { ...newConfig, integrationId: undefined };
    }

    updateNodeData({ id: selectedNode.id, data: { config: newConfig } });

    // When action type changes, auto-select integration if only one exists
    if (key === "actionType") {
      // Cancel any pending auto-select operation for this node
      const existingController =
        autoSelectAbortControllersRef.current[selectedNode.id];
      if (existingController) {
        existingController.abort();
      }

      // Create new AbortController for this operation
      const newController = new AbortController();
      autoSelectAbortControllersRef.current[selectedNode.id] = newController;

      // Add to pending set before starting async check
      setPendingIntegrationNodes((prev: Set<string>) =>
        new Set(prev).add(selectedNode.id)
      );
      autoSelectIntegration(
        selectedNode.id,
        String(value),
        newConfig,
        newController.signal
      );
    }
  };

  const handleUpdateWorkspaceName = async (newName: string) => {
    setCurrentWorkflowName(newName);

    // Save to database if workflow exists
    if (currentWorkflowId) {
      try {
        await api.workflow.update(currentWorkflowId, {
          name: newName,
          nodes,
          edges,
        });
      } catch (error) {
        console.error("Failed to update workflow name:", error);
        toast.error("No se pudo actualizar el nombre");
      }
    }
  };

  const handleDeleteWorkflow = async () => {
    if (!currentWorkflowId) {
      return;
    }
    setIsDeletingWorkflow(true);
    setDeleteError(null);
    try {
      // Runs reference the workflow, so remove them first
      await api.workflow.deleteExecutions(currentWorkflowId);
      await api.workflow.delete(currentWorkflowId);
      toast.success("Flujo eliminado");
      window.location.href = "/workflows";
    } catch (error) {
      console.error("Failed to delete workflow:", error);
      // El diálogo queda abierto con el motivo a la vista: si se cierra solo,
      // parece que no pasó nada.
      setDeleteError(mensajeDeError(error, "borrar-flujo"));
      setIsDeletingWorkflow(false);
    }
  };

  const handleClearWorkflow = async () => {
    setShowClearWorkflowAlert(false);
    // Save the empty state first: the page reloads the saved workflow
    // whenever the canvas becomes empty, which would undo the clear.
    if (currentWorkflowId) {
      try {
        await api.workflow.update(currentWorkflowId, {
          name: currentWorkflowName,
          nodes: [],
          edges: [],
        });
      } catch (error) {
        console.error("Failed to clear workflow:", error);
        toast.error("No se pudo limpiar el workflow. Probá de nuevo.");
        return;
      }
    }
    clearWorkflow();
  };

  const handleRefreshRuns = async () => {
    setIsRefreshing(true);
    try {
      if (refreshRunsRef.current) {
        await refreshRunsRef.current();
      }
    } catch (error) {
      console.error("Failed to refresh runs:", error);
      toast.error("No se pudieron actualizar las ejecuciones");
    } finally {
      setIsRefreshing(false);
    }
  };

  // If multiple items are selected, show multi-selection properties
  if (hasMultipleSelections) {
    return (
      <MultiSelectionPanel
        onDelete={deleteSelectedItems}
        selectedEdges={selectedEdges}
        selectedNodes={selectedNodes}
      />
    );
  }

  // If an edge is selected, show edge properties
  if (selectedEdge) {
    return (
      <>
        <div className="flex size-full flex-col">
          <div className="flex h-14 w-full shrink-0 items-center border-b bg-transparent px-4">
            <h2 className="font-semibold text-foreground">Propiedades</h2>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <div className="space-y-2">
              <Label className="ml-1" htmlFor="edge-id">
                ID de conexión
              </Label>
              <Input disabled id="edge-id" value={selectedEdge.id} />
            </div>
            <div className="space-y-2">
              <Label className="ml-1" htmlFor="edge-source">
                Origen
              </Label>
              <Input disabled id="edge-source" value={selectedEdge.source} />
            </div>
            <div className="space-y-2">
              <Label className="ml-1" htmlFor="edge-target">
                Destino
              </Label>
              <Input disabled id="edge-target" value={selectedEdge.target} />
            </div>

            {canEdit && (
              <div className="flex items-center gap-2 pt-4">
                <Button
                  className="text-muted-foreground"
                  onClick={() => setShowDeleteEdgeAlert(true)}
                  size="sm"
                  variant="ghost"
                >
                  <Trash2 className="mr-2 size-4" />
                  Eliminar
                </Button>
              </div>
            )}
          </div>
        </div>

        <AlertDialog
          onOpenChange={setShowDeleteEdgeAlert}
          open={showDeleteEdgeAlert}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Eliminar conexión</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete this connection? This action
                cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteEdge}>
                Eliminar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>
    );
  }

  // If no node is selected, show workspace properties and runs
  if (!selectedNode) {
    return (
      <>
        <Tabs
          className="size-full"
          defaultValue="properties"
          onValueChange={setActiveTab}
          value={activeTab}
        >
          <TabsList className="h-14 w-full shrink-0 rounded-none border-b bg-transparent px-4 py-2.5">
            <TabsTrigger
              className="bg-transparent text-muted-foreground data-[state=active]:text-foreground data-[state=active]:shadow-none"
              value="properties"
            >
              Propiedades
            </TabsTrigger>
            <TabsTrigger
              className="bg-transparent text-muted-foreground data-[state=active]:text-foreground data-[state=active]:shadow-none"
              value="code"
            >
              Código
            </TabsTrigger>
            {canEdit && (
              <TabsTrigger
                className="bg-transparent text-muted-foreground data-[state=active]:text-foreground data-[state=active]:shadow-none"
                value="runs"
              >
                Ejecuciones
              </TabsTrigger>
            )}
          </TabsList>
          <TabsContent
            className="flex flex-col overflow-hidden"
            value="properties"
          >
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div className="space-y-2">
                <Label className="ml-1" htmlFor="workflow-name">
                  Nombre del workflow
                </Label>
                <Input
                  disabled={!canEdit}
                  id="workflow-name"
                  onChange={(e) => handleUpdateWorkspaceName(e.target.value)}
                  value={currentWorkflowName}
                />
              </div>
              <div className="space-y-2">
                <Label className="ml-1" htmlFor="workflow-id">
                  Workflow ID
                </Label>
                <Input
                  disabled
                  id="workflow-id"
                  value={currentWorkflowId || "Sin guardar"}
                />
              </div>
              {!canEdit && (
                <div className="rounded-lg border border-muted bg-muted/30 p-3">
                  <p className="text-muted-foreground text-sm">
                    You are viewing a public workflow. Duplicate it to make
                    changes.
                  </p>
                </div>
              )}
              {canEdit && (
                <div className="flex items-center gap-2 pt-4">
                  <Button
                    className="text-muted-foreground"
                    onClick={() => setShowClearWorkflowAlert(true)}
                    size="sm"
                    variant="ghost"
                  >
                    <Eraser className="mr-2 size-4" />
                    Limpiar
                  </Button>
                  {isOwner && (
                    <Button
                      className="text-muted-foreground"
                      onClick={() => setShowDeleteWorkflowAlert(true)}
                      size="sm"
                      variant="ghost"
                    >
                      <Trash2 className="mr-2 size-4" />
                      Eliminar
                    </Button>
                  )}
                </div>
              )}
            </div>
          </TabsContent>
          {canEdit && (
            <TabsContent className="flex flex-col overflow-hidden" value="runs">
              {/* Actions in content header */}
              <div className="flex shrink-0 items-center gap-2 border-b px-4 py-2">
                <Button
                  className="text-muted-foreground"
                  disabled={isRefreshing}
                  onClick={handleRefreshRuns}
                  size="sm"
                  variant="ghost"
                >
                  <RefreshCw
                    className={`mr-2 size-4 ${isRefreshing ? "animate-spin" : ""}`}
                  />
                  Refresh
                </Button>
                <Button
                  className="text-muted-foreground"
                  onClick={() => setShowDeleteRunsAlert(true)}
                  size="sm"
                  variant="ghost"
                >
                  <Eraser className="mr-2 size-4" />
                  Clear All
                </Button>
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto p-4">
                <WorkflowRuns
                  isActive={activeTab === "runs"}
                  onRefreshRef={refreshRunsRef}
                />
              </div>
            </TabsContent>
          )}
          <TabsContent
            className="flex flex-col overflow-hidden data-[state=inactive]:hidden"
            forceMount
            value="code"
          >
            <div className="flex shrink-0 items-center justify-between border-b bg-muted/30 px-3 pb-2">
              <div className="flex items-center gap-2">
                <FileCode className="size-3.5 text-muted-foreground" />
                <code className="text-muted-foreground text-xs">
                  workflows/
                  {currentWorkflowName
                    .toLowerCase()
                    .replace(/\s+/g, "-")
                    .replace(/[^a-z0-9-]/g, "") || "workflow"}
                  .ts
                </code>
              </div>
              <Button
                className="text-muted-foreground"
                onClick={handleCopyWorkflowCode}
                size="sm"
                variant="ghost"
              >
                <Copy className="mr-2 size-4" />
                Copiar
              </Button>
            </div>
            <div className="flex-1 overflow-hidden">
              <CodeEditor
                height="100%"
                language="typescript"
                options={{
                  readOnly: true,
                  minimap: { enabled: false },
                  scrollBeyondLastLine: false,
                  fontSize: 13,
                  lineNumbers: "on",
                  folding: true,
                  wordWrap: "off",
                  padding: { top: 16, bottom: 16 },
                }}
                value={workflowCode}
              />
            </div>
          </TabsContent>
        </Tabs>

        <AlertDialog
          onOpenChange={setShowDeleteRunsAlert}
          open={showDeleteRunsAlert}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Borrar todas las ejecuciones</AlertDialogTitle>
              <AlertDialogDescription>
                ¿Seguro que querés borrar todas las ejecuciones del flujo? No se
                puede deshacer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {runsError && <ErrorEnDialogo error={runsError} />}
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteAllRuns}>
                Eliminar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <AlertDialog
          onOpenChange={setShowDeleteWorkflowAlert}
          open={showDeleteWorkflowAlert}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Eliminar flujo</AlertDialogTitle>
              <AlertDialogDescription>
                ¿Eliminar "{currentWorkflowName}" y su historial de ejecuciones?
                No se puede deshacer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {deleteError && <ErrorEnDialogo error={deleteError} />}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isDeletingWorkflow}>
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={isDeletingWorkflow}
                onClick={(e) => {
                  e.preventDefault();
                  handleDeleteWorkflow();
                }}
              >
                {isDeletingWorkflow ? "Eliminando..." : "Eliminar"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <AlertDialog
          onOpenChange={setShowClearWorkflowAlert}
          open={showClearWorkflowAlert}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Limpiar workflow</AlertDialogTitle>
              <AlertDialogDescription>
                ¿Quitar todos los pasos y conexiones de este flujo? No se puede
                deshacer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={handleClearWorkflow}>
                Limpiar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>
    );
  }

  return (
    <>
      <Tabs
        className="size-full"
        data-testid="properties-panel"
        defaultValue="properties"
        onValueChange={setActiveTab}
        value={activeTab}
      >
        <TabsList className="h-14 w-full shrink-0 rounded-none border-b bg-transparent px-4 py-2.5">
          <TabsTrigger
            className="bg-transparent text-muted-foreground data-[state=active]:text-foreground data-[state=active]:shadow-none"
            value="properties"
          >
            Propiedades
          </TabsTrigger>
          {(selectedNode.data.type !== "trigger" ||
            (selectedNode.data.config?.triggerType as string) !== "Manual") &&
          selectedNode.data.config?.actionType !== "Condition" &&
          selectedNode.data.config?.actionType !== "Loop" &&
          selectedNode.data.config?.actionType !== "Fórmula" ? (
            <TabsTrigger
              className="bg-transparent text-muted-foreground data-[state=active]:text-foreground data-[state=active]:shadow-none"
              value="code"
            >
              Código
            </TabsTrigger>
          ) : null}
          {canEdit && (
            <TabsTrigger
              className="bg-transparent text-muted-foreground data-[state=active]:text-foreground data-[state=active]:shadow-none"
              value="runs"
            >
              Ejecuciones
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent
          className="flex flex-col overflow-hidden"
          value="properties"
        >
          {/* Action selection - full height flex layout */}
          {selectedNode.data.type === "action" &&
            !selectedNode.data.config?.actionType &&
            canEdit && (
              <div className="flex min-h-0 flex-1 flex-col px-4 pt-4">
                <ActionGrid
                  disabled={isGenerating}
                  isNewlyCreated={selectedNode?.id === newlyCreatedNodeId}
                  onSelectAction={(actionType, extraConfig) => {
                    if (extraConfig && selectedNode) {
                      // Prefilled actions (e.g. a Composio tool): merge all
                      // config in one update; sequential handleUpdateConfig
                      // calls would overwrite each other.
                      updateNodeData({
                        id: selectedNode.id,
                        data: {
                          config: withActionDefaults(
                            {
                              ...selectedNode.data.config,
                              ...extraConfig,
                            },
                            actionType
                          ),
                        },
                      });
                    } else {
                      handleUpdateConfig("actionType", actionType);
                    }
                    // Clear newly created tracking once action is selected
                    if (selectedNode?.id === newlyCreatedNodeId) {
                      setNewlyCreatedNodeId(null);
                    }
                  }}
                />
              </div>
            )}

          {/* Other content - scrollable */}
          {!(
            selectedNode.data.type === "action" &&
            !selectedNode.data.config?.actionType &&
            canEdit
          ) && (
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {selectedNode.data.type === "trigger" && (
                <TriggerConfig
                  config={selectedNode.data.config || {}}
                  disabled={isGenerating || !canEdit}
                  onUpdateConfig={handleUpdateConfig}
                  workflowId={currentWorkflowId ?? undefined}
                />
              )}

              {selectedNode.data.type === "action" &&
                !selectedNode.data.config?.actionType &&
                !canEdit && (
                  <div className="rounded-lg border border-muted bg-muted/30 p-3">
                    <p className="text-muted-foreground text-sm">
                      No action configured for this step.
                    </p>
                  </div>
                )}

              {selectedNode.data.type === "action" &&
              selectedNode.data.config?.actionType ? (
                <ActionConfig
                  config={selectedNode.data.config || {}}
                  disabled={isGenerating || !canEdit}
                  isOwner={isOwner}
                  onReplaceConfig={handleReplaceConfig}
                  onUpdateConfig={handleUpdateConfig}
                />
              ) : null}

              {(selectedNode.data.type === "trigger" ||
                Boolean(selectedNode.data.config?.actionType)) && (
                <div className="space-y-2">
                  <Label htmlFor="node-error-policy">Si este paso falla</Label>
                  <select
                    className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
                    disabled={isGenerating || !canEdit}
                    id="node-error-policy"
                    onChange={(e) =>
                      handleUpdateConfig("onError", e.target.value)
                    }
                    value={errorPolicyValue(selectedNode.data.config?.onError)}
                  >
                    <option disabled value="legacy">
                      Sin política explícita (se conserva lo guardado)
                    </option>
                    <option value="stop">Frenar esta rama</option>
                    <option value="continue">
                      Seguir y registrar el error
                    </option>
                  </select>
                  <p className="text-muted-foreground text-xs">
                    Seguir no oculta el error ni inventa datos. No deshace ni
                    cancela otras ramas ya iniciadas. Una aprobación rechazada
                    siempre frena.
                    {selectedNode.data.config?.actionType === "Loop"
                      ? " Se aplica también a los pasos internos; no habilita nuevos tipos de pasos."
                      : ""}
                    {selectedNode.data.config?.actionType === "Unir"
                      ? " Una elección explícita reemplaza las opciones de error y timeout de Unir."
                      : ""}
                  </p>
                </div>
              )}

              {selectedNode.data.type === "action" &&
                Boolean(selectedNode.data.config?.actionType) && (
                  <div className="space-y-2 rounded-lg border p-3">
                    <label
                      className="flex items-center gap-2 text-sm"
                      htmlFor="node-retry-enabled"
                    >
                      <input
                        checked={
                          selectedNode.data.config?.retryEnabled === true
                        }
                        disabled={isGenerating || !canEdit}
                        id="node-retry-enabled"
                        onChange={(event) =>
                          handleUpdateConfig(
                            "retryEnabled",
                            event.target.checked ? true : undefined
                          )
                        }
                        type="checkbox"
                      />
                      Reintentar este paso si falla
                    </label>
                    <p className="text-muted-foreground text-xs">
                      Sólo se reintentan fallas pasajeras: sin conexión, tiempo
                      agotado, límite del servicio o error del proveedor. Nunca
                      un dato inválido, una credencial vencida ni una aprobación
                      rechazada. Apagado, el paso se comporta como siempre.
                    </p>
                    {selectedNode.data.config?.retryEnabled === true && (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label
                            className="text-xs"
                            htmlFor="node-retry-attempts"
                          >
                            Intentos
                          </Label>
                          <select
                            className="h-8 w-full rounded-md border bg-transparent px-2 text-sm"
                            disabled={isGenerating || !canEdit}
                            id="node-retry-attempts"
                            onChange={(event) =>
                              handleUpdateConfig(
                                "retryMaxAttempts",
                                Number(event.target.value)
                              )
                            }
                            value={String(
                              selectedNode.data.config?.retryMaxAttempts ?? 3
                            )}
                          >
                            {[2, 3, 4, 5].map((value) => (
                              <option key={value} value={value}>
                                {value}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs" htmlFor="node-retry-delay">
                            Espera entre intentos
                          </Label>
                          <select
                            className="h-8 w-full rounded-md border bg-transparent px-2 text-sm"
                            disabled={isGenerating || !canEdit}
                            id="node-retry-delay"
                            onChange={(event) =>
                              handleUpdateConfig(
                                "retryDelaySeconds",
                                Number(event.target.value)
                              )
                            }
                            value={String(
                              selectedNode.data.config?.retryDelaySeconds ?? 2
                            )}
                          >
                            <option value="2">2 segundos</option>
                            <option value="5">5 segundos</option>
                            <option value="15">15 segundos</option>
                            <option value="30">30 segundos</option>
                          </select>
                        </div>
                      </div>
                    )}
                    {selectedNode.data.config?.retryEnabled === true &&
                      (selectedNode.data.config?.retryBackoff ?? "double") ===
                        "double" && (
                        <p className="text-muted-foreground text-xs">
                          La espera se duplica en cada intento.
                        </p>
                      )}
                  </div>
                )}

              {selectedNode.data.type !== "action" ||
              selectedNode.data.config?.actionType ? (
                <>
                  <div className="space-y-2">
                    <Label className="ml-1" htmlFor="label">
                      Nombre
                    </Label>
                    <Input
                      disabled={isGenerating || !canEdit}
                      id="label"
                      onChange={(e) => handleUpdateLabel(e.target.value)}
                      value={selectedNode.data.label}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="ml-1" htmlFor="description">
                      Descripción
                    </Label>
                    <Input
                      disabled={isGenerating || !canEdit}
                      id="description"
                      onChange={(e) => handleUpdateDescription(e.target.value)}
                      placeholder="Descripción opcional"
                      value={selectedNode.data.description || ""}
                    />
                  </div>
                </>
              ) : null}

              {!canEdit && (
                <div className="rounded-lg border border-muted bg-muted/30 p-3">
                  <p className="text-muted-foreground text-sm">
                    You are viewing a public workflow. Duplicate it to make
                    changes.
                  </p>
                </div>
              )}

              {/* Actions moved into content */}
              {canEdit && (
                <div className="flex items-center gap-2 pt-4">
                  {selectedNode.data.type === "action" && (
                    <Button
                      className="text-muted-foreground"
                      onClick={handleToggleEnabled}
                      size="sm"
                      variant="ghost"
                    >
                      {selectedNode.data.enabled === false ? (
                        <>
                          <EyeOff className="mr-2 size-4" />
                          Desactivado
                        </>
                      ) : (
                        <>
                          <Eye className="mr-2 size-4" />
                          Activo
                        </>
                      )}
                    </Button>
                  )}
                  <Button
                    className="text-muted-foreground"
                    onClick={() => setShowDeleteNodeAlert(true)}
                    size="sm"
                    variant="ghost"
                  >
                    <Trash2 className="mr-2 size-4" />
                    Eliminar
                  </Button>
                </div>
              )}
            </div>
          )}
        </TabsContent>
        <TabsContent
          className="flex flex-col overflow-hidden data-[state=inactive]:hidden"
          forceMount
          value="code"
        >
          {(() => {
            const triggerType = selectedNode.data.config?.triggerType as string;
            let filename = "";
            let language = "typescript";

            if (selectedNode.data.type === "trigger") {
              if (triggerType === "Schedule") {
                filename = "vercel.json";
                language = "json";
              } else if (triggerType === "Webhook") {
                const webhookPath =
                  (selectedNode.data.config?.webhookPath as string) ||
                  "/webhook";
                filename = `app/api${webhookPath}/route.ts`;
                language = "typescript";
              }
            } else {
              filename = `steps/${
                (selectedNode.data.config?.actionType as string)
                  ?.toLowerCase()
                  .replace(/\s+/g, "-")
                  .replace(/[^a-z0-9-]/g, "") || "action"
              }-step.ts`;
            }

            return (
              <>
                {filename && (
                  <div className="flex shrink-0 items-center justify-between border-b bg-muted/30 px-3 pb-2">
                    <div className="flex items-center gap-2">
                      <FileCode className="size-3.5 text-muted-foreground" />
                      <code className="text-muted-foreground text-xs">
                        {filename}
                      </code>
                    </div>
                    <Button
                      className="text-muted-foreground"
                      onClick={handleCopyCode}
                      size="sm"
                      variant="ghost"
                    >
                      <Copy className="mr-2 size-4" />
                      Copiar
                    </Button>
                  </div>
                )}
                <div className="flex-1 overflow-hidden">
                  <CodeEditor
                    height="100%"
                    language={language}
                    options={{
                      readOnly: true,
                      minimap: { enabled: false },
                      scrollBeyondLastLine: false,
                      fontSize: 13,
                      lineNumbers: "on",
                      folding: false,
                      wordWrap: "off",
                      padding: { top: 16, bottom: 16 },
                    }}
                    value={generateNodeCode(selectedNode)}
                  />
                </div>
              </>
            );
          })()}
        </TabsContent>
        {canEdit && (
          <TabsContent className="flex flex-col overflow-hidden" value="runs">
            {/* Actions in content header */}
            <div className="flex shrink-0 items-center gap-2 border-b px-4 py-2">
              <Button
                className="text-muted-foreground"
                disabled={isRefreshing}
                onClick={handleRefreshRuns}
                size="sm"
                variant="ghost"
              >
                <RefreshCw
                  className={`mr-2 size-4 ${isRefreshing ? "animate-spin" : ""}`}
                />
                Refresh
              </Button>
              <Button
                className="text-muted-foreground"
                onClick={() => setShowDeleteRunsAlert(true)}
                size="sm"
                variant="ghost"
              >
                <Eraser className="mr-2 size-4" />
                Clear All
              </Button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <WorkflowRuns
                isActive={activeTab === "runs"}
                onRefreshRef={refreshRunsRef}
              />
            </div>
          </TabsContent>
        )}
      </Tabs>

      <AlertDialog
        onOpenChange={setShowDeleteRunsAlert}
        open={showDeleteRunsAlert}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Borrar todas las ejecuciones</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete all workflow runs? This action
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteAllRuns}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        onOpenChange={setShowDeleteNodeAlert}
        open={showDeleteNodeAlert}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar paso</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Seguro que querés eliminar este paso? No se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
export const NodeConfigPanel = () => (
  <div className="hidden size-full flex-col bg-background md:flex">
    <PanelInner />
  </div>
);
