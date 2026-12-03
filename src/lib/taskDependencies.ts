import { TaskDependency, TaskPayload, WorkspaceRecord } from '../types/erp';

const MS_PER_DAY = 86400000;

export const DEPENDENCY_GUARDED_STATUSES = ['In Progress', 'Under Review', 'Completed'] as const;

export interface ResolvedTaskDependency {
  dependency: TaskDependency;
  predecessor?: WorkspaceRecord<TaskPayload>;
  predecessorStatus: string;
  isCompleted: boolean;
  isBlocking: boolean;
}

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

export function normalizeDependencyLists(
  dependencies?: TaskDependency[],
  dependsOnTaskIds?: string[],
  selfTaskId?: string
): { dependencies: TaskDependency[]; dependsOnTaskIds: string[] } {
  const byPredId = new Map<string, TaskDependency>();

  if (Array.isArray(dependencies)) {
    for (const dep of dependencies) {
      if (!dep || typeof dep.predecessorTaskId !== 'string') continue;
      const predId = dep.predecessorTaskId.trim();
      if (!predId || (selfTaskId && predId === selfTaskId)) continue;
      byPredId.set(predId, {
        predecessorTaskId: predId,
        type: 'finish_to_start',
        enforceBlocking: dep.enforceBlocking !== false,
      });
    }
  }

  if (Array.isArray(dependsOnTaskIds)) {
    for (const rawId of dependsOnTaskIds) {
      if (typeof rawId !== 'string') continue;
      const predId = rawId.trim();
      if (!predId || (selfTaskId && predId === selfTaskId)) continue;
      if (!byPredId.has(predId)) {
        byPredId.set(predId, {
          predecessorTaskId: predId,
          type: 'finish_to_start',
          enforceBlocking: true,
        });
      }
    }
  }

  const normalizedDeps = Array.from(byPredId.values());
  return {
    dependencies: normalizedDeps,
    dependsOnTaskIds: normalizedDeps.map((d) => d.predecessorTaskId),
  };
}

export function getExplicitTaskDependencies(
  task: WorkspaceRecord<TaskPayload>
): TaskDependency[] {
  const payload = task.payload as TaskPayload | undefined;
  return normalizeDependencyLists(
    payload?.dependencies,
    payload?.dependsOnTaskIds,
    task.id
  ).dependencies;
}

export function getTaskDependencies(task: WorkspaceRecord<TaskPayload>): string[] {
  return getExplicitTaskDependencies(task).map((d) => d.predecessorTaskId);
}

export function resolveTaskDependencies(
  dependencies: TaskDependency[],
  allTasks: WorkspaceRecord<TaskPayload>[],
  getEffectiveStatus: (task: WorkspaceRecord<TaskPayload>) => string
): ResolvedTaskDependency[] {
  const byId = new Map<string, WorkspaceRecord<TaskPayload>>();
  for (const t of allTasks) byId.set(t.id, t);

  return dependencies.map((dep) => {
    const predecessor = byId.get(dep.predecessorTaskId);
    const predecessorStatus = predecessor ? getEffectiveStatus(predecessor) : 'Missing';
    const isCompleted = predecessor ? predecessorStatus === 'Completed' : true;
    const isBlocking = dep.enforceBlocking !== false && Boolean(predecessor) && !isCompleted;
    return {
      dependency: dep,
      predecessor,
      predecessorStatus,
      isCompleted,
      isBlocking,
    };
  });
}

export function getBlockingPredecessors(
  task: WorkspaceRecord<TaskPayload>,
  allTasks: WorkspaceRecord<TaskPayload>[],
  getEffectiveStatus: (task: WorkspaceRecord<TaskPayload>) => string
): ResolvedTaskDependency[] {
  const deps = getExplicitTaskDependencies(task);
  return resolveTaskDependencies(deps, allTasks, getEffectiveStatus).filter((r) => r.isBlocking);
}

export function isTaskStartBlocked(
  task: WorkspaceRecord<TaskPayload>,
  allTasks: WorkspaceRecord<TaskPayload>[],
  getEffectiveStatus: (task: WorkspaceRecord<TaskPayload>) => string
): boolean {
  const status = getEffectiveStatus(task);
  if (status === 'Completed' || status === 'Cancelled') return false;
  return getBlockingPredecessors(task, allTasks, getEffectiveStatus).length > 0;
}

