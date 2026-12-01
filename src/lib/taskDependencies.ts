import { TaskPayload, WorkspaceRecord } from '../types/erp';

const MS_PER_DAY = 86400000;

export function isValidIsoDate(value?: string | null): value is string {
  if (!value || typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseIsoToUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function utcMsToIso(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysIso(iso: string, deltaDays: number): string {
  return utcMsToIso(parseIsoToUtcMs(iso) + deltaDays * MS_PER_DAY);
}

export function diffDaysIso(startIso: string, endIso: string): number {
  return Math.round((parseIsoToUtcMs(endIso) - parseIsoToUtcMs(startIso)) / MS_PER_DAY);
}

export function getNormalizedTaskDates(
  task: WorkspaceRecord<TaskPayload>,
  fallbackTodayIso: string
): { startDate: string; deadline: string } {
  const p = task.payload as TaskPayload;
  const hasStart = isValidIsoDate(p.startDate);
  const hasEnd = isValidIsoDate(p.deadline);

  if (hasStart && hasEnd) {
    if (p.startDate <= p.deadline) {
      return { startDate: p.startDate, deadline: p.deadline };
    }
    return { startDate: p.deadline, deadline: p.startDate };
  }

  if (hasEnd) {
    return { startDate: addDaysIso(p.deadline, -3), deadline: p.deadline };
  }

  if (hasStart) {
    return { startDate: p.startDate, deadline: addDaysIso(p.startDate, 3) };
  }

  return { startDate: fallbackTodayIso, deadline: addDaysIso(fallbackTodayIso, 5) };
}

export function getTaskDependencies(task: WorkspaceRecord<TaskPayload>): string[] {
  const raw = (task.payload as TaskPayload)?.dependsOnTaskIds;
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.filter((id): id is string => typeof id === 'string' && id.length > 0 && id !== task.id)));
}

/**
 * Checks whether making `taskId` depend on `candidatePredecessorId` would create a cycle.
 */
export function wouldCreateDependencyCycle(
  taskId: string,
  candidatePredecessorId: string,
  allTasks: WorkspaceRecord<TaskPayload>[]
): boolean {
  if (!taskId || !candidatePredecessorId) return false;
  if (taskId === candidatePredecessorId) return true;

  const byId = new Map<string, WorkspaceRecord<TaskPayload>>();
  for (const t of allTasks) byId.set(t.id, t);

  // Walk upstream from candidatePredecessorId: if we ever reach taskId, adding candidatePredecessorId creates a cycle.
  const visited = new Set<string>();
  const stack = [candidatePredecessorId];

  while (stack.length > 0) {
    const curId = stack.pop()!;
    if (curId === taskId) return true;
    if (visited.has(curId)) continue;
    visited.add(curId);
    const curTask = byId.get(curId);
    if (!curTask) continue;
    for (const predId of getTaskDependencies(curTask)) {
      if (!visited.has(predId)) stack.push(predId);
    }
  }

  return false;
}

export function getUpstreamTaskIds(
  taskId: string,
  allTasks: WorkspaceRecord<TaskPayload>[]
): Set<string> {
  const byId = new Map<string, WorkspaceRecord<TaskPayload>>();
  for (const t of allTasks) byId.set(t.id, t);

  const result = new Set<string>();
  const stack = [...(byId.get(taskId) ? getTaskDependencies(byId.get(taskId)!) : [])];

  while (stack.length > 0) {
    const id = stack.pop()!;
    if (result.has(id)) continue;
    result.add(id);
    const t = byId.get(id);
    if (t) {
      for (const predId of getTaskDependencies(t)) {
        if (!result.has(predId)) stack.push(predId);
      }
    }
  }
  return result;
}

export function getDownstreamTaskIds(
  taskId: string,
  allTasks: WorkspaceRecord<TaskPayload>[]
): Set<string> {
  const dependentsMap = new Map<string, string[]>();
  for (const t of allTasks) {
    for (const predId of getTaskDependencies(t)) {
      const list = dependentsMap.get(predId) || [];
      list.push(t.id);
      dependentsMap.set(predId, list);
    }
  }

  const result = new Set<string>();
  const stack = [...(dependentsMap.get(taskId) || [])];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (result.has(id)) continue;
    result.add(id);
    for (const depId of dependentsMap.get(id) || []) {
      if (!result.has(depId)) stack.push(depId);
    }
  }
  return result;
}

export function hasFinishToStartConflict(
  predecessor: WorkspaceRecord<TaskPayload>,
  dependent: WorkspaceRecord<TaskPayload>,
  fallbackTodayIso: string
): boolean {
  const predDates = getNormalizedTaskDates(predecessor, fallbackTodayIso);
  const depDates = getNormalizedTaskDates(dependent, fallbackTodayIso);
  // Conflict if dependent starts strictly before predecessor's deadline
  return depDates.startDate < predDates.deadline;
}
