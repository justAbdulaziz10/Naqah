import type { CallSession } from "@/domain/conversation/engine";
import { hangUp } from "@/domain/conversation/engine";
import { nowFor } from "@/domain/clock";
import type { Workspace } from "@/domain/types";

export interface AutomaticClockJump {
  from: number;
  to: number;
}

/** End a Lab-only conversation and undo its automatic time jump when the visitor leaves. */
export function cleanLabVisit(
  workspace: Workspace,
  session: CallSession | null,
  automaticJump: AutomaticClockJump | null,
): Workspace {
  let clean = workspace;
  if (automaticJump && clean.clockOffsetMs === automaticJump.to) {
    clean = { ...clean, clockOffsetMs: automaticJump.from };
  }
  if (session && !session.done) {
    const result = hangUp(session, clean, nowFor(clean));
    if (result.commit) clean = result.commit(clean);
  }
  return clean;
}
