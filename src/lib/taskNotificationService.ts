import { formatUKDate } from './formatters';
import {
  diffDaysIso,
  getExplicitTaskDependencies,
  isTaskStartBlocked,
  isValidIsoDate,
} from './taskDependencies';
import { NotificationRecord, TaskPayload, WorkspaceRecord } from '../types/erp';

export type TaskNotificationKind =
  | 'status'
  | 'subtask'
  | 'assignment'
  | 'predecessor'
  | 'overdue';

export type TaskNotificationType =
  | 'Sub-task Added'
  | 'Task Status Change'
  | 'Task Assignment'
  | 'Predecessor Completed'
  | 'Task Overdue';

export interface OutgoingTaskNotification {
  kind: TaskNotificationKind;
  type: TaskNotificationType;
  title: string;
  message: string;
  department: string;
  assignee: string;
  taskId: string;
  dedupeKey: string;
  ledgerKey?: string;
}

const OVERDUE_LEDGER_STORAGE_KEY = 'inhire_task_overdue_ledger_v1';

export function clipNotificationText(text: string, maxLength: number): string {
  const clean = (text || '').trim();
  if (clean.length <= maxLength) return clean;
  if (maxLength <= 1) return clean.slice(0, maxLength);
  return `${clean.slice(0, maxLength - 1)}…`;
}

export function loadOverdueNotificationLedger(): Set<string> {
  try {
    const raw = localStorage.getItem(OVERDUE_LEDGER_STORAGE_KEY);
    if (!raw) return new Set<string>();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set<string>(parsed.filter((v): v is string => typeof v === 'string'));
    }
  } catch {
    // Ignore storage read errors
  }
  return new Set<string>();
}