export function validateStatusAgainstDependencies(
  taskTitle: string,
  nextStatus: string,
  dependencies: TaskDependency[],
  allTasks: WorkspaceRecord<TaskPayload>[],
  getEffectiveStatus: (task: WorkspaceRecord<TaskPayload>) => string
): { allowed: true } | { allowed: false; reason: string; blocking: ResolvedTaskDependency[] } {
  if (!(DEPENDENCY_GUARDED_STATUSES as readonly string[]).includes(nextStatus)) {
    return { allowed: true };
  }
  const blocking = resolveTaskDependencies(dependencies, allTasks, getEffectiveStatus).filter(
    (r) => r.isBlocking
  );
  if (blocking.length === 0) {
    return { allowed: true };
  }
  const predNames = blocking
    .slice(0, 2)
    .map((b) => `"${b.predecessor?.title || b.dependency.predecessorTaskId}" (${b.predecessorStatus})`)
    .join(', ');
  const extra = blocking.length > 2 ? ` and ${blocking.length - 2} more` : '';
  return {
    allowed: false,
    blocking,
    reason: `Cannot move "${taskTitle || 'this task'}" to ${nextStatus}: blocked until predecessor ${predNames}${extra} is Completed.`,
  };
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
  return depDates.startDate < predDates.deadline;
}

const DEFAULT_WORK_HOURS_PER_DAY = 6;

export function estimateDurationDaysFromHours(estimatedHours?: number): number {
  const numeric = typeof estimatedHours === 'number' && Number.isFinite(estimatedHours) ? estimatedHours : 0;
  if (numeric <= 0) return 1;
  return Math.max(1, Math.ceil(numeric / DEFAULT_WORK_HOURS_PER_DAY));
}

export function estimateTaskDurationDays(
  startDate?: string | null,
  deadline?: string | null,
  estimatedHours?: number
): number {
  if (isValidIsoDate(startDate) && isValidIsoDate(deadline)) {
    return Math.max(1, Math.abs(diffDaysIso(startDate, deadline)) + 1);
  }
  if (typeof estimatedHours === 'number' && Number.isFinite(estimatedHours) && estimatedHours > 0) {
    return estimateDurationDaysFromHours(estimatedHours);
  }
  return 4;
}

export interface DrivingPredecessorInfo {
  id: string;
  title: string;
  status: string;
  finishDate: string;
}

export interface OptimalScheduleSuggestion {
  suggestedStartDate: string;
  suggestedDeadline: string;
  durationDays: number;
  hoursBasedDays: number;
  drivingPredecessor: DrivingPredecessorInfo | null;
  hasConflictWithCurrent: boolean;
  differsFromCurrent: boolean;
  reason: string;
}

function getPredecessorEffectiveFinish(
  predStatus: string,
  predDeadlineIso: string,
  todayIso: string
): string | null {
  if (predStatus === 'Cancelled') return null;
  if (predStatus === 'Completed') {
    // Completed predecessors release downstream tasks immediately once done (capped at today if completed early)
    return predDeadlineIso <= todayIso ? predDeadlineIso : todayIso;
  }
  // Incomplete predecessors cannot finish earlier than today
  return predDeadlineIso >= todayIso ? predDeadlineIso : todayIso;
}

