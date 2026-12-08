import type { Workspace } from "@/domain/types";

export interface CallTimePreview {
  original: string;
  preview: string;
}

/** Restore the Settings try-it only if the schedule still has the value that preview wrote. */
export function restoreCallTimePreview(workspace: Workspace, preview: CallTimePreview): Workspace {
  if (workspace.settings.callSchedule?.time !== preview.preview) return workspace;
  return {
    ...workspace,
    settings: {
      ...workspace.settings,
      callSchedule: {
        day: workspace.settings.callSchedule.day,
        time: preview.original,
      },
    },
  };
}