export function saveOverdueNotificationLedger(ledger: Set<string>): void {
  try {
    // Keep bounded so localStorage stays lean
    const entries = Array.from(ledger).slice(-300);
    localStorage.setItem(OVERDUE_LEDGER_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage write errors
  }
}

export function getNotificationMillis(createdAt: unknown): number {
  if (!createdAt) return 0;
  if (typeof (createdAt as { toMillis?: () => number })?.toMillis === 'function') {
    return (createdAt as { toMillis: () => number }).toMillis();
  }
  if (createdAt instanceof Date) return createdAt.getTime();
  if (typeof createdAt === 'string') {
    const parsed = Date.parse(createdAt);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * Generates notifications for all active downstream tasks whose predecessor just transitioned to Completed.
 */
export function buildDownstreamAlertsForCompletedPredecessor(params: {
  completedTaskId: string;
  completedTaskTitle: string;
  allTasks: WorkspaceRecord<TaskPayload>[];
  getEffectiveStatus: (task: WorkspaceRecord<TaskPayload>) => string;
}): OutgoingTaskNotification[] {
  const { completedTaskId, completedTaskTitle, allTasks, getEffectiveStatus } = params;

  const statusLookup = (item: WorkspaceRecord<TaskPayload>) =>
    item.id === completedTaskId ? 'Completed' : getEffectiveStatus(item);

  const alerts: OutgoingTaskNotification[] = [];

  for (const downstream of allTasks) {
    if (downstream.id === completedTaskId) continue;
    const st = getEffectiveStatus(downstream);
    if (st === 'Completed' || st === 'Cancelled') continue;

    const deps = getExplicitTaskDependencies(downstream);
    if (!deps.some((d) => d.predecessorTaskId === completedTaskId)) continue;

    const dp = downstream.payload as TaskPayload;
    const assignee = (dp.assignedTo || 'Team Member').trim();
    const department = clipNotificationText(dp.department || 'Management', 80);

    const stillBlocked = isTaskStartBlocked(downstream, allTasks, statusLookup);
    const remainingCount = deps.filter((d) => {
      if (d.enforceBlocking === false || d.predecessorTaskId === completedTaskId) return false;
      const pred = allTasks.find((t) => t.id === d.predecessorTaskId);
      return Boolean(pred) && statusLookup(pred!) !== 'Completed';
    }).length;

    if (!stillBlocked) {
      const title = clipNotificationText(`Task Unblocked: ${downstream.title}`, 180);
      const message = clipNotificationText(
        `Assigned to ${assignee} · Predecessor "${completedTaskTitle}" is now Completed — this task is unblocked and ready to start.`,
        500
      );
      alerts.push({
        kind: 'predecessor',
        type: 'Predecessor Completed',
        title,
        message,
        department,
        assignee,
        taskId: downstream.id,
        dedupeKey: `pred-done::${completedTaskId}::${downstream.id}`,
      });
    } else {
      const title = clipNotificationText(`Predecessor Completed: ${downstream.title}`, 180);
      const message = clipNotificationText(
        `Assigned to ${assignee} · Predecessor "${completedTaskTitle}" was completed (${remainingCount} remaining blocking predecessor${remainingCount === 1 ? '' : 's'}).`,
        500
      );
      alerts.push({
        kind: 'predecessor',
        type: 'Predecessor Completed',
        title,
        message,
        department,
        assignee,
        taskId: downstream.id,
        dedupeKey: `pred-done::${completedTaskId}::${downstream.id}`,
      });
    }
  }

  return alerts;
}

/**
 * Evaluates all active tasks against todayIso and builds deduplicated Overdue Task alerts
 * for assigned team members.
 */
export function buildOverdueTaskAlerts(params: {
  tasks: WorkspaceRecord<TaskPayload>[];
  todayIso: string;
  existingNotifications: NotificationRecord[];
  dispatchedLedger: Set<string>;
  getEffectiveStatus: (task: WorkspaceRecord<TaskPayload>) => string;
}): { alerts: OutgoingTaskNotification[]; newlyMarkedLedgerKeys: string[] } {
  const {
    tasks,
    todayIso,
    existingNotifications,
    dispatchedLedger,
    getEffectiveStatus,
  } = params;

  const alerts: OutgoingTaskNotification[] = [];
  const newlyMarkedLedgerKeys: string[] = [];

  for (const task of tasks) {
    const status = getEffectiveStatus(task);
    if (status === 'Completed' || status === 'Cancelled') continue;

    const p = task.payload as TaskPayload;
    if (!isValidIsoDate(p.deadline) || p.deadline >= todayIso) continue;

    const ledgerKey = `${task.id}::${p.deadline}`;
    if (dispatchedLedger.has(ledgerKey)) continue;

    const expectedTitle = clipNotificationText(`Task Overdue: ${task.title}`, 180);
    const formattedDue = formatUKDate(p.deadline);

    // Check existing Firestore notifications so reload/other tabs don't re-create duplicate alerts
    const alreadyExistsInFirestore = existingNotifications.some(
      (n) =>
        n.linkModule === 'team-tasks' &&
        n.type === 'Task Overdue' &&
        n.title === expectedTitle &&
        n.message.includes(formattedDue)
    );

    if (alreadyExistsInFirestore) {
      newlyMarkedLedgerKeys.push(ledgerKey);
      continue;
    }

    const daysOverdue = Math.max(1, diffDaysIso(p.deadline, todayIso));
    const assignee = (p.assignedTo || 'Team Member').trim();
    const department = clipNotificationText(p.department || 'Management', 80);

    const message = clipNotificationText(
      `Assigned to ${assignee} · Due ${formattedDue} (${daysOverdue} day${
        daysOverdue === 1 ? '' : 's'
      } overdue). Current status: ${status}.`,
      500
    );

    alerts.push({
      kind: 'overdue',
      type: 'Task Overdue',
      title: expectedTitle,
      message,
      department,
      assignee,
      taskId: task.id,
      dedupeKey: `overdue::${ledgerKey}`,
      ledgerKey,
    });
    newlyMarkedLedgerKeys.push(ledgerKey);
  }

  return { alerts, newlyMarkedLedgerKeys };
}

export function extractTaskTitleFromNotification(title: string): string | null {
  const idx = title.indexOf(': ');
  if (idx === -1) return null;
  return title.slice(idx + 2).trim();
}