export function suggestOptimalTaskSchedule(params: {
  taskId?: string;
  status?: string;
  startDate?: string | null;
  deadline?: string | null;
  estimatedHours?: number;
  dependencies: TaskDependency[];
  allTasks: WorkspaceRecord<TaskPayload>[];
  todayIso: string;
  getEffectiveStatus: (task: WorkspaceRecord<TaskPayload>) => string;
}): OptimalScheduleSuggestion {
  const {
    taskId,
    status = 'To Do',
    startDate,
    deadline,
    estimatedHours,
    dependencies,
    allTasks,
    todayIso,
    getEffectiveStatus,
  } = params;

  const durationDays = estimateTaskDurationDays(startDate, deadline, estimatedHours);
  const hoursBasedDays = estimateDurationDaysFromHours(estimatedHours);

  const byId = new Map<string, WorkspaceRecord<TaskPayload>>();
  for (const t of allTasks) byId.set(t.id, t);

  const normalized = normalizeDependencyLists(dependencies, undefined, taskId);
  let drivingPredecessor: DrivingPredecessorInfo | null = null;
  let hasConflictWithCurrent = false;

  for (const dep of normalized.dependencies) {
    const pred = byId.get(dep.predecessorTaskId);
    if (!pred) continue;
    const predStatus = getEffectiveStatus(pred);
    const predDates = getNormalizedTaskDates(pred, todayIso);
    const effectiveFinish = getPredecessorEffectiveFinish(predStatus, predDates.deadline, todayIso);
    if (!effectiveFinish) continue;

    if (
      predStatus !== 'Completed' &&
      isValidIsoDate(startDate) &&
      startDate < predDates.deadline
    ) {
      hasConflictWithCurrent = true;
    }

    if (!drivingPredecessor || effectiveFinish > drivingPredecessor.finishDate) {
      drivingPredecessor = {
        id: pred.id,
        title: pred.title,
        status: predStatus,
        finishDate: effectiveFinish,
      };
    }
  }

  let suggestedStartDate = todayIso;
  let reason = 'No unfinished predecessors · Ready to start today';

  if (drivingPredecessor) {
    const dayAfterPredecessor = addDaysIso(drivingPredecessor.finishDate, 1);
    const isUnstarted = status === 'To Do' || status === 'Blocked';
    if (dayAfterPredecessor >= todayIso || !isUnstarted) {
      suggestedStartDate = dayAfterPredecessor;
    } else {
      suggestedStartDate = todayIso;
    }

    if (drivingPredecessor.status === 'Completed') {
      reason = `Predecessor "${drivingPredecessor.title}" completed · Ready to start ${
        suggestedStartDate === todayIso ? 'today' : 'after completion'
      }`;
    } else {
      reason = `Starts after "${drivingPredecessor.title}" finishes (${drivingPredecessor.finishDate})`;
    }
  } else if (status === 'In Progress' || status === 'Under Review') {
    if (isValidIsoDate(startDate)) {
      suggestedStartDate = startDate;
      reason = 'In progress with no blocking predecessors · Keep current start date';
    }
  } else if (isValidIsoDate(startDate) && startDate > todayIso) {
    suggestedStartDate = startDate;
    reason = 'No predecessors · Scheduled window is conflict-free';
  }

  const suggestedDeadline = addDaysIso(suggestedStartDate, Math.max(0, durationDays - 1));
  const currentStartValid = isValidIsoDate(startDate) ? startDate : '';
  const currentDeadlineValid = isValidIsoDate(deadline) ? deadline : '';
  const differsFromCurrent =
    suggestedStartDate !== currentStartValid || suggestedDeadline !== currentDeadlineValid;

  return {
    suggestedStartDate,
    suggestedDeadline,
    durationDays,
    hoursBasedDays,
    drivingPredecessor,
    hasConflictWithCurrent,
    differsFromCurrent,
    reason,
  };
}

export interface ScheduledTaskProposal {
  task: WorkspaceRecord<TaskPayload>;
  currentStartDate: string;
  currentDeadline: string;
  suggestedStartDate: string;
  suggestedDeadline: string;
  durationDays: number;
  drivingPredecessor: DrivingPredecessorInfo | null;
  hadConflict: boolean;
  reason: string;
}

