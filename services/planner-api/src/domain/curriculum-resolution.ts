/**
 * @fileoverview Fail-closed resolution of the canonical program's subject/topic
 * references to canonical curriculum identity (stable string keys).
 */

import type { CanonicalMasterProgramTask } from "@kpss/planner-program";
import type { IPlannerCurriculumProvider } from "./types.js";

export interface ResolvedCurriculumRefs {
  subjectKey: string | null;
  topicKey: string | null;
}

/**
 * A task that names a subject (and optionally a topic) MUST resolve to canonical
 * curriculum identity. When it cannot, this throws — the caller runs inside the
 * provisioning transaction, so the throw rolls the whole program back. Tasks with
 * no authored subject keep null refs (genuinely optional in the canonical program).
 */
export function resolveCanonicalRefs(
  provider: IPlannerCurriculumProvider,
  task: Pick<CanonicalMasterProgramTask, "subjectName" | "topicKey" | "title">,
): ResolvedCurriculumRefs {
  if (!task.subjectName) {
    return { subjectKey: null, topicKey: null };
  }

  const subjectKey = provider.resolveSubjectKey(task.subjectName);
  if (subjectKey === null) {
    throw new Error(
      `Kanonik müfredat çözümlenemedi: ders "${task.subjectName}" (görev "${task.title}")`,
    );
  }

  if (!task.topicKey) {
    return { subjectKey, topicKey: null };
  }

  if (!provider.hasTopic(subjectKey, task.topicKey)) {
    throw new Error(
      `Kanonik müfredat çözümlenemedi: konu "${subjectKey}::${task.topicKey}" (görev "${task.title}")`,
    );
  }

  return { subjectKey, topicKey: task.topicKey };
}
