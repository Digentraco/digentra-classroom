import type {
  EnterpriseSnapshot,
  ImplementationChecklistItem
} from "../../src/features/enterprise/types";

export interface NormalizeImplementationChecklistInput {
  checklist?: ImplementationChecklistItem[];
  fallbackChecklist: ImplementationChecklistItem[];
  tenantId: string;
}

export function normalizeImplementationChecklist(
  input: NormalizeImplementationChecklistInput
): ImplementationChecklistItem[] {
  const checklist = input.checklist?.length ? input.checklist : input.fallbackChecklist;

  return checklist.map((item) => ({
    ...item,
    tenantId: item.tenantId ?? input.tenantId,
    status: item.status ?? "not_started",
    required: item.required ?? true,
    updatedAt: item.updatedAt ?? item.completedAt
  }));
}

export function computeImplementationSummary(
  checklist: ImplementationChecklistItem[]
): EnterpriseSnapshot["implementationSummary"] {
  const total = checklist.length;
  const completed = checklist.filter((item) => item.status === "completed").length;
  const blocked = checklist.filter((item) => item.status === "blocked").length;
  const requiredRemaining = checklist.filter(
    (item) => item.required && item.status !== "completed"
  ).length;
  const nextMilestone = checklist
    .filter((item) => item.required && item.status !== "completed")
    .sort((a, b) => {
      const aTime = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    })[0]?.title;

  return {
    total,
    completed,
    blocked,
    requiredRemaining,
    percentComplete: total ? Math.round((completed / total) * 100) : 0,
    nextMilestone
  };
}