export function computeOptimalSchedulePlan(
  allTasks: WorkspaceRecord<TaskPayload>[],
  todayIso: string,
  getEffectiveStatus: (task: WorkspaceRecord<TaskPayload>) => string,
  targetTaskIds?: Set<string>
): ScheduledTaskProposal[] {
  const byId = new Map<string, WorkspaceRecord<TaskPayload>>();
  for (const t of allTasks) byId.set(t.id, t);

  // Build DAG adjacency and in-degrees across all tasks so upstream anchors propagate accurately
  const inDegree = new Map<string, number>();
  const dependentsMap = new Map<string, string[]>();

  for (const t of allTasks) {
    inDegree.set(t.id, 0);
    dependentsMap.set(t.id, []);
  }

  for (const t of allTasks) {
    const preds = getTaskDependencies(t).filter((predId) => byId.has(predId));
    inDegree.set(t.id, preds.length);
    for (const predId of preds) {
      const list = dependentsMap.get(predId) || [];
      list.push(t.id);
      dependentsMap.set(predId, list);
    }
  }

  const queue: string[] = [];
  for (const t of allTasks) {
    if ((inDegree.get(t.id) || 0) === 0) queue.push(t.id);
  }

  // Deterministic tie-breaking by current normalized startDate
  queue.sort((a, b) => {
    const da = getNormalizedTaskDates(byId.get(a)!, todayIso);
    const db = getNormalizedTaskDates(byId.get(b)!, todayIso);
    return da.startDate.localeCompare(db.startDate);
  });

  const topoOrder: string[] = [];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const curId = queue.shift()!;
    if (visited.has(curId)) continue;
    visited.add(curId);
    topoOrder.push(curId);
    for (const nextId of dependentsMap.get(curId) || []) {
      const nextDeg = (inDegree.get(nextId) || 0) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg <= 0 && !visited.has(nextId)) {
        queue.push(nextId);
      }
    }
  }

  // Append any remaining nodes gracefully if legacy cycles exist
  for (const t of allTasks) {
    if (!visited.has(t.id)) topoOrder.push(t.id);
  }

  const projectedFinishById = new Map<string, string | null>();
  const proposals: ScheduledTaskProposal[] = [];

  for (const id of topoOrder) {
    const task = byId.get(id);
    if (!task) continue;
    const p = task.payload as TaskPayload;
    const status = getEffectiveStatus(task);
    const currentDates = getNormalizedTaskDates(task, todayIso);

    if (status === 'Completed' || status === 'Cancelled') {
      projectedFinishById.set(
        task.id,
        getPredecessorEffectiveFinish(status, currentDates.deadline, todayIso)
      );
      continue;
    }

    const durationDays = estimateTaskDurationDays(p.startDate, p.deadline, p.estimatedHours);
    const predIds = getTaskDependencies(task).filter((predId) => byId.has(predId));

    let drivingPredecessor: DrivingPredecessorInfo | null = null;
    let hadConflict = false;

    for (const predId of predIds) {
      const pred = byId.get(predId)!;
      const predStatus = getEffectiveStatus(pred);
      const predOrigDates = getNormalizedTaskDates(pred, todayIso);
      const projectedFinish =
        projectedFinishById.get(predId) ??
        getPredecessorEffectiveFinish(predStatus, predOrigDates.deadline, todayIso);

      if (!projectedFinish) continue;

      if (predStatus !== 'Completed' && currentDates.startDate < predOrigDates.deadline) {
        hadConflict = true;
      }

      if (!drivingPredecessor || projectedFinish > drivingPredecessor.finishDate) {
        drivingPredecessor = {
          id: pred.id,
          title: pred.title,
          status: predStatus,
          finishDate: projectedFinish,
        };
      }
    }

    const isUnstarted = status === 'To Do' || status === 'Blocked';
    let suggestedStartDate = currentDates.startDate;
    let reason = '';

    if (drivingPredecessor) {
      const afterPred = addDaysIso(drivingPredecessor.finishDate, 1);
      if (isUnstarted) {
        suggestedStartDate = afterPred >= todayIso ? afterPred : todayIso;
      } else {
        // Active task: only push forward if dependency finishes after current start
        suggestedStartDate =
          afterPred > currentDates.startDate ? afterPred : currentDates.startDate;
      }
      reason =
        drivingPredecessor.status === 'Completed'
          ? `Unblocked by "${drivingPredecessor.title}" · Ready ${
              suggestedStartDate === todayIso ? 'today' : suggestedStartDate
            }`
          : `Chains after "${drivingPredecessor.title}" (finishes ${drivingPredecessor.finishDate})`;
    } else if (isUnstarted && currentDates.startDate < todayIso) {
      suggestedStartDate = todayIso;
      reason = 'Overdue unstarted window · Reschedule to start today';
    }

    const suggestedDeadline = addDaysIso(suggestedStartDate, Math.max(0, durationDays - 1));
    projectedFinishById.set(
      task.id,
      suggestedDeadline >= todayIso ? suggestedDeadline : todayIso
    );

    const isInTargetScope = !targetTaskIds || targetTaskIds.has(task.id);
    if (
      isInTargetScope &&
      (suggestedStartDate !== currentDates.startDate ||
        suggestedDeadline !== currentDates.deadline)
    ) {
      proposals.push({
        task,
        currentStartDate: currentDates.startDate,
        currentDeadline: currentDates.deadline,
        suggestedStartDate,
        suggestedDeadline,
        durationDays,
        drivingPredecessor,
        hadConflict,
        reason: reason || `Optimal ${durationDays}d window`,
      });
    }
  }

  return proposals;
}

