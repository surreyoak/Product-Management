import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GitBranch,
  GripVertical,
  Image as ImageIcon,
  Link2,
  Lock,
  Minus,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { CreateTeamAccountModal } from '../CreateTeamAccountModal';
import {
  DEPARTMENTS,
  DepartmentName,
  ProjectMilestone,
  ProjectPayload,
  TaskAttachment,
  TaskAttachmentCategory,
  TaskChecklistItem,
  TaskDependency,
  TaskPayload,
  WorkspaceRecord,
} from '../../types/erp';
import { formatGBP, formatUKDate, formatUKDateTime } from '../../lib/formatters';
import {
  buildTeamRoster,
  isTaskAssignedToMember,
  isTaskAssignedToUser,
  isTaskCreatedByUser,
} from '../../lib/teamRoster';
import {
  ACCEPTED_FILE_INPUT_ATTR,
  createLinkAttachment,
  createRepositoryAttachment,
  deleteTaskAttachmentStorage,
  downloadTaskAttachment,
  fetchTaskAttachmentBlob,
  formatFileSize,
  guessAttachmentCategory,
  isPreviewableImage,
  isTextPreviewable,
  readSmallImageDataUrl,
  uploadTaskFile,
} from '../../lib/taskFileService';
import {
  addDaysIso,
  DEPENDENCY_GUARDED_STATUSES,
  estimateDurationDaysFromHours,
  getExplicitTaskDependencies,
  getNormalizedTaskDates,
  getTaskDependencies,
  hasFinishToStartConflict,
  isTaskStartBlocked,
  normalizeDependencyLists,
  resolveTaskDependencies,
  suggestOptimalTaskSchedule,
  validateStatusAgainstDependencies,
  wouldCreateDependencyCycle,
} from '../../lib/taskDependencies';
import {
  buildDownstreamAlertsForCompletedPredecessor,
  buildOverdueTaskAlerts,
  clipNotificationText,
  extractTaskTitleFromNotification,
  getNotificationMillis,
  loadOverdueNotificationLedger,
  saveOverdueNotificationLedger,
  TaskNotificationKind,
  TaskNotificationType,
} from '../../lib/taskNotificationService';
import { TaskGanttTimeline } from './TaskGanttTimeline';
import { ModuleHeader } from '../ui/ModuleHeader';
import { Modal } from '../ui/Modal';

const TASK_STATUSES = ['To Do', 'In Progress', 'Under Review', 'Blocked', 'Completed', 'Cancelled'];
const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
type TaskPriorityLevel = (typeof TASK_PRIORITIES)[number];

const PRIORITY_WEIGHT: Record<TaskPriorityLevel, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

function normalizePriority(raw?: string): TaskPriorityLevel {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'critical' || val === 'urgent') return 'Critical';
  if (val === 'high') return 'High';
  if (val === 'low') return 'Low';
  return 'Medium';
}

const PRIORITY_STYLE: Record<
  TaskPriorityLevel,
  { box: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  Critical: {
    box: 'bg-rose-50 text-rose-800 border-rose-200',
    Icon: AlertOctagon,
  },
  High: {
    box: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: ArrowUp,
  },
  Medium: {
    box: 'bg-[#F5F1E8] text-[#14263D] border-[#C6A66B]/45',
    Icon: Minus,
  },
  Low: {
    box: 'bg-slate-50 text-slate-600 border-[#E5E8EE]',
    Icon: ArrowDown,
  },
};

function PriorityTag({
  priority,
  onChange,
  ariaLabel,
}: {
  priority?: string;
  onChange?: (next: TaskPriorityLevel) => void;
  ariaLabel?: string;
}) {
  const level = normalizePriority(priority);
  const { box, Icon } = PRIORITY_STYLE[level];

  if (!onChange) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap ${box}`}
      >
        <Icon className="w-3 h-3 shrink-0" />
        <span>{level}</span>
      </span>
    );
  }

  return (
    <div
      className={`relative inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors hover:brightness-95 ${box}`}
      onClick={(e) => e.stopPropagation()}
      title="Change task priority"
    >
      <Icon className="w-3 h-3 shrink-0 pointer-events-none" />
      <span className="pointer-events-none">{level}</span>
      <select
        aria-label={ariaLabel || `Priority: ${level}`}
        value={level}
        onChange={(e) => onChange(e.target.value as TaskPriorityLevel)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      >
        {TASK_PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>
    </div>
  );
}

function toIsoToday(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseHoursInput(raw: string | number | undefined): number {
  const num = typeof raw === 'number' ? raw : parseFloat(String(raw ?? ''));
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

function formatHoursSpent(hours?: number): string {
  const safe = parseHoursInput(hours);
  return `${Number(safe.toFixed(2))}h`;
}

function getSubtasksTimeSpent(checklist?: TaskChecklistItem[]): number {
  if (!Array.isArray(checklist)) return 0;
  const total = checklist.reduce(
    (sum, item) => sum + parseHoursInput(item.timeSpentHours),
    0
  );
  return Math.round(total * 100) / 100;
}

function recalculateTaskActualHours(
  prevActualHours: number | undefined,
  prevChecklist: TaskChecklistItem[],
  nextChecklist: TaskChecklistItem[]
): number {
  const prevSubSum = getSubtasksTimeSpent(prevChecklist);
  const nextSubSum = getSubtasksTimeSpent(nextChecklist);
  const baselineHours = Math.max(0, parseHoursInput(prevActualHours) - prevSubSum);
  return Math.max(0, Math.round((baselineHours + nextSubSum) * 100) / 100);
}

function sanitizeChecklistForSave(checklist?: TaskChecklistItem[]): TaskChecklistItem[] {
  if (!Array.isArray(checklist)) return [];
  return checklist.map((item) => {
    const hours = parseHoursInput(item.timeSpentHours);
    return {
      ...(item.id ? { id: item.id } : {}),
      label: item.label,
      done: Boolean(item.done),
      ...(item.assignee ? { assignee: item.assignee } : {}),
      ...(item.dueDate ? { dueDate: item.dueDate } : {}),
      ...(hours > 0 ? { timeSpentHours: hours } : {}),
    };
  });
}

interface TaskToastAlert {
  id: string;
  kind: TaskNotificationKind;
  title: string;
  message: string;
  assignee: string;
  department: string;
  taskId?: string;
}

export function TeamTasksView() {
  const {
    records,
    usersList,
    notifications,
    isLoading: workspaceLoading,
    createRecord,
    updateRecord,
    deleteRecord,
    pushNotification,
    markNotificationRead,
  } = useWorkspace();
  const { profile, firebaseUser, effectiveRole, getIdToken } = useAuth();

  const isExecutiveAssigner =
    effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager';

  const [viewMode, setViewMode] = useState<'kanban' | 'list' | 'gantt' | 'projects' | 'employees'>('kanban');
  const [filterScope, setFilterScope] = useState<'all' | 'mine' | 'created' | 'overdue' | 'blocked'>('all');
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [memberFilter, setMemberFilter] = useState<string>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriorityLevel>('All');
  const [sortBy, setSortBy] = useState<'priority' | 'deadline'>('priority');

  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<string | null>(null);
  const [optimisticStatuses, setOptimisticStatuses] = useState<Record<string, string>>({});
  const [boardError, setBoardError] = useState<string | null>(null);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkspaceRecord<TaskPayload> | null>(null);
  const [savingTask, setSavingTask] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [newChecklistItem, setNewChecklistItem] = useState('');
  const [newChecklistAssignee, setNewChecklistAssignee] = useState('');
  const [newChecklistDueDate, setNewChecklistDueDate] = useState('');
  const [newChecklistHours, setNewChecklistHours] = useState('');
  const [estimatedHoursDraft, setEstimatedHoursDraft] = useState<string | null>(null);
  const [actualHoursDraft, setActualHoursDraft] = useState<string | null>(null);
  const [modalSubtaskHoursDrafts, setModalSubtaskHoursDrafts] = useState<Record<string, string>>({});
  const [newComment, setNewComment] = useState('');

  // Inline sub-task drawers on Kanban & Task List
  const [expandedSubtasks, setExpandedSubtasks] = useState<Record<string, boolean>>({});
  const [inlineSubtaskDrafts, setInlineSubtaskDrafts] = useState<Record<string, string>>({});
  const [inlineSubtaskNewHours, setInlineSubtaskNewHours] = useState<Record<string, string>>({});
  const [inlineSubtaskHoursDrafts, setInlineSubtaskHoursDrafts] = useState<Record<string, string>>({});

  // File-handling service state (Firebase Storage bucket)
  const taskFileInputRef = useRef<HTMLInputElement>(null);
  const boardFileInputRef = useRef<HTMLInputElement>(null);
  const boardUploadTaskRef = useRef<WorkspaceRecord<TaskPayload> | null>(null);
  const [attachmentSourceTab, setAttachmentSourceTab] = useState<'upload' | 'repository' | 'link'>('upload');
  const [attachmentCategory, setAttachmentCategory] = useState<TaskAttachmentCategory>('Document');
  const [attachmentNote, setAttachmentNote] = useState('');
  const [syncToRepo, setSyncToRepo] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ fileName: string; percent: number } | null>(null);
  const [expandedAttachments, setExpandedAttachments] = useState<Record<string, boolean>>({});
  const [boardUploadingTaskId, setBoardUploadingTaskId] = useState<string | null>(null);
  const [fileDropActive, setFileDropActive] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [selectedRepoDocId, setSelectedRepoDocId] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [previewData, setPreviewData] = useState<{
    attachment: TaskAttachment;
    blobUrl?: string;
    textContent?: string;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<WorkspaceRecord<ProjectPayload> | null>(null);
  const [savingProject, setSavingProject] = useState(false);
  const [milestoneModalOpen, setMilestoneModalOpen] = useState(false);
  const [milestoneProject, setMilestoneProject] = useState<WorkspaceRecord<ProjectPayload> | null>(null);
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [savingMilestone, setSavingMilestone] = useState(false);
  const [savingComment, setSavingComment] = useState(false);
  const [newDependencyId, setNewDependencyId] = useState('');
  const [newDependencyEnforce, setNewDependencyEnforce] = useState(true);

  // Task Notification & Toast Alert System
  const [toasts, setToasts] = useState<TaskToastAlert[]>([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertsScope, setAlertsScope] = useState<'mine' | 'all'>('mine');
  const [liveTodayIso, setLiveTodayIso] = useState<string>(() => toIsoToday(0));
  const alertsContainerRef = useRef<HTMLDivElement>(null);
  const seenNotifIdsRef = useRef<Set<string> | null>(null);
  const recentLocalToastKeysRef = useRef<Map<string, number>>(new Map());
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const prevTaskStatusesRef = useRef<Map<string, string> | null>(null);
  const recentPredDispatchRef = useRef<Map<string, number>>(new Map());
  const overdueLedgerRef = useRef<Set<string>>(loadOverdueNotificationLedger());
  const [projectForm, setProjectForm] = useState({
    title: '',
    description: '',
    startDate: toIsoToday(0),
    endDate: toIsoToday(45),
    budgetGbp: 5000,
    status: 'In Progress',
  });
  const [milestoneForm, setMilestoneForm] = useState<Omit<ProjectMilestone, 'id'>>({
    name: '',
    windowLabel: 'Phase 1',
    startDate: toIsoToday(0),
    endDate: toIsoToday(14),
    owner: '',
    progressPct: 0,
    status: 'Not Started',
  });

  useEffect(() => {
    return () => {
      if (previewData?.blobUrl && previewData.blobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewData.blobUrl);
      }
    };
  }, [previewData]);

  useEffect(() => {
    return () => {
      toastTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      toastTimersRef.current.clear();
    };
  }, []);

  // Keep liveTodayIso ticking every 60s and on tab focus for real-time overdue detection
  useEffect(() => {
    const syncDate = () => {
      const current = toIsoToday(0);
      setLiveTodayIso((prev) => (prev === current ? prev : current));
    };
    const intervalId = window.setInterval(syncDate, 60000);
    const onFocus = () => syncDate();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncDate();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        alertsOpen &&
        alertsContainerRef.current &&
        !alertsContainerRef.current.contains(e.target as Node)
      ) {
        setAlertsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [alertsOpen]);

  const dismissToast = (toastId: string) => {
    const timer = toastTimersRef.current.get(toastId);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(toastId);
    }
    setToasts((prev) => prev.filter((item) => item.id !== toastId));
  };

  const enqueueToast = (alert: Omit<TaskToastAlert, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...alert, id }, ...prev].slice(0, 4));
    const timerId = window.setTimeout(() => {
      toastTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 6500);
    toastTimersRef.current.set(id, timerId);
  };

  const taskAlerts = useMemo(() => {
    return notifications
      .filter((n) => n.linkModule === 'team-tasks')
      .sort((a, b) => getNotificationMillis(b.createdAt) - getNotificationMillis(a.createdAt));
  }, [notifications]);

  const isAlertForCurrentUser = (n: { message: string; title: string; department: string }) => {
    const myName = (profile?.fullName || '').trim().toLowerCase();
    const myEmail = (profile?.email || '').trim().toLowerCase();
    const msg = `${n.title} ${n.message}`.toLowerCase();
    if (myName && msg.includes(myName)) return true;
    if (myEmail && msg.includes(myEmail)) return true;
    if (profile?.department && n.department === profile.department) return true;
    return false;
  };

  const myTaskAlerts = useMemo(
    () => taskAlerts.filter((n) => isAlertForCurrentUser(n)),
    [taskAlerts, profile]
  );

  const unreadTaskAlertsCount = useMemo(
    () => taskAlerts.filter((n) => !n.isRead).length,
    [taskAlerts]
  );

  const unreadMyTaskAlertsCount = useMemo(
    () => myTaskAlerts.filter((n) => !n.isRead).length,
    [myTaskAlerts]
  );

  // Real-time remote Firestore notification listener -> surfaces live toasts for team members
  useEffect(() => {
    if (seenNotifIdsRef.current === null) {
      seenNotifIdsRef.current = new Set(notifications.map((n) => n.id));
      return;
    }

    const now = Date.now();
    // Prune expired dedupe keys
    recentLocalToastKeysRef.current.forEach((ts, key) => {
      if (now - ts > 8000) recentLocalToastKeysRef.current.delete(key);
    });

    for (const n of notifications) {
      if (seenNotifIdsRef.current.has(n.id)) continue;
      seenNotifIdsRef.current.add(n.id);

      if (n.isRead || n.linkModule !== 'team-tasks') continue;

      const dedupeKey = `${n.type}::${n.title}`;
      const localTs = recentLocalToastKeysRef.current.get(dedupeKey);
      if (localTs && now - localTs < 8000) continue;

      if (!isExecutiveAssigner && !isAlertForCurrentUser(n)) continue;

      const kind: TaskToastAlert['kind'] =
        n.type === 'Sub-task Added'
          ? 'subtask'
          : n.type === 'Predecessor Completed' || n.title.startsWith('Task Unblocked:')
            ? 'predecessor'
            : n.type === 'Task Overdue' || n.title.startsWith('Task Overdue:')
              ? 'overdue'
              : n.type === 'Task Status Change'
                ? 'status'
                : 'assignment';

      const extractedTitle = extractTaskTitleFromNotification(n.title);
      const matchingTask = records.tasks.find(
        (t) =>
          n.title.endsWith(`: ${t.title}`) ||
          (extractedTitle !== null && t.title === extractedTitle)
      );

      enqueueToast({
        kind,
        title: n.title,
        message: n.message,
        assignee: matchingTask ? (matchingTask.payload as TaskPayload).assignedTo : '',
        department: n.department,
        taskId: matchingTask?.id,
      });
    }
  }, [notifications, records.tasks, isExecutiveAssigner, profile]);

  const emitTaskNotification = async (input: {
    kind: TaskNotificationKind;
    type: TaskNotificationType;
    title: string;
    message: string;
    department: string;
    assignee: string;
    taskId?: string;
    onlyToastIfRelevant?: boolean;
  }) => {
    const safeTitle = clipNotificationText(input.title, 180);
    const safeMessage = clipNotificationText(input.message, 500);
    const safeDepartment = clipNotificationText(input.department || 'Management', 80);
    const dedupeKey = `${input.type}::${safeTitle}`;
    recentLocalToastKeysRef.current.set(dedupeKey, Date.now());

    const shouldShowLocalToast =
      !input.onlyToastIfRelevant ||
      isExecutiveAssigner ||
      isAlertForCurrentUser({
        title: safeTitle,
        message: safeMessage,
        department: safeDepartment,
      });

    if (shouldShowLocalToast) {
      enqueueToast({
        kind: input.kind,
        title: safeTitle,
        message: safeMessage,
        assignee: input.assignee,
        department: safeDepartment,
        taskId: input.taskId,
      });
    }

    try {
      await pushNotification({
        title: safeTitle,
        message: safeMessage,
        type: input.type,
        department: safeDepartment,
        linkModule: 'team-tasks',
      });
    } catch (err) {
      console.error('Failed to persist task notification:', err);
    }
  };

  const getUnreadAlertsForTask = (taskTitle: string) =>
    taskAlerts.filter(
      (n) =>
        !n.isRead &&
        (n.title.endsWith(`: ${taskTitle}`) ||
          extractTaskTitleFromNotification(n.title) === taskTitle)
    );

  const markTaskAlertsRead = (taskTitle: string) => {
    const matching = getUnreadAlertsForTask(taskTitle);
    matching.forEach((n) => {
      void markNotificationRead(n.id);
    });
  };

  const getMemberUnreadAlertCount = (memberName: string) => {
    const clean = memberName.trim().toLowerCase();
    if (!clean) return 0;
    return taskAlerts.filter(
      (n) =>
        !n.isRead &&
        (n.message.toLowerCase().includes(`assigned to ${clean}`) ||
          n.message.toLowerCase().includes(`to ${clean}`))
    ).length;
  };

  const teamRoster = useMemo(
    () => buildTeamRoster(usersList, records.employees, profile),
    [usersList, records.employees, profile]
  );

  const defaultDepartment: DepartmentName = useMemo(() => {
    if (profile?.department && (DEPARTMENTS as string[]).includes(profile.department)) {
      return profile.department;
    }
    if (effectiveRole === 'Marketing Manager') return 'Marketing';
    if (effectiveRole === 'Amazon Manager') return 'Amazon Operations';
    if (effectiveRole === 'Finance Manager') return 'Finance & Accounts';
    if (effectiveRole === 'Procurement Manager') return 'Supplier & Procurement';
    if (effectiveRole === 'Product Research Manager') return 'Product Research';
    return 'Management';
  }, [profile, effectiveRole]);

  const [taskForm, setTaskForm] = useState<TaskPayload & { title: string; status: string }>({
    title: '',
    status: 'To Do',
    description: '',
    department: defaultDepartment,
    assignedTo: profile?.fullName || teamRoster[0]?.name || 'Team Member',
    assignedToUid: profile?.uid || teamRoster[0]?.uid,
    assignedToRole: profile?.role || teamRoster[0]?.role,
    createdBy: profile?.fullName || profile?.email || 'Manager',
    createdByUid: firebaseUser?.uid || profile?.uid,
    projectId: records.projects[0]?.id || 'inhire-uk-launch-2026-2027',
    priority: 'Medium',
    startDate: toIsoToday(0),
    deadline: toIsoToday(7),
    estimatedHours: 4,
    actualHours: 0,
    checklist: [],
    comments: [],
    attachments: [],
    dependsOnTaskIds: [],
    dependencies: [],
    completionNotes: '',
  });

  const [customAssigneeMode, setCustomAssigneeMode] = useState(false);
  const [datesManuallyEdited, setDatesManuallyEdited] = useState(false);

  const [empForm, setEmpForm] = useState({
    fullName: '',
    position: '',
    department: DEPARTMENTS[0],
    role: 'Employee',
    reportingManager: 'Business Manager',
  });

  // Workload summary per current team member (shows assigned vs self-created, open/done, & logged hours)
  const memberWorkload = useMemo(() => {
    return teamRoster.map((member) => {
      const assigned = records.tasks.filter((t) =>
        isTaskAssignedToMember(t.payload as TaskPayload, member)
      );
      const openCount = assigned.filter(
        (t) => t.status !== 'Completed' && t.status !== 'Cancelled'
      ).length;
      const doneCount = assigned.filter((t) => t.status === 'Completed').length;
      const selfAdded = assigned.filter((t) => {
        const p = t.payload as TaskPayload;
        if (member.uid && p.createdByUid === member.uid) return true;
        return (p.createdBy || '').trim().toLowerCase() === member.name.trim().toLowerCase();
      }).length;
      const hoursLogged = Math.round(
        assigned.reduce((s, t) => s + parseHoursInput((t.payload as TaskPayload).actualHours), 0) * 100
      ) / 100;
      const employeeRecord = records.employees.find(
        (emp) => emp.title.trim().toLowerCase() === member.name.trim().toLowerCase()
      );
      return {
        member,
        total: assigned.length,
        openCount,
        doneCount,
        selfAdded,
        hoursLogged,
        employeeRecord,
      };
    });
  }, [teamRoster, records.tasks, records.employees]);

  const getEffectiveStatus = (t: WorkspaceRecord<TaskPayload>) =>
    optimisticStatuses[t.id] ?? t.status;

  const modalScheduleSuggestion = useMemo(() => {
    const normalized = normalizeDependencyLists(
      taskForm.dependencies,
      taskForm.dependsOnTaskIds,
      editingTask?.id
    );
    return suggestOptimalTaskSchedule({
      taskId: editingTask?.id,
      status: taskForm.status,
      startDate: taskForm.startDate,
      deadline: taskForm.deadline,
      estimatedHours: taskForm.estimatedHours,
      dependencies: normalized.dependencies,
      allTasks: records.tasks,
      todayIso: toIsoToday(0),
      getEffectiveStatus: (item) => optimisticStatuses[item.id] ?? item.status,
    });
  }, [
    taskForm.dependencies,
    taskForm.dependsOnTaskIds,
    taskForm.status,
    taskForm.startDate,
    taskForm.deadline,
    taskForm.estimatedHours,
    editingTask?.id,
    records.tasks,
    optimisticStatuses,
  ]);

  const blockedTasksCount = useMemo(
    () =>
      records.tasks.filter((t) =>
        isTaskStartBlocked(t, records.tasks, (item) => optimisticStatuses[item.id] ?? item.status)
      ).length,
    [records.tasks, optimisticStatuses]
  );

  const filteredTasks = useMemo(() => {
    const today = toIsoToday(0);
    const resolveStatus = (item: WorkspaceRecord<TaskPayload>) =>
      optimisticStatuses[item.id] ?? item.status;
    return records.tasks
      .filter((t) => {
        const p = t.payload as TaskPayload;
        const effectiveStatus = resolveStatus(t);
        if (deptFilter !== 'All' && p.department !== deptFilter) return false;
        if (priorityFilter !== 'All' && normalizePriority(p.priority) !== priorityFilter) {
          return false;
        }
        if (memberFilter !== 'All') {
          const target = teamRoster.find((m) => m.name === memberFilter);
          if (target) {
            if (!isTaskAssignedToMember(p, target)) return false;
          } else if ((p.assignedTo || '') !== memberFilter) {
            return false;
          }
        }
        if (filterScope === 'mine' && !isTaskAssignedToUser(p, profile)) {
          return false;
        }
        if (filterScope === 'created' && !isTaskCreatedByUser(p, t.ownerId, profile)) {
          return false;
        }
        if (
          filterScope === 'overdue' &&
          (p.deadline >= today || effectiveStatus === 'Completed' || effectiveStatus === 'Cancelled')
        ) {
          return false;
        }
        if (
          filterScope === 'blocked' &&
          !isTaskStartBlocked(t, records.tasks, resolveStatus)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const pa = a.payload as TaskPayload;
        const pb = b.payload as TaskPayload;
        if (sortBy === 'priority') {
          const diff =
            PRIORITY_WEIGHT[normalizePriority(pb.priority)] -
            PRIORITY_WEIGHT[normalizePriority(pa.priority)];
          if (diff !== 0) return diff;
          return (pa.deadline || '9999-12-31').localeCompare(pb.deadline || '9999-12-31');
        }
        const dlDiff = (pa.deadline || '9999-12-31').localeCompare(pb.deadline || '9999-12-31');
        if (dlDiff !== 0) return dlDiff;
        return (
          PRIORITY_WEIGHT[normalizePriority(pb.priority)] -
          PRIORITY_WEIGHT[normalizePriority(pa.priority)]
        );
      });
  }, [
    records.tasks,
    deptFilter,
    priorityFilter,
    memberFilter,
    filterScope,
    sortBy,
    profile,
    teamRoster,
    optimisticStatuses,
  ]);

  const openNewTaskModal = (
    presetStatus = 'To Do',
    presetMemberName?: string,
    presetProjectId?: string
  ) => {
    const preferredMember = presetMemberName
      ? teamRoster.find((m) => m.name === presetMemberName)
      : isExecutiveAssigner
        ? (memberFilter !== 'All'
            ? teamRoster.find((m) => m.name === memberFilter)
            : teamRoster.find((m) => !m.isCurrentUser) || teamRoster[0])
        : teamRoster.find((m) => m.isCurrentUser) || {
            name: profile?.fullName || profile?.email || 'Team Member',
            uid: profile?.uid,
            role: profile?.role || effectiveRole,
            department: defaultDepartment,
          };

    const resolvedDept =
      preferredMember && (DEPARTMENTS as string[]).includes(String(preferredMember.department))
        ? (preferredMember.department as DepartmentName)
        : defaultDepartment;

    setEditingTask(null);
    setTaskError(null);
    setAttachmentError(null);
    setAttachmentNote('');
    setLinkTitle('');
    setLinkUrl('');
    setSelectedRepoDocId(records.documents[0]?.id || '');
    setNewChecklistItem('');
    setNewChecklistAssignee('');
    setNewChecklistDueDate('');
    setNewChecklistHours('');
    setEstimatedHoursDraft(null);
    setActualHoursDraft(null);
    setModalSubtaskHoursDrafts({});
    setNewDependencyId('');
    setNewDependencyEnforce(true);
    setNewComment('');
    setCustomAssigneeMode(false);
    setDatesManuallyEdited(false);
    setTaskForm({
      title: '',
      status: presetStatus,
      description: '',
      department: resolvedDept,
      assignedTo: preferredMember?.name || profile?.fullName || 'Team Member',
      assignedToUid: preferredMember?.uid,
      assignedToRole: preferredMember?.role,
      createdBy: profile?.fullName || profile?.email || 'Manager',
      createdByUid: firebaseUser?.uid || profile?.uid,
      projectId: presetProjectId || records.projects[0]?.id || 'inhire-uk-launch-2026-2027',
      priority: 'Medium',
      startDate: toIsoToday(0),
      deadline: toIsoToday(7),
      estimatedHours: 4,
      actualHours: 0,
      checklist: [],
      comments: [],
      attachments: [],
      dependsOnTaskIds: [],
      dependencies: [],
      completionNotes: '',
    });
    setTaskModalOpen(true);
  };

  const openEditTask = (t: WorkspaceRecord<TaskPayload>) => {
    markTaskAlertsRead(t.title);
    const p = t.payload;
    const normalizedDates = getNormalizedTaskDates(t, toIsoToday(0));
    const explicitDeps = getExplicitTaskDependencies(t);
    const knownMember = teamRoster.some(
      (m) =>
        (p.assignedToUid && m.uid === p.assignedToUid) ||
        m.name.toLowerCase() === (p.assignedTo || '').trim().toLowerCase()
    );
    setEditingTask(t);
    setTaskError(null);
    setAttachmentError(null);
    setAttachmentNote('');
    setLinkTitle('');
    setLinkUrl('');
    setSelectedRepoDocId(records.documents[0]?.id || '');
    setNewChecklistItem('');
    setNewChecklistAssignee('');
    setNewChecklistDueDate('');
    setNewChecklistHours('');
    setEstimatedHoursDraft(null);
    setActualHoursDraft(null);
    setModalSubtaskHoursDrafts({});
    setNewDependencyId('');
    setNewDependencyEnforce(true);
    setNewComment('');
    setCustomAssigneeMode(Boolean(p.assignedTo) && !knownMember);
    setDatesManuallyEdited(true);
    setTaskForm({
      ...p,
      projectId: p.projectId || records.projects[0]?.id || 'inhire-uk-launch-2026-2027',
      startDate: p.startDate || normalizedDates.startDate,
      deadline: p.deadline || normalizedDates.deadline,
      priority: normalizePriority(p.priority),
      estimatedHours: parseHoursInput(p.estimatedHours),
      actualHours: parseHoursInput(p.actualHours),
      checklist: Array.isArray(p.checklist) ? p.checklist.map((c) => ({ ...c })) : [],
      comments: Array.isArray(p.comments) ? p.comments.map((c) => ({ ...c })) : [],
      attachments: Array.isArray(p.attachments) ? p.attachments.map((a) => ({ ...a })) : [],
      dependencies: explicitDeps,
      dependsOnTaskIds: explicitDeps.map((d) => d.predecessorTaskId),
      title: t.title,
      status: getEffectiveStatus(t),
    });
    setTaskModalOpen(true);
  };

  const handleSelectTeamMember = (memberName: string) => {
    if (memberName === '__custom__') {
      setCustomAssigneeMode(true);
      setTaskForm((prev) => ({
        ...prev,
        assignedTo: '',
        assignedToUid: undefined,
        assignedToRole: undefined,
      }));
      return;
    }
    setCustomAssigneeMode(false);
    const chosen = teamRoster.find((m) => m.name === memberName);
    if (!chosen) return;
    setTaskForm((prev) => ({
      ...prev,
      assignedTo: chosen.name,
      assignedToUid: chosen.uid,
      assignedToRole: chosen.role,
      department: (DEPARTMENTS as string[]).includes(String(chosen.department))
        ? (chosen.department as DepartmentName)
        : prev.department,
    }));
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskForm.title.trim()) {
      setTaskError('Task title is required.');
      return;
    }
    if (!taskForm.assignedTo.trim()) {
      setTaskError('Please select or enter an assignee.');
      return;
    }
    if (taskForm.startDate && taskForm.deadline && taskForm.startDate > taskForm.deadline) {
      setTaskError('Deadline cannot be earlier than start date.');
      return;
    }
    const { title, status, ...rawPayload } = taskForm;
    const normalizedDeps = normalizeDependencyLists(
      rawPayload.dependencies,
      rawPayload.dependsOnTaskIds,
      editingTask?.id
    );
    const depCheck = validateStatusAgainstDependencies(
      title.trim(),
      status,
      normalizedDeps.dependencies,
      records.tasks,
      getEffectiveStatus
    );
    if (!depCheck.allowed) {
      setTaskError(depCheck.reason);
      return;
    }
    setSavingTask(true);
    setTaskError(null);
    try {
      const sanitizedChecklist = sanitizeChecklistForSave(rawPayload.checklist);
      const cleanPayload: TaskPayload = {
        ...rawPayload,
        dependencies: normalizedDeps.dependencies,
        dependsOnTaskIds: normalizedDeps.dependsOnTaskIds,
        estimatedHours: parseHoursInput(rawPayload.estimatedHours),
        actualHours: parseHoursInput(rawPayload.actualHours),
        checklist: sanitizedChecklist,
        assignedTo: rawPayload.assignedTo.trim(),
        createdBy: editingTask
          ? rawPayload.createdBy || profile?.fullName || 'Team Member'
          : profile?.fullName || profile?.email || 'Team Member',
        createdByUid: editingTask
          ? rawPayload.createdByUid
          : firebaseUser?.uid || profile?.uid,
      };

      const actorName = profile?.fullName || profile?.email || 'Team Member';

      if (editingTask) {
        const prevStatus = getEffectiveStatus(editingTask);
        const prevPayload = editingTask.payload as TaskPayload;
        const prevChecklist = Array.isArray(prevPayload.checklist) ? prevPayload.checklist : [];
        const prevIds = new Set(prevChecklist.map((c) => c.id).filter(Boolean));
        const nextChecklist = Array.isArray(cleanPayload.checklist) ? cleanPayload.checklist : [];

        const addedChecklist = nextChecklist.filter((item, idx) =>
          item.id ? !prevIds.has(item.id) : idx >= prevChecklist.length
        );

        await updateRecord('tasks', editingTask.id, {
          title: title.trim(),
          status,
          payload: cleanPayload as unknown as Record<string, unknown>,
        });

        if (prevStatus !== status) {
          await emitTaskNotification({
            kind: 'status',
            type: 'Task Status Change',
            title: `Status Changed: ${title.trim()}`,
            message: `Assigned to ${cleanPayload.assignedTo} · ${actorName} moved status from ${prevStatus} to ${status}.`,
            department: cleanPayload.department,
            assignee: cleanPayload.assignedTo,
            taskId: editingTask.id,
          });
          if (status === 'Completed') {
            await notifyUnblockedDownstreamTasks(editingTask.id, title.trim());
          }
        }

        if (addedChecklist.length > 0) {
          const previewLabels = addedChecklist
            .slice(0, 2)
            .map((c) => `"${c.label}"`)
            .join(', ');
          const extra = addedChecklist.length > 2 ? ` +${addedChecklist.length - 2} more` : '';
          await emitTaskNotification({
            kind: 'subtask',
            type: 'Sub-task Added',
            title: `New Sub-task: ${title.trim()}`,
            message: `Assigned to ${cleanPayload.assignedTo} · ${actorName} added ${addedChecklist.length} sub-task${addedChecklist.length > 1 ? 's' : ''}: ${previewLabels}${extra}.`,
            department: cleanPayload.department,
            assignee: cleanPayload.assignedTo,
            taskId: editingTask.id,
          });
        }

        if (
          prevPayload.assignedTo.trim().toLowerCase() !==
          cleanPayload.assignedTo.trim().toLowerCase()
        ) {
          await emitTaskNotification({
            kind: 'assignment',
            type: 'Task Assignment',
            title: `Task Assigned: ${title.trim()}`,
            message: `Assigned to ${cleanPayload.assignedTo} · ${actorName} reassigned this ${cleanPayload.department} task (due ${formatUKDate(cleanPayload.deadline)}).`,
            department: cleanPayload.department,
            assignee: cleanPayload.assignedTo,
            taskId: editingTask.id,
          });
        }
      } else {
        const createdId = await createRecord(
          'tasks',
          title.trim(),
          'tasks',
          status,
          cleanPayload as unknown as Record<string, unknown>,
          false
        );

        const assignedToSelf =
          (cleanPayload.assignedToUid && cleanPayload.assignedToUid === profile?.uid) ||
          cleanPayload.assignedTo.toLowerCase() === (profile?.fullName || '').trim().toLowerCase();

        if (!assignedToSelf) {
          await emitTaskNotification({
            kind: 'assignment',
            type: 'Task Assignment',
            title: `Task Assigned: ${title.trim()}`,
            message: `Assigned to ${cleanPayload.assignedTo} · ${actorName} assigned a ${cleanPayload.priority} priority ${cleanPayload.department} task (due ${formatUKDate(cleanPayload.deadline)}).`,
            department: cleanPayload.department,
            assignee: cleanPayload.assignedTo,
            taskId: createdId,
          });
        } else if ((cleanPayload.checklist || []).length > 0) {
          enqueueToast({
            kind: 'subtask',
            title: `Task Created: ${title.trim()}`,
            message: `Saved with ${cleanPayload.checklist.length} sub-task${cleanPayload.checklist.length > 1 ? 's' : ''}.`,
            assignee: cleanPayload.assignedTo,
            department: cleanPayload.department,
            taskId: createdId,
          });
        }
      }
      setTaskModalOpen(false);
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : 'Could not save task.');
    } finally {
      setSavingTask(false);
    }
  };

  const notifyUnblockedDownstreamTasks = async (
    completedTaskId: string,
    completedTaskTitle: string
  ) => {
    const alerts = buildDownstreamAlertsForCompletedPredecessor({
      completedTaskId,
      completedTaskTitle,
      allTasks: records.tasks,
      getEffectiveStatus,
    });

    const now = Date.now();
    for (const alert of alerts) {
      recentPredDispatchRef.current.set(alert.dedupeKey, now);
      await emitTaskNotification({
        kind: alert.kind,
        type: alert.type,
        title: alert.title,
        message: alert.message,
        department: alert.department,
        assignee: alert.assignee,
        taskId: alert.taskId,
      });
    }
  };

  // Real-time watcher: detects remote/cross-module predecessor completions via Firestore snapshot
  useEffect(() => {
    if (workspaceLoading) return;

    if (prevTaskStatusesRef.current === null) {
      const initial = new Map<string, string>();
      for (const t of records.tasks) initial.set(t.id, t.status);
      prevTaskStatusesRef.current = initial;
      return;
    }

    const prevMap = prevTaskStatusesRef.current;
    const newlyCompleted: WorkspaceRecord<TaskPayload>[] = [];
    const nextMap = new Map<string, string>();

    for (const t of records.tasks) {
      nextMap.set(t.id, t.status);
      const prevStatus = prevMap.get(t.id);
      if (prevStatus && prevStatus !== 'Completed' && t.status === 'Completed') {
        newlyCompleted.push(t);
      }
    }
    prevTaskStatusesRef.current = nextMap;

    if (newlyCompleted.length === 0) return;

    const now = Date.now();
    recentPredDispatchRef.current.forEach((ts, key) => {
      if (now - ts > 15000) recentPredDispatchRef.current.delete(key);
    });

    const pendingRemoteAlerts = newlyCompleted.flatMap((completed) =>
      buildDownstreamAlertsForCompletedPredecessor({
        completedTaskId: completed.id,
        completedTaskTitle: completed.title,
        allTasks: records.tasks,
        getEffectiveStatus: (item) => item.status,
      })
    ).filter((alert) => {
      const localTs = recentPredDispatchRef.current.get(alert.dedupeKey);
      return !localTs || now - localTs > 10000;
    });

    if (pendingRemoteAlerts.length === 0) return;

    // Slight delay lets the originating client's notification arrive via onSnapshot before deduplicating
    const timer = window.setTimeout(() => {
      const cutoffMs = Date.now() - 20000;
      for (const alert of pendingRemoteAlerts) {
        const localTs = recentPredDispatchRef.current.get(alert.dedupeKey);
        if (localTs && Date.now() - localTs < 15000) continue;

        const existsRecently = notifications.some(
          (n) =>
            n.linkModule === 'team-tasks' &&
            (n.type === 'Predecessor Completed' || n.type === 'Task Status Change') &&
            n.title === alert.title &&
            getNotificationMillis(n.createdAt) >= cutoffMs
        );
        if (existsRecently) continue;

        recentPredDispatchRef.current.set(alert.dedupeKey, Date.now());
        void emitTaskNotification({
          kind: alert.kind,
          type: alert.type,
          title: alert.title,
          message: alert.message,
          department: alert.department,
          assignee: alert.assignee,
          taskId: alert.taskId,
          onlyToastIfRelevant: true,
        });
      }
    }, 650);

    return () => window.clearTimeout(timer);
  }, [records.tasks, notifications, workspaceLoading]);

  // Real-time watcher: alerts assigned team members when tasks become overdue
  useEffect(() => {
    if (workspaceLoading || records.tasks.length === 0) return;

    const timer = window.setTimeout(() => {
      const { alerts, newlyMarkedLedgerKeys } = buildOverdueTaskAlerts({
        tasks: records.tasks,
        todayIso: liveTodayIso,
        existingNotifications: notifications,
        dispatchedLedger: overdueLedgerRef.current,
        getEffectiveStatus: (item) => optimisticStatuses[item.id] ?? item.status,
      });

      if (newlyMarkedLedgerKeys.length > 0) {
        for (const key of newlyMarkedLedgerKeys) {
          overdueLedgerRef.current.add(key);
        }
        saveOverdueNotificationLedger(overdueLedgerRef.current);
      }

      for (const alert of alerts) {
        void emitTaskNotification({
          kind: alert.kind,
          type: alert.type,
          title: alert.title,
          message: alert.message,
          department: alert.department,
          assignee: alert.assignee,
          taskId: alert.taskId,
          onlyToastIfRelevant: true,
        });
      }
    }, 900);

    return () => window.clearTimeout(timer);
  }, [records.tasks, notifications, liveTodayIso, workspaceLoading, optimisticStatuses]);

  const handleQuickStatusChange = async (
    task: WorkspaceRecord<TaskPayload>,
    nextStatus: string
  ) => {
    const prevStatus = getEffectiveStatus(task);
    if (prevStatus === nextStatus) return;
    const depCheck = validateStatusAgainstDependencies(
      task.title,
      nextStatus,
      getExplicitTaskDependencies(task),
      records.tasks,
      getEffectiveStatus
    );
    if (!depCheck.allowed) {
      setBoardError(depCheck.reason);
      return;
    }
    setBoardError(null);
    setOptimisticStatuses((prev) => ({ ...prev, [task.id]: nextStatus }));
    try {
      await updateRecord('tasks', task.id, { status: nextStatus });
      const p = task.payload as TaskPayload;
      const actorName = profile?.fullName || profile?.email || 'Team Member';
      await emitTaskNotification({
        kind: 'status',
        type: 'Task Status Change',
        title: `Status Changed: ${task.title}`,
        message: `Assigned to ${p.assignedTo} · ${actorName} updated status from ${prevStatus} to ${nextStatus}.`,
        department: p.department,
        assignee: p.assignedTo,
        taskId: task.id,
      });
      if (nextStatus === 'Completed') {
        await notifyUnblockedDownstreamTasks(task.id, task.title);
      }
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Unable to move task status.');
    } finally {
      setOptimisticStatuses((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  };

  const handleQuickPriorityChange = async (
    task: WorkspaceRecord<TaskPayload>,
    nextPriority: TaskPriorityLevel
  ) => {
    const current = normalizePriority((task.payload as TaskPayload).priority);
    if (current === nextPriority) return;
    setBoardError(null);
    try {
      const nextPayload: TaskPayload = {
        ...(task.payload as TaskPayload),
        priority: nextPriority,
      };
      await updateRecord('tasks', task.id, {
        payload: nextPayload as unknown as Record<string, unknown>,
      });
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Unable to update task priority.');
    }
  };

  const handleDropOnColumn = async (e: React.DragEvent, targetStatus: string) => {
    e.preventDefault();
    const droppedId = e.dataTransfer.getData('text/plain') || draggedTaskId;
    setDraggedTaskId(null);
    setDragOverStatus(null);
    if (!droppedId) return;
    const task = records.tasks.find((item) => item.id === droppedId);
    if (!task) return;
    await handleQuickStatusChange(task, targetStatus);
  };

  const handleUpdateTaskDates = async (
    task: WorkspaceRecord<TaskPayload>,
    nextStartDate: string,
    nextDeadline: string
  ) => {
    setBoardError(null);
    try {
      const nextPayload: TaskPayload = {
        ...(task.payload as TaskPayload),
        startDate: nextStartDate,
        deadline: nextDeadline,
      };
      await updateRecord('tasks', task.id, {
        payload: nextPayload as unknown as Record<string, unknown>,
      });
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Unable to reschedule task dates.');
    }
  };

  const handleAutoScheduleTasks = async (
    updates: Array<{
      task: WorkspaceRecord<TaskPayload>;
      startDate: string;
      deadline: string;
    }>
  ) => {
    if (updates.length === 0) return;
    setBoardError(null);
    try {
      await Promise.all(
        updates.map((u) => {
          const nextPayload: TaskPayload = {
            ...(u.task.payload as TaskPayload),
            startDate: u.startDate,
            deadline: u.deadline,
          };
          return updateRecord('tasks', u.task.id, {
            payload: nextPayload as unknown as Record<string, unknown>,
          });
        })
      );
    } catch (err) {
      setBoardError(
        err instanceof Error ? err.message : 'Unable to apply suggested task schedule.'
      );
      throw err;
    }
  };

  const handleUpdateTaskDependencies = async (
    task: WorkspaceRecord<TaskPayload>,
    nextDependsOnTaskIds: string[]
  ) => {
    setBoardError(null);
    try {
      const existingById = new Map(
        getExplicitTaskDependencies(task).map((dep) => [dep.predecessorTaskId, dep])
      );
      const nextDependencies: TaskDependency[] = nextDependsOnTaskIds
        .filter((id) => Boolean(id) && id !== task.id)
        .map((predId) => {
          const existing = existingById.get(predId);
          return (
            existing || {
              predecessorTaskId: predId,
              type: 'finish_to_start',
              enforceBlocking: true,
            }
          );
        });
      const normalized = normalizeDependencyLists(nextDependencies, nextDependsOnTaskIds, task.id);
      const nextPayload: TaskPayload = {
        ...(task.payload as TaskPayload),
        dependencies: normalized.dependencies,
        dependsOnTaskIds: normalized.dependsOnTaskIds,
      };
      await updateRecord('tasks', task.id, {
        payload: nextPayload as unknown as Record<string, unknown>,
      });
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Unable to update task dependencies.');
    }
  };

  const openCreateProjectModal = () => {
    setEditingProject(null);
    setProjectForm({
      title: '',
      description: '',
      startDate: toIsoToday(0),
      endDate: toIsoToday(45),
      budgetGbp: 5000,
      status: 'In Progress',
    });
    setProjectModalOpen(true);
  };

  const openEditProjectModal = (proj: WorkspaceRecord<ProjectPayload>) => {
    const p = proj.payload;
    setEditingProject(proj);
    setProjectForm({
      title: proj.title,
      description: p.description || '',
      startDate: p.startDate || toIsoToday(0),
      endDate: p.endDate || toIsoToday(45),
      budgetGbp: Number(p.budgetGbp || 0),
      status: proj.status || 'In Progress',
    });
    setProjectModalOpen(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectForm.title.trim()) return;
    setSavingProject(true);
    try {
      const safeEnd =
        projectForm.endDate >= projectForm.startDate
          ? projectForm.endDate
          : projectForm.startDate;

      if (editingProject) {
        const existingPayload = editingProject.payload as ProjectPayload;
        const nextPayload: ProjectPayload = {
          ...existingPayload,
          description:
            projectForm.description.trim() ||
            existingPayload.description ||
            'Cross-departmental initiative tracked in INHIRE ERP.',
          budgetGbp: Number(projectForm.budgetGbp) || 0,
          startDate: projectForm.startDate,
          endDate: safeEnd,
        };
        await updateRecord('projects', editingProject.id, {
          title: projectForm.title.trim(),
          status: projectForm.status,
          payload: nextPayload as unknown as Record<string, unknown>,
        });
      } else {
        const projPayload: ProjectPayload = {
          description:
            projectForm.description.trim() ||
            'Cross-departmental initiative tracked in INHIRE ERP.',
          budgetGbp: Number(projectForm.budgetGbp) || 0,
          startDate: projectForm.startDate,
          endDate: safeEnd,
          progressPct: 0,
          assignedMembers: [profile?.department || 'Management'],
          milestones: [
            {
              id: `ms-${Date.now()}`,
              name: 'Kickoff & Delivery',
              windowLabel: 'Phase 1',
              startDate: projectForm.startDate,
              endDate: safeEnd,
              owner: profile?.fullName || 'Project Lead',
              progressPct: 0,
              status: 'Not Started',
            },
          ],
        };
        await createRecord(
          'projects',
          projectForm.title.trim(),
          'projects',
          projectForm.status || 'In Progress',
          projPayload as unknown as Record<string, unknown>,
          false
        );
      }
      setEditingProject(null);
      setProjectForm({
        title: '',
        description: '',
        startDate: toIsoToday(0),
        endDate: toIsoToday(45),
        budgetGbp: 5000,
        status: 'In Progress',
      });
      setProjectModalOpen(false);
    } finally {
      setSavingProject(false);
    }
  };

  const openMilestoneModal = (
    proj: WorkspaceRecord<ProjectPayload>,
    existing?: ProjectMilestone
  ) => {
    setMilestoneProject(proj);
    if (existing) {
      setEditingMilestoneId(existing.id);
      setMilestoneForm({
        name: existing.name,
        windowLabel: existing.windowLabel,
        startDate: existing.startDate,
        endDate: existing.endDate,
        owner: existing.owner,
        progressPct: existing.progressPct,
        status: existing.status,
      });
    } else {
      setEditingMilestoneId(null);
      const count = (proj.payload.milestones || []).length + 1;
      setMilestoneForm({
        name: '',
        windowLabel: `Phase ${count}`,
        startDate: proj.payload.startDate || toIsoToday(0),
        endDate: proj.payload.endDate || toIsoToday(30),
        owner: profile?.fullName || teamRoster[0]?.name || 'Business Manager',
        progressPct: 0,
        status: 'Not Started',
      });
    }
    setMilestoneModalOpen(true);
  };

  const handleSaveMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!milestoneProject || !milestoneForm.name.trim()) return;
    setSavingMilestone(true);
    try {
      const existing = Array.isArray(milestoneProject.payload.milestones)
        ? milestoneProject.payload.milestones
        : [];
      const pct = Math.max(0, Math.min(100, Number(milestoneForm.progressPct || 0)));
      const derivedStatus: ProjectMilestone['status'] =
        pct >= 100 ? 'Completed' : pct > 0 ? 'In Progress' : 'Not Started';
      const safeEnd =
        milestoneForm.endDate >= milestoneForm.startDate
          ? milestoneForm.endDate
          : milestoneForm.startDate;

      const updatedMilestone: ProjectMilestone = {
        id: editingMilestoneId || `ms-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: milestoneForm.name.trim(),
        windowLabel: milestoneForm.windowLabel.trim() || 'Phase',
        startDate: milestoneForm.startDate,
        endDate: safeEnd,
        owner: milestoneForm.owner.trim() || profile?.fullName || 'Project Lead',
        progressPct: pct,
        status: derivedStatus,
      };

      const nextMilestones = editingMilestoneId
        ? existing.map((m) => (m.id === editingMilestoneId ? updatedMilestone : m))
        : [...existing, updatedMilestone];
      const avgProgress = Math.round(
        nextMilestones.reduce((s, m) => s + Number(m.progressPct || 0), 0) /
          Math.max(1, nextMilestones.length)
      );

      await updateRecord('projects', milestoneProject.id, {
        status: avgProgress >= 100 ? 'Completed' : milestoneProject.status,
        payload: {
          ...milestoneProject.payload,
          milestones: nextMilestones,
          progressPct: avgProgress,
        },
      });
      setMilestoneModalOpen(false);
    } finally {
      setSavingMilestone(false);
    }
  };

  const handleRemoveMilestone = async (
    proj: WorkspaceRecord<ProjectPayload>,
    milestoneId: string
  ) => {
    const existing = Array.isArray(proj.payload.milestones) ? proj.payload.milestones : [];
    const nextMilestones = existing.filter((m) => m.id !== milestoneId);
    const avgProgress =
      nextMilestones.length > 0
        ? Math.round(
            nextMilestones.reduce((s, m) => s + Number(m.progressPct || 0), 0) /
              nextMilestones.length
          )
        : 0;
    await updateRecord('projects', proj.id, {
      payload: {
        ...proj.payload,
        milestones: nextMilestones,
        progressPct: avgProgress,
      },
    });
  };

  const handleAddChecklistItem = () => {
    const text = newChecklistItem.trim();
    if (!text) return;
    const hours = parseHoursInput(newChecklistHours);
    const nextItem: TaskChecklistItem = {
      id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: text,
      done: false,
      ...(newChecklistAssignee ? { assignee: newChecklistAssignee } : {}),
      ...(newChecklistDueDate ? { dueDate: newChecklistDueDate } : {}),
      ...(hours > 0 ? { timeSpentHours: hours } : {}),
    };
    setTaskForm((prev) => {
      const prevChecklist = prev.checklist || [];
      const nextChecklist = [...prevChecklist, nextItem];
      return {
        ...prev,
        checklist: nextChecklist,
        actualHours: recalculateTaskActualHours(prev.actualHours, prevChecklist, nextChecklist),
      };
    });
    setNewChecklistItem('');
    setNewChecklistDueDate('');
    setNewChecklistHours('');
  };

  const handleMoveChecklistItem = (index: number, direction: -1 | 1) => {
    setTaskForm((prev) => {
      const list = [...(prev.checklist || [])];
      const target = index + direction;
      if (target < 0 || target >= list.length) return prev;
      const [moved] = list.splice(index, 1);
      list.splice(target, 0, moved);
      return { ...prev, checklist: list };
    });
  };

  const handleSetAllChecklistDone = (done: boolean) => {
    setTaskForm((prev) => ({
      ...prev,
      checklist: (prev.checklist || []).map((item) => ({ ...item, done })),
    }));
  };

  const handleClearCompletedChecklist = () => {
    setTaskForm((prev) => {
      const prevChecklist = prev.checklist || [];
      const nextChecklist = prevChecklist.filter((item) => !item.done);
      return {
        ...prev,
        checklist: nextChecklist,
        actualHours: recalculateTaskActualHours(prev.actualHours, prevChecklist, nextChecklist),
      };
    });
  };

  const toggleExpandSubtasks = (taskId: string) => {
    setExpandedSubtasks((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const handleToggleBoardSubtask = async (
    task: WorkspaceRecord<TaskPayload>,
    index: number
  ) => {
    setBoardError(null);
    try {
      const currentList = Array.isArray(task.payload?.checklist) ? task.payload.checklist : [];
      const nextList = sanitizeChecklistForSave(
        currentList.map((item, i) => (i === index ? { ...item, done: !item.done } : item))
      );
      const nextPayload: TaskPayload = {
        ...(task.payload as TaskPayload),
        checklist: nextList,
      };
      await updateRecord('tasks', task.id, {
        payload: nextPayload as unknown as Record<string, unknown>,
      });
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Unable to update sub-task.');
    }
  };

  const handleUpdateBoardSubtaskTime = async (
    task: WorkspaceRecord<TaskPayload>,
    index: number,
    rawHours: string | number
  ) => {
    const nextHours = parseHoursInput(rawHours);
    const p = task.payload as TaskPayload;
    const currentList = Array.isArray(p?.checklist) ? p.checklist : [];
    if (index < 0 || index >= currentList.length) return;
    const prevHours = parseHoursInput(currentList[index]?.timeSpentHours);
    if (prevHours === nextHours) return;

    setBoardError(null);
    try {
      const nextList = sanitizeChecklistForSave(
        currentList.map((item, i) => {
          if (i !== index) return item;
          if (nextHours > 0) {
            return { ...item, timeSpentHours: nextHours };
          }
          const { timeSpentHours: _omit, ...rest } = item;
          return rest;
        })
      );
      const nextActualHours = recalculateTaskActualHours(p.actualHours, currentList, nextList);
      const nextPayload: TaskPayload = {
        ...p,
        checklist: nextList,
        actualHours: nextActualHours,
      };
      await updateRecord('tasks', task.id, {
        payload: nextPayload as unknown as Record<string, unknown>,
      });
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Unable to save sub-task time spent.');
    }
  };

  const handleQuickAddBoardSubtask = async (task: WorkspaceRecord<TaskPayload>) => {
    const label = (inlineSubtaskDrafts[task.id] || '').trim();
    if (!label) return;
    const hours = parseHoursInput(inlineSubtaskNewHours[task.id]);
    setBoardError(null);
    try {
      const p = task.payload as TaskPayload;
      const currentList = Array.isArray(p?.checklist) ? p.checklist : [];
      const nextItem: TaskChecklistItem = {
        id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        done: false,
        ...(hours > 0 ? { timeSpentHours: hours } : {}),
      };
      const nextList = sanitizeChecklistForSave([...currentList, nextItem]);
      const nextActualHours = recalculateTaskActualHours(p.actualHours, currentList, nextList);
      const nextPayload: TaskPayload = {
        ...p,
        checklist: nextList,
        actualHours: nextActualHours,
      };
      setInlineSubtaskDrafts((prev) => ({ ...prev, [task.id]: '' }));
      setInlineSubtaskNewHours((prev) => ({ ...prev, [task.id]: '' }));
      await updateRecord('tasks', task.id, {
        payload: nextPayload as unknown as Record<string, unknown>,
      });

      const actorName = profile?.fullName || profile?.email || 'Team Member';
      await emitTaskNotification({
        kind: 'subtask',
        type: 'Sub-task Added',
        title: `New Sub-task: ${task.title}`,
        message: `Assigned to ${p.assignedTo} · ${actorName} added sub-task "${label}"${hours > 0 ? ` (${formatHoursSpent(hours)})` : ''}.`,
        department: p.department,
        assignee: p.assignedTo,
        taskId: task.id,
      });
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Unable to add sub-task.');
    }
  };

  const handleAddComment = async () => {
    const text = newComment.trim();
    if (!text) return;
    const author = profile?.fullName || profile?.email || 'Team Member';
    const entry = {
      author,
      date: toIsoToday(0),
      text,
    };
    const nextComments = [...(taskForm.comments || []), entry];
    setTaskForm((prev) => ({
      ...prev,
      comments: nextComments,
    }));
    setNewComment('');

    if (editingTask) {
      setSavingComment(true);
      try {
        const updatedPayload: TaskPayload = {
          ...(editingTask.payload as TaskPayload),
          comments: nextComments,
        };
        await updateRecord('tasks', editingTask.id, {
          payload: updatedPayload as unknown as Record<string, unknown>,
        });
        setEditingTask((prev) => (prev ? { ...prev, payload: updatedPayload } : prev));

        await emitTaskNotification({
          kind: 'status',
          type: 'Task Status Change',
          title: `Task Update: ${editingTask.title}`,
          message: `Assigned to ${updatedPayload.assignedTo} · ${author} commented: "${text.slice(0, 110)}${text.length > 110 ? '...' : ''}"`,
          department: updatedPayload.department,
          assignee: updatedPayload.assignedTo,
          taskId: editingTask.id,
        });
      } catch (err) {
        setTaskError(err instanceof Error ? err.message : 'Unable to save comment.');
      } finally {
        setSavingComment(false);
      }
    }
  };

  const persistTaskAttachments = async (nextAttachments: TaskAttachment[]) => {
    setTaskForm((prev) => ({ ...prev, attachments: nextAttachments }));
    if (editingTask) {
      const updatedPayload: TaskPayload = {
        ...(editingTask.payload as TaskPayload),
        attachments: nextAttachments,
      };
      await updateRecord('tasks', editingTask.id, {
        payload: updatedPayload as unknown as Record<string, unknown>,
      });
      setEditingTask((prev) => (prev ? { ...prev, payload: updatedPayload } : prev));
    }
  };

  const toggleExpandAttachments = (taskId: string) => {
    setExpandedAttachments((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const handleBoardUploadFiles = async (
    task: WorkspaceRecord<TaskPayload>,
    fileList: FileList | File[]
  ) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setBoardError(null);
    setBoardUploadingTaskId(task.id);
    try {
      const uploadedBy = profile?.fullName || profile?.email || 'Team Member';
      const uploadedByUid = firebaseUser?.uid || profile?.uid;
      const added: TaskAttachment[] = [];

      for (const file of files) {
        setUploadProgress({ fileName: file.name, percent: 0 });
        const att = await uploadTaskFile({
          file,
          taskId: task.id,
          category: guessAttachmentCategory(file.name),
          uploadedBy,
          uploadedByUid,
          getIdToken,
          onProgress: (percent) => setUploadProgress({ fileName: file.name, percent }),
        });
        added.push(att);
      }

      const p = task.payload as TaskPayload;
      const currentAttachments = Array.isArray(p.attachments) ? p.attachments : [];
      const nextPayload: TaskPayload = {
        ...p,
        attachments: [...currentAttachments, ...added],
      };
      await updateRecord('tasks', task.id, {
        payload: nextPayload as unknown as Record<string, unknown>,
      });
      setExpandedAttachments((prev) => ({ ...prev, [task.id]: true }));
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Could not attach file to task.');
    } finally {
      setBoardUploadingTaskId(null);
      setUploadProgress(null);
    }
  };

  const handleBoardRemoveAttachment = async (
    task: WorkspaceRecord<TaskPayload>,
    att: TaskAttachment
  ) => {
    setBoardError(null);
    try {
      const p = task.payload as TaskPayload;
      const currentAttachments = Array.isArray(p.attachments) ? p.attachments : [];
      const nextPayload: TaskPayload = {
        ...p,
        attachments: currentAttachments.filter((item) => item.id !== att.id),
      };
      await updateRecord('tasks', task.id, {
        payload: nextPayload as unknown as Record<string, unknown>,
      });
      if (att.sourceType === 'upload') {
        await deleteTaskAttachmentStorage({ attachment: att, getIdToken });
      }
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Could not remove task attachment.');
    }
  };

  const handleUploadTaskFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploadingFiles(true);
    setAttachmentError(null);
    try {
      const uploadedBy = profile?.fullName || profile?.email || 'Team Member';
      const uploadedByUid = firebaseUser?.uid || profile?.uid;
      const added: TaskAttachment[] = [];

      for (const file of files) {
        const chosenCategory =
          files.length > 1 ? guessAttachmentCategory(file.name) : attachmentCategory;
        setUploadProgress({ fileName: file.name, percent: 0 });
        const att = await uploadTaskFile({
          file,
          taskId: editingTask?.id,
          category: chosenCategory,
          notes: attachmentNote,
          uploadedBy,
          uploadedByUid,
          getIdToken,
          onProgress: (percent) => setUploadProgress({ fileName: file.name, percent }),
        });
        added.push(att);

        if (syncToRepo) {
          const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE';
          let contentPreview = `Task attachment (${chosenCategory}) linked from ${
            taskForm.title.trim() || 'Team Task'
          }: ${file.name} (${formatFileSize(file.size)})`;
          if (
            file.type.startsWith('text/') ||
            file.name.endsWith('.csv') ||
            file.name.endsWith('.md') ||
            file.name.endsWith('.txt')
          ) {
            contentPreview = (await file.text()).slice(0, 8000);
          } else {
            const smallImg = await readSmallImageDataUrl(file);
            if (smallImg) contentPreview = smallImg;
          }

          await createRecord('documents', file.name.replace(/\.[^.]+$/, ''), 'documents', 'Active', {
            category: chosenCategory === 'Design Asset' ? 'Marketing Assets' : 'Business Documents',
            folder: taskForm.department,
            fileName: file.name,
            fileType: ext,
            fileSizeKb: Math.max(1, Math.ceil(file.size / 1024)),
            linkedEntity: taskForm.title.trim() || 'Team Task',
            expiryDate: toIsoToday(365),
            version: '1.0',
            notes: attachmentNote.trim() || `Attached to ${taskForm.department} task`,
            contentPreview,
            uploadedBy,
          });
        }
      }

      const nextAttachments = [...(taskForm.attachments || []), ...added];
      await persistTaskAttachments(nextAttachments);
      setAttachmentNote('');
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Unable to attach file(s).');
    } finally {
      setUploadingFiles(false);
      setUploadProgress(null);
    }
  };

  const handleAttachRepoDocument = async () => {
    setAttachmentError(null);
    const docRec = records.documents.find((d) => d.id === selectedRepoDocId);
    if (!docRec) {
      setAttachmentError('Please select a document from the Central Document Repository.');
      return;
    }
    try {
      const att = createRepositoryAttachment({
        docRecord: docRec,
        category: attachmentCategory,
        uploadedBy: profile?.fullName || profile?.email || 'Team Member',
        uploadedByUid: firebaseUser?.uid || profile?.uid,
        notes: attachmentNote,
      });
      await persistTaskAttachments([...(taskForm.attachments || []), att]);
      setAttachmentNote('');
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Unable to link document.');
    }
  };

  const handleAttachExternalLink = async () => {
    setAttachmentError(null);
    if (!linkTitle.trim() || !linkUrl.trim()) {
      setAttachmentError('Please provide both an asset title and an https:// URL.');
      return;
    }
    try {
      const att = createLinkAttachment({
        name: linkTitle,
        url: linkUrl,
        category: attachmentCategory,
        uploadedBy: profile?.fullName || profile?.email || 'Team Member',
        uploadedByUid: firebaseUser?.uid || profile?.uid,
        notes: attachmentNote,
      });
      await persistTaskAttachments([...(taskForm.attachments || []), att]);
      setLinkTitle('');
      setLinkUrl('');
      setAttachmentNote('');
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Invalid attachment URL.');
    }
  };

  const handleRemoveAttachment = async (att: TaskAttachment) => {
    setAttachmentError(null);
    try {
      const nextAttachments = (taskForm.attachments || []).filter((item) => item.id !== att.id);
      await persistTaskAttachments(nextAttachments);
      if (att.sourceType === 'upload') {
        await deleteTaskAttachmentStorage({ attachment: att, getIdToken });
      }
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Could not remove attachment.');
    }
  };

  const handleDownloadAttachment = async (att: TaskAttachment) => {
    setAttachmentError(null);
    try {
      await downloadTaskAttachment({
        attachment: att,
        getIdToken,
        documents: records.documents,
      });
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Could not download attachment.');
    }
  };

  const handlePreviewAttachment = async (att: TaskAttachment) => {
    setAttachmentError(null);
    if (att.sourceType === 'link') {
      await handleDownloadAttachment(att);
      return;
    }

    if (att.sourceType === 'repository' && att.repositoryDocId) {
      const docRec = records.documents.find((d) => d.id === att.repositoryDocId);
      const content = String(
        docRec?.payload?.contentPreview || docRec?.payload?.notes || docRec?.title || 'No preview available.'
      );
      if (content.startsWith('data:image/')) {
        setPreviewData({ attachment: att, blobUrl: content });
      } else {
        setPreviewData({ attachment: att, textContent: content });
      }
      return;
    }

    if (att.sourceType === 'upload' && isPreviewableImage(att.mimeType, att.name)) {
      if (att.downloadUrl) {
        setPreviewData({ attachment: att, blobUrl: att.downloadUrl });
        return;
      }
      setPreviewLoading(true);
      try {
        const { blobUrl } = await fetchTaskAttachmentBlob({ attachment: att, getIdToken });
        setPreviewData({ attachment: att, blobUrl });
      } catch (err) {
        setAttachmentError(err instanceof Error ? err.message : 'Could not load preview.');
      } finally {
        setPreviewLoading(false);
      }
      return;
    }

    if (att.sourceType === 'upload' && isTextPreviewable(att.mimeType, att.name)) {
      setPreviewLoading(true);
      try {
        const { blob, blobUrl } = await fetchTaskAttachmentBlob({ attachment: att, getIdToken });
        const textContent = (await blob.text()).slice(0, 16000);
        URL.revokeObjectURL(blobUrl);
        setPreviewData({ attachment: att, textContent });
      } catch (err) {
        setAttachmentError(err instanceof Error ? err.message : 'Could not load file preview.');
      } finally {
        setPreviewLoading(false);
      }
      return;
    }

    await handleDownloadAttachment(att);
  };

  const openEditEmployeeModal = (empRec: WorkspaceRecord<any>) => {
    setEditingEmpId(empRec.id);
    setEmpForm({
      fullName: empRec.payload?.fullName || empRec.title || '',
      position: empRec.payload?.position || '',
      department: (empRec.payload?.department as DepartmentName) || DEPARTMENTS[0],
      role: empRec.payload?.role || 'Employee',
      reportingManager: empRec.payload?.reportingManager || 'Business Manager',
    });
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empForm.fullName.trim()) return;
    const defaultProjectTitle = records.projects[0]?.title || 'Operations';
    if (editingEmpId) {
      const existing = records.employees.find((emp) => emp.id === editingEmpId);
      await updateRecord('employees', editingEmpId, {
        title: empForm.fullName.trim(),
        payload: {
          ...(existing?.payload || {}),
          ...empForm,
          fullName: empForm.fullName.trim(),
        },
      });
    } else {
      await createRecord('employees', empForm.fullName.trim(), 'employees', 'Active', {
        ...empForm,
        fullName: empForm.fullName.trim(),
        joiningDate: toIsoToday(0),
        assignedProjects: [defaultProjectTitle],
        performanceScore: 95,
      });
    }
    setEditingEmpId(null);
    setEmpForm({
      fullName: '',
      position: '',
      department: DEPARTMENTS[0],
      role: 'Employee',
      reportingManager: 'Business Manager',
    });
    setEmpModalOpen(false);
  };

  const updateMilestone = async (
    proj: WorkspaceRecord<ProjectPayload>,
    milestoneId: string,
    updates: Partial<ProjectMilestone>
  ) => {
    const nextMilestones = (proj.payload.milestones || []).map((m) =>
      m.id === milestoneId ? { ...m, ...updates } : m
    );
    const avgProgress = Math.round(
      nextMilestones.reduce((s, m) => s + Number(m.progressPct || 0), 0) /
        Math.max(1, nextMilestones.length)
    );
    await updateRecord('projects', proj.id, {
      status: avgProgress >= 100 ? 'Completed' : proj.status,
      payload: {
        ...proj.payload,
        milestones: nextMilestones,
        progressPct: avgProgress,
      },
    });
  };

  const canDeleteTask = (t: WorkspaceRecord<TaskPayload>) =>
    isExecutiveAssigner || (Boolean(firebaseUser?.uid) && t.ownerId === firebaseUser?.uid);

  return (
    <div>
      <ModuleHeader
        title="Team, Departments & Launch Projects"
        description={
          isExecutiveAssigner
            ? 'Assign tasks to your current team across all 12 INHIRE departments, track self-created manager tasks, and monitor the 90-day UK Launch Programme.'
            : `Manage tasks assigned to you, add your own ${defaultDepartment} deliverables, and track progress across your team.`
        }
        actions={
          <>
            <div ref={alertsContainerRef} className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((o) => !o)}
                aria-label="Task Alerts"
                className={`relative inline-flex items-center gap-1.5 px-3 py-2 border rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  alertsOpen
                    ? 'border-[#14263D] bg-[#F5F1E8] text-[#14263D]'
                    : 'border-[#E5E8EE] bg-white text-[#14263D] hover:bg-[#F7F8FA]'
                }`}
              >
                <Bell className="w-3.5 h-3.5 text-[#176B68]" />
                <span>Task Alerts</span>
                {unreadTaskAlertsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#14263D] text-[#C6A66B] text-[10px] font-mono tabular-nums leading-none">
                    {unreadTaskAlertsCount}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#E5E8EE] rounded-lg shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#E5E8EE] bg-[#F7F8FA] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAlertsScope('mine')}
                        className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                          alertsScope === 'mine'
                            ? 'bg-[#14263D] text-white'
                            : 'text-slate-600 hover:text-[#14263D]'
                        }`}
                      >
                        For You ({unreadMyTaskAlertsCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setAlertsScope('all')}
                        className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                          alertsScope === 'all'
                            ? 'bg-[#14263D] text-white'
                            : 'text-slate-600 hover:text-[#14263D]'
                        }`}
                      >
                        All Team ({unreadTaskAlertsCount})
                      </button>
                    </div>
                    {unreadTaskAlertsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          taskAlerts
                            .filter((n) => !n.isRead)
                            .forEach((n) => void markNotificationRead(n.id));
                        }}
                        className="text-[11px] font-medium text-[#176B68] hover:underline whitespace-nowrap"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-[#E5E8EE]">
                    {(() => {
                      const shown = alertsScope === 'mine' ? myTaskAlerts : taskAlerts;
                      if (shown.length === 0) {
                        return (
                          <div className="p-5 text-center text-xs text-slate-500">
                            No task alerts in this view yet. Unblocked dependencies and overdue tasks will appear here in real time.
                          </div>
                        );
                      }
                      return shown.slice(0, 15).map((n) => {
                        const extractedTitle = extractTaskTitleFromNotification(n.title);
                        const matchedTask = records.tasks.find(
                          (t) =>
                            n.title.endsWith(`: ${t.title}`) ||
                            (extractedTitle !== null && t.title === extractedTitle)
                        );
                        const isOverdueAlert =
                          n.type === 'Task Overdue' || n.title.startsWith('Task Overdue:');
                        const isPredecessorAlert =
                          n.type === 'Predecessor Completed' ||
                          n.title.startsWith('Task Unblocked:') ||
                          n.title.startsWith('Predecessor Completed:');

                        return (
                          <div
                            key={n.id}
                            onClick={() => {
                              if (!n.isRead) void markNotificationRead(n.id);
                              if (matchedTask) {
                                openEditTask(matchedTask);
                                setAlertsOpen(false);
                              }
                            }}
                            className={`px-4 py-3 text-xs cursor-pointer transition-colors ${
                              isOverdueAlert && !n.isRead
                                ? 'bg-rose-50/70 hover:bg-rose-50'
                                : !n.isRead
                                  ? 'bg-[#F5F1E8]/45 hover:bg-[#F5F1E8]/70'
                                  : 'bg-white hover:bg-[#F7F8FA]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {isOverdueAlert ? (
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                                ) : isPredecessorAlert ? (
                                  <GitBranch className="w-3.5 h-3.5 text-[#176B68] shrink-0" />
                                ) : n.type === 'Sub-task Added' ? (
                                  <CheckSquare className="w-3.5 h-3.5 text-[#176B68] shrink-0" />
                                ) : (
                                  <Bell className="w-3.5 h-3.5 text-[#C6A66B] shrink-0" />
                                )}
                                <span
                                  className={`font-semibold truncate ${
                                    isOverdueAlert ? 'text-rose-800' : 'text-[#14263D]'
                                  }`}
                                >
                                  {n.title}
                                </span>
                              </div>
                              <span
                                className={`text-[10px] font-mono shrink-0 ${
                                  !n.isRead
                                    ? isOverdueAlert
                                      ? 'text-rose-700 font-semibold'
                                      : 'text-[#176B68] font-semibold'
                                    : 'text-slate-400'
                                }`}
                              >
                                {!n.isRead ? (isOverdueAlert ? 'Overdue' : 'Unread') : n.type}
                              </span>
                            </div>
                            <p className="text-slate-600 mt-0.5 leading-relaxed">{n.message}</p>
                            <div className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums flex items-center justify-between gap-2">
                              <span>
                                {n.department} · {formatUKDateTime(n.createdAt)}
                              </span>
                              {matchedTask && (
                                <span className="text-[#176B68] font-sans font-medium">
                                  Open Task
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              )}
            </div>

            {effectiveRole === 'Super Admin' && profile?.role === 'Super Admin' && (
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#C6A66B]/60 bg-[#F5F1E8] rounded-md text-xs font-medium text-[#14263D] hover:bg-[#ebe3d3]"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#176B68]" />
                Create Team Account
              </button>
            )}
            {isExecutiveAssigner && (
              <button
                type="button"
                onClick={() => {
                  setEditingEmpId(null);
                  setEmpForm({
                    fullName: '',
                    position: '',
                    department: DEPARTMENTS[0],
                    role: 'Employee',
                    reportingManager: 'Business Manager',
                  });
                  setEmpModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA]"
              >
                <Users className="w-3.5 h-3.5" />
                Add Roster Entry
              </button>
            )}
            <button
              type="button"
              onClick={() => openNewTaskModal('To Do')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              <span>{isExecutiveAssigner ? 'Assign / New Task' : 'Add My Task'}</span>
            </button>
          </>
        }
      />

      {/* Current Team Task Ownership Strip */}
      {(viewMode === 'kanban' || viewMode === 'list' || viewMode === 'gantt') && memberWorkload.length > 0 && (
        <div className="bg-white border border-[#E5E8EE] rounded-lg p-4 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#14263D]">
              <UserCheck className="w-4 h-4 text-[#176B68]" />
              <span>Current Team Task Assignment &amp; Self-Created Output</span>
              <span className="font-normal text-slate-400">· Click any member to filter or assign</span>
            </div>
            {memberFilter !== 'All' && (
              <button
                type="button"
                onClick={() => openNewTaskModal('To Do', memberFilter)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#176B68] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Assign task to {memberFilter}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMemberFilter('All')}
              className={`px-3 py-2 rounded-md border text-left text-xs transition-colors ${
                memberFilter === 'All'
                  ? 'bg-[#14263D] text-white border-[#14263D]'
                  : 'bg-[#F7F8FA] text-[#14263D] border-[#E5E8EE] hover:bg-[#F5F1E8]/60'
              }`}
            >
              <div className="font-medium">All Team Members</div>
              <div
                className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                  memberFilter === 'All' ? 'text-[#C6A66B]' : 'text-slate-500'
                }`}
              >
                {records.tasks.length} total tasks
              </div>
            </button>

            {memberWorkload.map(({ member, total, openCount, doneCount, selfAdded }) => {
              const active = memberFilter === member.name;
              const unreadAlerts = getMemberUnreadAlertCount(member.name);
              return (
                <button
                  key={`${member.uid || member.name}`}
                  type="button"
                  onClick={() => setMemberFilter(active ? 'All' : member.name)}
                  className={`px-3 py-2 rounded-md border text-left text-xs transition-colors ${
                    active
                      ? 'bg-[#14263D] text-white border-[#14263D]'
                      : 'bg-white text-[#14263D] border-[#E5E8EE] hover:bg-[#F5F1E8]/50'
                  }`}
                >
                  <div className="font-medium flex items-center justify-between gap-3">
                    <span>
                      {member.name}
                      {member.isCurrentUser ? ' (You)' : ''}
                    </span>
                    <span className="flex items-center gap-1.5 font-mono tabular-nums">
                      {unreadAlerts > 0 && (
                        <span
                          title={`${unreadAlerts} unread task alert(s)`}
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] ${
                            active
                              ? 'bg-[#C6A66B] text-[#14263D]'
                              : 'bg-[#F5F1E8] text-[#176B68] border border-[#C6A66B]/50'
                          }`}
                        >
                          <Bell className="w-2.5 h-2.5" />
                          {unreadAlerts}
                        </span>
                      )}
                      <span className={active ? 'text-[#C6A66B]' : 'text-[#176B68]'}>
                        {total}
                      </span>
                    </span>
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      active ? 'text-[#F5F1E8]/80' : 'text-slate-500'
                    }`}
                  >
                    <span>{member.role}</span>
                    <span className="mx-1">·</span>
                    <span className="font-mono tabular-nums">
                      {openCount} Open · {selfAdded} Self · {doneCount} Done
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* View Switcher & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['kanban', 'Kanban Board'],
              ['list', 'Task List'],
              ['gantt', 'Timeline / Gantt'],
              ['projects', 'Launch Project & Milestones'],
              ['employees', '12 Departments & Team'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setViewMode(key)}
              className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap ${
                viewMode === key ? 'bg-[#14263D] text-white' : 'bg-white border border-[#E5E8EE] text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(viewMode === 'kanban' || viewMode === 'list' || viewMode === 'gantt') && (
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', 'All Tasks'],
                ['mine', 'Assigned to Me'],
                ['created', 'Created by Me'],
                ['overdue', 'Overdue'],
                ['blocked', blockedTasksCount > 0 ? `Blocked (${blockedTasksCount})` : 'Blocked'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterScope(k)}
                className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap ${
                  filterScope === k
                    ? k === 'blocked'
                      ? 'bg-amber-700 text-white'
                      : 'bg-[#176B68] text-white'
                    : 'bg-white border border-[#E5E8EE] text-slate-600'
                }`}
              >
                {lbl}
              </button>
            ))}
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriorityLevel)}
              className="text-xs border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-white text-[#14263D]"
            >
              <option value="All">All Priorities</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p} Priority
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by team member"
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
              className="text-xs border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-white text-[#14263D]"
            >
              <option value="All">All Assignees</option>
              {teamRoster.map((m) => (
                <option key={m.uid || m.name} value={m.name}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="text-xs border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-white text-[#14263D]"
            >
              <option value="All">All 12 Departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSortBy((s) => (s === 'priority' ? 'deadline' : 'priority'))}
              className="px-2.5 py-1.5 rounded-md border border-[#E5E8EE] bg-white text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA] whitespace-nowrap"
            >
              Sort: {sortBy === 'priority' ? 'Priority' : 'Deadline'}
            </button>
          </div>
        )}
      </div>

      {boardError && (
        <div className="mb-4 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
          <span>{boardError}</span>
          <button
            type="button"
            onClick={() => setBoardError(null)}
            className="text-rose-700 font-medium hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {viewMode === 'kanban' && (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Drag any task card across columns to update its status, or click a priority tag to change urgency.</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {TASK_PRIORITIES.map((p) => (
                <PriorityTag key={p} priority={p} />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
            {TASK_STATUSES.slice(0, 5).map((colStatus) => {
              const colTasks = filteredTasks.filter((t) => getEffectiveStatus(t) === colStatus);
              const draggedTask = draggedTaskId
                ? records.tasks.find((item) => item.id === draggedTaskId)
                : null;
              const isDropTarget =
                dragOverStatus === colStatus &&
                Boolean(draggedTask) &&
                getEffectiveStatus(draggedTask!) !== colStatus;
              const isDropBlocked =
                isDropTarget &&
                Boolean(draggedTask) &&
                (DEPENDENCY_GUARDED_STATUSES as readonly string[]).includes(colStatus) &&
                isTaskStartBlocked(draggedTask!, records.tasks, getEffectiveStatus);

              return (
                <div
                  key={colStatus}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverStatus !== colStatus) setDragOverStatus(colStatus);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setDragOverStatus((prev) => (prev === colStatus ? null : prev));
                    }
                  }}
                  onDrop={(e) => void handleDropOnColumn(e, colStatus)}
                  className={`rounded-lg p-3 min-h-[340px] flex flex-col border transition-colors ${
                    isDropBlocked
                      ? 'bg-amber-50/70 border-amber-400 border-dashed'
                      : isDropTarget
                        ? 'bg-[#176B68]/[0.05] border-[#176B68] border-dashed'
                        : 'bg-[#F7F8FA] border-[#E5E8EE]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3 px-1">
                    <span className="text-xs font-semibold text-[#14263D]">{colStatus}</span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">{colTasks.length}</span>
                  </div>

                  {isDropTarget && (
                    <div
                      className={`mb-2.5 px-2.5 py-1.5 rounded border border-dashed text-[11px] font-medium text-center ${
                        isDropBlocked
                          ? 'border-amber-400 bg-white text-amber-900'
                          : 'border-[#176B68]/60 bg-white/90 text-[#176B68]'
                      }`}
                    >
                      {isDropBlocked
                        ? `Blocked until predecessor(s) finish`
                        : `Drop to move to ${colStatus}`}
                    </div>
                  )}

                  <div className="space-y-2.5 flex-1">
                    {colTasks.map((t) => {
                      const p = t.payload as TaskPayload;
                      const checklist = Array.isArray(p.checklist) ? p.checklist : [];
                      const doneCheck = checklist.filter((c) => c.done).length;
                      const isSelfAdded =
                        Boolean(p.createdBy) &&
                        p.createdBy.trim().toLowerCase() === (p.assignedTo || '').trim().toLowerCase();
                      const isDragging = draggedTaskId === t.id;
                      const currentStatus = getEffectiveStatus(t);
                      const resolvedDeps = resolveTaskDependencies(
                        getExplicitTaskDependencies(t),
                        records.tasks,
                        getEffectiveStatus
                      );
                      const activeBlockingDeps =
                        currentStatus !== 'Completed' && currentStatus !== 'Cancelled'
                          ? resolvedDeps.filter((d) => d.isBlocking)
                          : [];
                      const isCardBlocked = activeBlockingDeps.length > 0;

                      return (
                        <div
                          key={t.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', t.id);
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggedTaskId(t.id);
                          }}
                          onDragEnd={() => {
                            setDraggedTaskId(null);
                            setDragOverStatus(null);
                          }}
                          onClick={() => openEditTask(t)}
                          className={`border rounded-md p-3 cursor-grab active:cursor-grabbing transition-all ${
                            isDragging
                              ? 'opacity-45 border-[#176B68] bg-white'
                              : isCardBlocked
                                ? 'bg-amber-50/40 border-amber-300 hover:border-amber-500'
                                : 'bg-white border-[#E5E8EE] hover:border-[#C6A66B]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-1.5 min-w-0">
                              <GripVertical
                                className="w-3.5 h-3.5 text-slate-300 shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <div className="text-xs font-semibold text-[#14263D] leading-snug">
                                {t.title}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0 mt-0.5">
                              {getUnreadAlertsForTask(t.title).length > 0 && (
                                <button
                                  type="button"
                                  title="Unread update alert — click to mark read"
                                  aria-label={`Mark alerts read for ${t.title}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    markTaskAlertsRead(t.title);
                                  }}
                                  className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-[#F5F1E8] border border-[#C6A66B]/60 text-[10px] font-mono text-[#14263D] tabular-nums"
                                >
                                  <Bell className="w-2.5 h-2.5 text-[#176B68]" />
                                  <span>{getUnreadAlertsForTask(t.title).length}</span>
                                </button>
                              )}
                              {currentStatus !== 'Completed' &&
                                (isCardBlocked ? (
                                  <button
                                    type="button"
                                    title={`Blocked until ${activeBlockingDeps
                                      .map((d) => d.predecessor?.title || d.dependency.predecessorTaskId)
                                      .join(', ')} is Completed`}
                                    aria-label={`${t.title} is blocked by incomplete dependencies`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleQuickStatusChange(t, 'Completed');
                                    }}
                                    className="w-4 h-4 rounded border border-amber-300 bg-amber-100/80 text-amber-800 flex items-center justify-center"
                                  >
                                    <Lock className="w-2.5 h-2.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    title="Mark Completed"
                                    aria-label={`Complete ${t.title}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleQuickStatusChange(t, 'Completed');
                                    }}
                                    className="w-4 h-4 rounded-full border border-slate-300 hover:border-[#176B68] hover:text-[#176B68] text-transparent flex items-center justify-center"
                                  >
                                    <Check className="w-2.5 h-2.5" />
                                  </button>
                                ))}
                            </div>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 pl-5">
                            {p.department} · <span className="font-medium text-[#14263D]">{p.assignedTo}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 pl-5">
                            {isSelfAdded ? 'Self-created task' : `Assigned by ${p.createdBy || 'Manager'}`}
                          </div>

                          {resolvedDeps.length > 0 && currentStatus !== 'Completed' && currentStatus !== 'Cancelled' && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={`mt-2 px-2 py-1.5 rounded border text-[11px] ${
                                isCardBlocked
                                  ? 'bg-amber-50/90 border-amber-200 text-amber-950'
                                  : 'bg-[#176B68]/[0.06] border-[#176B68]/25 text-[#14263D]'
                              }`}
                            >
                              {isCardBlocked ? (
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-1 font-semibold text-amber-900">
                                    <Lock className="w-3 h-3 text-amber-700 shrink-0" />
                                    <span>
                                      Blocked · Complete first ({activeBlockingDeps.length})
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-amber-900/90 leading-snug pl-4 space-y-0.5">
                                    {activeBlockingDeps.slice(0, 2).map((dep) => (
                                      <div key={dep.dependency.predecessorTaskId} className="truncate">
                                        {dep.predecessor ? (
                                          <button
                                            type="button"
                                            onClick={() => openEditTask(dep.predecessor!)}
                                            className="font-medium underline decoration-amber-400 hover:text-[#14263D] truncate max-w-full text-left"
                                          >
                                            {dep.predecessor.title}
                                          </button>
                                        ) : (
                                          <span>{dep.dependency.predecessorTaskId}</span>
                                        )}{' '}
                                        <span className="font-mono text-[10px] text-amber-800/80">
                                          ({dep.predecessorStatus})
                                        </span>
                                      </div>
                                    ))}
                                    {activeBlockingDeps.length > 2 && (
                                      <div className="text-[10px] font-mono text-amber-800">
                                        +{activeBlockingDeps.length - 2} more blocking
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1 text-[11px] text-[#176B68] font-medium">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span>
                                    Ready · {resolvedDeps.length} predecessor
                                    {resolvedDeps.length > 1 ? 's' : ''} done
                                  </span>
                                </div>
                              )}
                              {(() => {
                                const todayIsoVal = toIsoToday(0);
                                const hasConflict = resolvedDeps.some(
                                  (dep) =>
                                    dep.predecessor &&
                                    !dep.isCompleted &&
                                    hasFinishToStartConflict(dep.predecessor, t, todayIsoVal)
                                );
                                if (!hasConflict) return null;
                                const cardSuggestion = suggestOptimalTaskSchedule({
                                  taskId: t.id,
                                  status: currentStatus,
                                  startDate: p.startDate,
                                  deadline: p.deadline,
                                  estimatedHours: p.estimatedHours,
                                  dependencies: getExplicitTaskDependencies(t),
                                  allTasks: records.tasks,
                                  todayIso: todayIsoVal,
                                  getEffectiveStatus,
                                });
                                return (
                                  <div className="mt-1.5 pt-1 border-t border-amber-200/70 flex items-center justify-between gap-2 text-[10px] text-rose-800">
                                    <span className="font-mono tabular-nums truncate">
                                      Suggested start: {formatUKDate(cardSuggestion.suggestedStartDate)}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleUpdateTaskDates(
                                          t,
                                          cardSuggestion.suggestedStartDate,
                                          cardSuggestion.suggestedDeadline
                                        )
                                      }
                                      className="font-semibold text-[#14263D] underline decoration-[#C6A66B] hover:text-[#176B68] shrink-0"
                                    >
                                      Apply
                                    </button>
                                  </div>
                                );
                              })()}
                            </div>
                          )}

                          {checklist.length > 0 && (
                            <div className="mt-2 h-1 w-full bg-[#E5E8EE] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#176B68] transition-all"
                                style={{
                                  width: `${Math.round((doneCheck / checklist.length) * 100)}%`,
                                }}
                              />
                            </div>
                          )}

                          <div className="mt-2.5 pt-2 border-t border-[#E5E8EE] flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5">
                              <PriorityTag
                                priority={p.priority}
                                ariaLabel={`Change priority for ${t.title}`}
                                onChange={(nextPrio) => void handleQuickPriorityChange(t, nextPrio)}
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpandSubtasks(t.id);
                                }}
                                title={
                                  expandedSubtasks[t.id]
                                    ? 'Hide sub-tasks'
                                    : 'Expand or add sub-tasks'
                                }
                                className={`inline-flex items-center gap-1 font-mono tabular-nums px-1.5 py-0.5 rounded border transition-colors ${
                                  expandedSubtasks[t.id]
                                    ? 'bg-[#F5F1E8] border-[#C6A66B]/60 text-[#14263D]'
                                    : 'border-transparent text-slate-500 hover:bg-[#F7F8FA] hover:text-[#14263D]'
                                }`}
                              >
                                <CheckSquare className="w-3 h-3 text-[#176B68]" />
                                <span>
                                  {checklist.length > 0
                                    ? `${doneCheck}/${checklist.length}`
                                    : '+ Steps'}
                                </span>
                                {expandedSubtasks[t.id] ? (
                                  <ChevronDown className="w-2.5 h-2.5" />
                                ) : (
                                  <ChevronRight className="w-2.5 h-2.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpandAttachments(t.id);
                                }}
                                title={
                                  expandedAttachments[t.id]
                                    ? 'Hide attached files'
                                    : 'View or attach supporting files and images'
                                }
                                className={`inline-flex items-center gap-1 font-mono tabular-nums px-1.5 py-0.5 rounded border transition-colors ${
                                  expandedAttachments[t.id]
                                    ? 'bg-[#F5F1E8] border-[#C6A66B]/60 text-[#14263D]'
                                    : 'border-transparent text-slate-500 hover:bg-[#F7F8FA] hover:text-[#14263D]'
                                }`}
                              >
                                <Paperclip className="w-3 h-3 text-[#176B68]" />
                                <span>
                                  {Array.isArray(p.attachments) && p.attachments.length > 0
                                    ? p.attachments.length
                                    : '+ File'}
                                </span>
                              </button>
                              {resolvedDeps.length > 0 && (
                                <span
                                  className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                                    isCardBlocked ? 'text-amber-800 font-semibold' : 'text-slate-500'
                                  }`}
                                  title={
                                    isCardBlocked
                                      ? `Blocked by ${activeBlockingDeps.length} incomplete predecessor(s)`
                                      : `Depends on ${resolvedDeps.length} task(s)`
                                  }
                                >
                                  {isCardBlocked ? (
                                    <Lock className="w-3 h-3 text-amber-700" />
                                  ) : (
                                    <GitBranch className="w-3 h-3 text-[#176B68]" />
                                  )}
                                  {resolvedDeps.length}
                                </span>
                              )}
                              {(() => {
                                const loggedHours = Math.max(
                                  parseHoursInput(p.actualHours),
                                  getSubtasksTimeSpent(checklist)
                                );
                                if (loggedHours <= 0) return null;
                                return (
                                  <span
                                    className="inline-flex items-center gap-1 font-mono text-slate-500 tabular-nums"
                                    title={`Time spent: ${formatHoursSpent(loggedHours)}${
                                      parseHoursInput(p.estimatedHours) > 0
                                        ? ` of ${formatHoursSpent(p.estimatedHours)} estimated`
                                        : ''
                                    }`}
                                  >
                                    <Clock className="w-3 h-3 text-[#176B68]" />
                                    {formatHoursSpent(loggedHours)}
                                  </span>
                                );
                              })()}
                            </div>
                            <span className="font-mono text-slate-500 tabular-nums flex items-center gap-1 shrink-0">
                              <Calendar className="w-3 h-3" />
                              {formatUKDate(p.deadline)}
                            </span>
                          </div>

                          {expandedSubtasks[t.id] && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="mt-2.5 pt-2.5 border-t border-[#E5E8EE] space-y-1.5"
                            >
                              {checklist.length === 0 ? (
                                <div className="text-[11px] text-slate-400">
                                  No sub-tasks yet. Break this task into steps below.
                                </div>
                              ) : (
                                <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                                  {checklist.map((item, idx) => {
                                    const draftKey = `${t.id}:${idx}`;
                                    const draftVal =
                                      inlineSubtaskHoursDrafts[draftKey] !== undefined
                                        ? inlineSubtaskHoursDrafts[draftKey]
                                        : parseHoursInput(item.timeSpentHours) > 0
                                          ? String(parseHoursInput(item.timeSpentHours))
                                          : '';
                                    return (
                                      <div
                                        key={item.id || `${t.id}-sub-${idx}`}
                                        className="flex items-start justify-between gap-2 text-[11px] py-0.5 hover:bg-[#F7F8FA] rounded px-1"
                                      >
                                        <label className="flex items-start gap-1.5 cursor-pointer min-w-0 flex-1">
                                          <input
                                            type="checkbox"
                                            checked={Boolean(item.done)}
                                            onChange={() => void handleToggleBoardSubtask(t, idx)}
                                            className="accent-[#176B68] mt-0.5 shrink-0"
                                          />
                                          <div className="min-w-0 flex-1">
                                            <span
                                              className={
                                                item.done
                                                  ? 'line-through text-slate-400'
                                                  : 'text-[#14263D]'
                                              }
                                            >
                                              {item.label}
                                            </span>
                                            {(item.assignee || item.dueDate) && (
                                              <div className="text-[10px] text-slate-400 font-mono">
                                                {[
                                                  item.assignee,
                                                  item.dueDate ? formatUKDate(item.dueDate) : '',
                                                ]
                                                  .filter(Boolean)
                                                  .join(' · ')}
                                              </div>
                                            )}
                                          </div>
                                        </label>
                                        <div className="flex items-center gap-0.5 shrink-0">
                                          <input
                                            type="number"
                                            min={0}
                                            step={0.25}
                                            aria-label={`Time spent in hours for ${item.label}`}
                                            value={draftVal}
                                            placeholder="0"
                                            onChange={(e) =>
                                              setInlineSubtaskHoursDrafts((prev) => ({
                                                ...prev,
                                                [draftKey]: e.target.value,
                                              }))
                                            }
                                            onBlur={(e) => {
                                              const val = e.target.value;
                                              setInlineSubtaskHoursDrafts((prev) => {
                                                const next = { ...prev };
                                                delete next[draftKey];
                                                return next;
                                              });
                                              void handleUpdateBoardSubtaskTime(t, idx, val);
                                            }}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                (e.currentTarget as HTMLInputElement).blur();
                                              }
                                            }}
                                            className="w-12 px-1 py-0.5 text-[10px] font-mono tabular-nums text-right border border-[#E5E8EE] rounded bg-white text-[#14263D] focus:outline-none focus:border-[#14263D]"
                                          />
                                          <span className="text-[10px] font-mono text-slate-400">h</span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="flex gap-1 pt-1">
                                <input
                                  value={inlineSubtaskDrafts[t.id] || ''}
                                  onChange={(e) =>
                                    setInlineSubtaskDrafts((prev) => ({
                                      ...prev,
                                      [t.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleQuickAddBoardSubtask(t);
                                    }
                                  }}
                                  placeholder="Add sub-task step..."
                                  className="flex-1 min-w-0 px-2 py-1 text-[11px] border border-[#E5E8EE] rounded bg-[#F7F8FA] focus:bg-white focus:outline-none focus:border-[#14263D]"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  step={0.25}
                                  aria-label={`New sub-task hours for ${t.title}`}
                                  value={inlineSubtaskNewHours[t.id] || ''}
                                  onChange={(e) =>
                                    setInlineSubtaskNewHours((prev) => ({
                                      ...prev,
                                      [t.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleQuickAddBoardSubtask(t);
                                    }
                                  }}
                                  placeholder="0h"
                                  className="w-12 px-1.5 py-1 text-[11px] font-mono tabular-nums text-right border border-[#E5E8EE] rounded bg-[#F7F8FA] focus:bg-white focus:outline-none focus:border-[#14263D]"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleQuickAddBoardSubtask(t)}
                                  className="px-2 py-1 bg-[#14263D] text-white rounded text-[11px] font-medium hover:bg-[#1e3757] shrink-0"
                                >
                                  Add
                                </button>
                              </div>
                            </div>
                          )}

                          {expandedAttachments[t.id] && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (e.dataTransfer.files?.length) {
                                  void handleBoardUploadFiles(t, e.dataTransfer.files);
                                }
                              }}
                              className="mt-2.5 pt-2.5 border-t border-[#E5E8EE] space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold text-[#14263D]">
                                  Files &amp; Images ({Array.isArray(p.attachments) ? p.attachments.length : 0})
                                </span>
                                <button
                                  type="button"
                                  disabled={boardUploadingTaskId === t.id}
                                  onClick={() => {
                                    boardUploadTaskRef.current = t;
                                    boardFileInputRef.current?.click();
                                  }}
                                  className="inline-flex items-center gap-1 text-[#176B68] font-medium hover:underline disabled:opacity-50"
                                >
                                  <Upload className="w-3 h-3" />
                                  <span>
                                    {boardUploadingTaskId === t.id && uploadProgress
                                      ? `${uploadProgress.percent}%`
                                      : 'Attach File'}
                                  </span>
                                </button>
                              </div>

                              {boardUploadingTaskId === t.id && uploadProgress && (
                                <div className="space-y-1">
                                  <div className="flex justify-between text-[10px] font-mono text-slate-500 tabular-nums">
                                    <span className="truncate">{uploadProgress.fileName}</span>
                                    <span>{uploadProgress.percent}%</span>
                                  </div>
                                  <div className="h-1 w-full bg-[#E5E8EE] rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-[#176B68] transition-all"
                                      style={{ width: `${uploadProgress.percent}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                              {!Array.isArray(p.attachments) || p.attachments.length === 0 ? (
                                <div className="text-[11px] text-slate-400">
                                  Drop files or images here to upload to Firebase Storage.
                                </div>
                              ) : (
                                <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                                  {p.attachments.map((att) => {
                                    const isImg = isPreviewableImage(att.mimeType, att.name);
                                    return (
                                      <div
                                        key={att.id}
                                        className="flex items-center justify-between gap-2 bg-[#F7F8FA] border border-[#E5E8EE] rounded px-2 py-1 text-[11px]"
                                      >
                                        <button
                                          type="button"
                                          onClick={() => void handlePreviewAttachment(att)}
                                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                                          title="Preview or download"
                                        >
                                          {isImg && att.downloadUrl ? (
                                            <img
                                              src={att.downloadUrl}
                                              alt={att.name}
                                              className="w-6 h-6 rounded object-cover border border-[#E5E8EE] shrink-0"
                                            />
                                          ) : isImg ? (
                                            <ImageIcon className="w-3.5 h-3.5 text-[#176B68] shrink-0" />
                                          ) : (
                                            <FileText className="w-3.5 h-3.5 text-[#176B68] shrink-0" />
                                          )}
                                          <span className="truncate text-[#14263D] font-medium">
                                            {att.name}
                                          </span>
                                        </button>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => void handleDownloadAttachment(att)}
                                            aria-label={`Download ${att.name}`}
                                            className="p-0.5 text-slate-500 hover:text-[#14263D]"
                                          >
                                            <Download className="w-3 h-3" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => void handleBoardRemoveAttachment(t, att)}
                                            aria-label={`Remove ${att.name}`}
                                            className="p-0.5 text-slate-400 hover:text-rose-700"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => openNewTaskModal(colStatus)}
                    className="mt-3 w-full py-1.5 text-xs text-slate-500 hover:text-[#14263D] hover:bg-white rounded border border-transparent hover:border-[#E5E8EE] transition-colors inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add task</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === 'list' && (
        <div className="bg-white border border-[#E5E8EE] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F8FA] border-b border-[#E5E8EE] text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Task</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Department &amp; Assignee</th>
                  <th className="px-4 py-3">Created By</th>
                  <th className="px-4 py-3">Deadline</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE] text-sm">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                      No tasks match the selected filters. Click &ldquo;Assign / New Task&rdquo; to create one.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((t) => {
                    const p = t.payload as TaskPayload;
                    const attachCount = Array.isArray(p.attachments) ? p.attachments.length : 0;
                    const checklist = Array.isArray(p.checklist) ? p.checklist : [];
                    const subtaskCount = checklist.length;
                    const doneCheck = checklist.filter((c) => c.done).length;
                    const isSubExpanded = Boolean(expandedSubtasks[t.id]);
                    const currentStatus = getEffectiveStatus(t);
                    const resolvedDeps = resolveTaskDependencies(
                      getExplicitTaskDependencies(t),
                      records.tasks,
                      getEffectiveStatus
                    );
                    const activeBlockingDeps =
                      currentStatus !== 'Completed' && currentStatus !== 'Cancelled'
                        ? resolvedDeps.filter((d) => d.isBlocking)
                        : [];
                    const isRowBlocked = activeBlockingDeps.length > 0;

                    return (
                      <React.Fragment key={t.id}>
                        <tr
                          onClick={() => openEditTask(t)}
                          className={`cursor-pointer transition-colors ${
                            isRowBlocked
                              ? 'bg-amber-50/45 hover:bg-amber-50/80'
                              : 'hover:bg-[#F5F1E8]/40'
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              {isRowBlocked && (
                                <Lock
                                  className="w-3.5 h-3.5 text-amber-700 shrink-0"
                                  aria-label="Blocked by predecessor"
                                />
                              )}
                              <span className="font-medium text-[#14263D]">{t.title}</span>
                              {getUnreadAlertsForTask(t.title).length > 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    markTaskAlertsRead(t.title);
                                  }}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F5F1E8] border border-[#C6A66B]/60 text-[10px] font-mono text-[#14263D] tabular-nums"
                                >
                                  <Bell className="w-2.5 h-2.5 text-[#176B68]" />
                                  <span>{getUnreadAlertsForTask(t.title).length} alert</span>
                                </button>
                              )}
                            </div>
                            {isRowBlocked && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-amber-900"
                              >
                                <span className="font-semibold">Blocked until completed:</span>
                                {activeBlockingDeps.slice(0, 2).map((dep, idx) => (
                                  <React.Fragment key={dep.dependency.predecessorTaskId}>
                                    {idx > 0 && <span className="text-amber-700">·</span>}
                                    {dep.predecessor ? (
                                      <button
                                        type="button"
                                        onClick={() => openEditTask(dep.predecessor!)}
                                        className="underline decoration-amber-400 hover:text-[#14263D] font-medium"
                                      >
                                        {dep.predecessor.title}
                                      </button>
                                    ) : (
                                      <span>{dep.dependency.predecessorTaskId}</span>
                                    )}
                                    <span className="font-mono text-[10px] text-amber-800/80">
                                      ({dep.predecessorStatus})
                                    </span>
                                  </React.Fragment>
                                ))}
                                {activeBlockingDeps.length > 2 && (
                                  <span className="font-mono text-[10px] text-amber-800">
                                    +{activeBlockingDeps.length - 2} more
                                  </span>
                                )}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpandSubtasks(t.id);
                                }}
                                className="inline-flex items-center gap-1 text-[#14263D] hover:text-[#176B68]"
                              >
                                {isSubExpanded ? (
                                  <ChevronDown className="w-3 h-3" />
                                ) : (
                                  <ChevronRight className="w-3 h-3" />
                                )}
                                <CheckSquare className="w-3 h-3 text-[#176B68]" />
                                <span>
                                  {subtaskCount > 0
                                    ? `${doneCheck}/${subtaskCount} sub-tasks`
                                    : 'Add sub-tasks'}
                                </span>
                              </button>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpandAttachments(t.id);
                                }}
                                className="inline-flex items-center gap-1 text-[#176B68] hover:underline"
                              >
                                <Paperclip className="w-3 h-3" />
                                <span>
                                  {attachCount > 0
                                    ? `${attachCount} ${attachCount === 1 ? 'file' : 'files'}`
                                    : 'Attach file'}
                                </span>
                              </button>
                              {resolvedDeps.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={`inline-flex items-center gap-1 ${
                                      isRowBlocked ? 'text-amber-800 font-semibold' : 'text-[#176B68]'
                                    }`}
                                  >
                                    {isRowBlocked ? (
                                      <Lock className="w-3 h-3 text-amber-700" />
                                    ) : (
                                      <CheckCircle2 className="w-3 h-3 text-[#176B68]" />
                                    )}
                                    {isRowBlocked
                                      ? `${activeBlockingDeps.length} blocking`
                                      : `${resolvedDeps.length} ${
                                          resolvedDeps.length === 1 ? 'dependency' : 'dependencies'
                                        } ready`}
                                  </span>
                                </>
                              )}
                              {(() => {
                                const loggedHours = Math.max(
                                  parseHoursInput(p.actualHours),
                                  getSubtasksTimeSpent(checklist)
                                );
                                const estHours = parseHoursInput(p.estimatedHours);
                                if (loggedHours <= 0 && estHours <= 0) return null;
                                return (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 text-[#14263D]">
                                      <Clock className="w-3 h-3 text-[#176B68]" />
                                      {loggedHours > 0
                                        ? `${formatHoursSpent(loggedHours)} spent`
                                        : '0h spent'}
                                      {estHours > 0 ? ` / ${formatHoursSpent(estHours)} est.` : ''}
                                    </span>
                                  </>
                                );
                              })()}
                            </div>
                          </td>
                          <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                            <PriorityTag
                              priority={p.priority}
                              ariaLabel={`Priority for ${t.title}`}
                              onChange={(nextPrio) => void handleQuickPriorityChange(t, nextPrio)}
                            />
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            <div className="font-medium text-[#14263D]">{p.assignedTo}</div>
                            <div className="text-slate-500">{p.department}</div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">{p.createdBy || 'Team'}</td>
                          <td className="px-4 py-3 text-xs font-mono tabular-nums">{formatUKDate(p.deadline)}</td>
                          <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                            <select
                              aria-label={`Status for ${t.title}`}
                              value={currentStatus}
                              onChange={(e) => void handleQuickStatusChange(t, e.target.value)}
                              title={
                                isRowBlocked
                                  ? 'Some statuses are blocked until predecessor tasks are Completed'
                                  : undefined
                              }
                              className={`text-xs border rounded px-2 py-1 ${
                                isRowBlocked
                                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                                  : 'border-[#E5E8EE] bg-[#F7F8FA] text-[#14263D]'
                              }`}
                            >
                              {TASK_STATUSES.map((s) => {
                                const isBlockedOption =
                                  isRowBlocked &&
                                  (DEPENDENCY_GUARDED_STATUSES as readonly string[]).includes(s) &&
                                  currentStatus !== s;
                                return (
                                  <option key={s} value={s} disabled={isBlockedOption}>
                                    {isBlockedOption ? `${s} (Blocked)` : s}
                                  </option>
                                );
                              })}
                            </select>
                          </td>
                          <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            {canDeleteTask(t) ? (
                              <button
                                type="button"
                                onClick={() => void deleteRecord('tasks', t.id)}
                                aria-label={`Delete ${t.title}`}
                                className="p-1.5 text-slate-400 hover:text-rose-700"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">Assigned</span>
                            )}
                          </td>
                        </tr>
                        {isSubExpanded && (
                          <tr className="bg-[#F7F8FA]/80">
                            <td colSpan={7} className="px-6 py-3">
                              <div className="max-w-3xl space-y-2 text-xs">
                                {(() => {
                                  const subtasksHours = getSubtasksTimeSpent(checklist);
                                  return (
                                    <div className="flex items-center justify-between">
                                      <span className="font-semibold text-[#14263D]">
                                        Sub-tasks Breakdown ({doneCheck}/{subtaskCount} done
                                        {subtasksHours > 0
                                          ? ` · ${formatHoursSpent(subtasksHours)} spent`
                                          : ''}
                                        )
                                      </span>
                                      {subtaskCount > 0 && (
                                        <span className="font-mono text-slate-500 tabular-nums">
                                          {Math.round((doneCheck / subtaskCount) * 100)}%
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                                {subtaskCount > 0 && (
                                  <div className="h-1.5 w-full bg-[#E5E8EE] rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-[#176B68] transition-all"
                                      style={{
                                        width: `${Math.round((doneCheck / subtaskCount) * 100)}%`,
                                      }}
                                    />
                                  </div>
                                )}
                                <div className="space-y-1">
                                  {checklist.map((item, idx) => {
                                    const draftKey = `${t.id}:${idx}`;
                                    const draftVal =
                                      inlineSubtaskHoursDrafts[draftKey] !== undefined
                                        ? inlineSubtaskHoursDrafts[draftKey]
                                        : parseHoursInput(item.timeSpentHours) > 0
                                          ? String(parseHoursInput(item.timeSpentHours))
                                          : '';
                                    return (
                                      <div
                                        key={item.id || `${t.id}-list-sub-${idx}`}
                                        className="flex items-center justify-between gap-3 bg-white border border-[#E5E8EE] rounded px-3 py-1.5"
                                      >
                                        <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                                          <input
                                            type="checkbox"
                                            checked={Boolean(item.done)}
                                            onChange={() => void handleToggleBoardSubtask(t, idx)}
                                            className="accent-[#176B68]"
                                          />
                                          <span
                                            className={
                                              item.done
                                                ? 'line-through text-slate-400'
                                                : 'text-[#14263D]'
                                            }
                                          >
                                            {item.label}
                                          </span>
                                        </label>
                                        <div className="flex items-center gap-3 shrink-0">
                                          {(item.assignee || item.dueDate) && (
                                            <span className="text-[11px] font-mono text-slate-400">
                                              {[
                                                item.assignee,
                                                item.dueDate ? formatUKDate(item.dueDate) : '',
                                              ]
                                                .filter(Boolean)
                                                .join(' · ')}
                                            </span>
                                          )}
                                          <div className="flex items-center gap-1">
                                            <Clock className="w-3 h-3 text-slate-400" />
                                            <input
                                              type="number"
                                              min={0}
                                              step={0.25}
                                              aria-label={`Time spent in hours for ${item.label}`}
                                              value={draftVal}
                                              placeholder="0"
                                              onChange={(e) =>
                                                setInlineSubtaskHoursDrafts((prev) => ({
                                                  ...prev,
                                                  [draftKey]: e.target.value,
                                                }))
                                              }
                                              onBlur={(e) => {
                                                const val = e.target.value;
                                                setInlineSubtaskHoursDrafts((prev) => {
                                                  const next = { ...prev };
                                                  delete next[draftKey];
                                                  return next;
                                                });
                                                void handleUpdateBoardSubtaskTime(t, idx, val);
                                              }}
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                  e.preventDefault();
                                                  (e.currentTarget as HTMLInputElement).blur();
                                                }
                                              }}
                                              className="w-14 px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-right border border-[#E5E8EE] rounded bg-[#F7F8FA] focus:bg-white focus:outline-none focus:border-[#14263D]"
                                            />
                                            <span className="text-[11px] font-mono text-slate-400">hrs</span>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                                <div className="flex gap-2 pt-1">
                                  <input
                                    value={inlineSubtaskDrafts[t.id] || ''}
                                    onChange={(e) =>
                                      setInlineSubtaskDrafts((prev) => ({
                                        ...prev,
                                        [t.id]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void handleQuickAddBoardSubtask(t);
                                      }
                                    }}
                                    placeholder="Add a manageable checklist step..."
                                    className="flex-1 px-2.5 py-1.5 text-xs border border-[#E5E8EE] rounded bg-white"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.25}
                                    aria-label={`New sub-task hours for ${t.title}`}
                                    value={inlineSubtaskNewHours[t.id] || ''}
                                    onChange={(e) =>
                                      setInlineSubtaskNewHours((prev) => ({
                                        ...prev,
                                        [t.id]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void handleQuickAddBoardSubtask(t);
                                      }
                                    }}
                                    placeholder="0h"
                                    className="w-16 px-2 py-1.5 text-xs font-mono tabular-nums text-right border border-[#E5E8EE] rounded bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void handleQuickAddBoardSubtask(t)}
                                    className="px-3 py-1.5 bg-[#14263D] text-white rounded text-xs font-medium hover:bg-[#1e3757]"
                                  >
                                    Add Step
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                        {expandedAttachments[t.id] && (
                          <tr
                            className="bg-[#F7F8FA]/80"
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (e.dataTransfer.files?.length) {
                                void handleBoardUploadFiles(t, e.dataTransfer.files);
                              }
                            }}
                          >
                            <td colSpan={7} className="px-6 py-3">
                              <div className="max-w-3xl space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-semibold text-[#14263D]">
                                    Supporting Files &amp; Images ({attachCount})
                                  </span>
                                  <button
                                    type="button"
                                    disabled={boardUploadingTaskId === t.id}
                                    onClick={() => {
                                      boardUploadTaskRef.current = t;
                                      boardFileInputRef.current?.click();
                                    }}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#14263D] text-white rounded text-[11px] font-medium hover:bg-[#1e3757] disabled:opacity-50"
                                  >
                                    <Upload className="w-3 h-3 text-[#C6A66B]" />
                                    <span>
                                      {boardUploadingTaskId === t.id && uploadProgress
                                        ? `Uploading ${uploadProgress.percent}%`
                                        : 'Attach File / Image'}
                                    </span>
                                  </button>
                                </div>

                                {boardUploadingTaskId === t.id && uploadProgress && (
                                  <div className="space-y-1">
                                    <div className="flex justify-between text-[11px] font-mono text-slate-500 tabular-nums">
                                      <span className="truncate">{uploadProgress.fileName}</span>
                                      <span>{uploadProgress.percent}%</span>
                                    </div>
                                    <div className="h-1.5 w-full bg-[#E5E8EE] rounded-full overflow-hidden">
                                      <div
                                        className="h-full bg-[#176B68] transition-all"
                                        style={{ width: `${uploadProgress.percent}%` }}
                                      />
                                    </div>
                                  </div>
                                )}

                                {attachCount === 0 ? (
                                  <div className="text-slate-500 bg-white border border-dashed border-[#E5E8EE] rounded px-3 py-2.5">
                                    No supporting files yet. Drop documents or images here, or click &ldquo;Attach File / Image&rdquo; to upload to Firebase Storage.
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {(p.attachments || []).map((att) => {
                                      const isImg = isPreviewableImage(att.mimeType, att.name);
                                      return (
                                        <div
                                          key={att.id}
                                          className="flex items-center justify-between gap-2 bg-white border border-[#E5E8EE] rounded px-3 py-2"
                                        >
                                          <button
                                            type="button"
                                            onClick={() => void handlePreviewAttachment(att)}
                                            className="flex items-center gap-2 min-w-0 flex-1 text-left"
                                          >
                                            {isImg && att.downloadUrl ? (
                                              <img
                                                src={att.downloadUrl}
                                                alt={att.name}
                                                className="w-8 h-8 rounded object-cover border border-[#E5E8EE] shrink-0"
                                              />
                                            ) : isImg ? (
                                              <ImageIcon className="w-4 h-4 text-[#176B68] shrink-0" />
                                            ) : (
                                              <FileText className="w-4 h-4 text-[#176B68] shrink-0" />
                                            )}
                                            <div className="min-w-0">
                                              <div className="font-medium text-[#14263D] truncate">
                                                {att.name}
                                              </div>
                                              <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                                                {att.category}
                                                {att.sizeBytes > 0 ? ` · ${formatFileSize(att.sizeBytes)}` : ''}
                                              </div>
                                            </div>
                                          </button>
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => void handleDownloadAttachment(att)}
                                              aria-label={`Download ${att.name}`}
                                              className="p-1 text-slate-500 hover:text-[#14263D]"
                                            >
                                              <Download className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => void handleBoardRemoveAttachment(t, att)}
                                              aria-label={`Remove ${att.name}`}
                                              className="p-1 text-slate-400 hover:text-rose-700"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <input
        ref={boardFileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_FILE_INPUT_ATTR}
        onChange={(e) => {
          const targetTask = boardUploadTaskRef.current;
          if (targetTask && e.target.files?.length) {
            void handleBoardUploadFiles(targetTask, e.target.files);
          }
          e.target.value = '';
        }}
        className="hidden"
      />

      {viewMode === 'gantt' && (
        <TaskGanttTimeline
          tasks={filteredTasks}
          allTasks={records.tasks}
          projects={records.projects}
          todayIso={toIsoToday(0)}
          getEffectiveStatus={getEffectiveStatus}
          onSelectTask={openEditTask}
          onUpdateTaskDates={handleUpdateTaskDates}
          onUpdateTaskDependencies={handleUpdateTaskDependencies}
          onAutoScheduleTasks={handleAutoScheduleTasks}
          onCreateTaskForProject={(projId) => openNewTaskModal('To Do', undefined, projId)}
        />
      )}

      {viewMode === 'projects' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E5E8EE] rounded-lg px-4 py-3">
            <div className="text-xs text-slate-600">
              Manage multi-phase UK launch programmes, milestones, budgets, and live task completion across projects.
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('gantt')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E5E8EE] bg-[#F7F8FA] rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F5F1E8]"
              >
                <GitBranch className="w-3.5 h-3.5 text-[#176B68]" />
                <span>View Gantt Timeline</span>
              </button>
              <button
                type="button"
                onClick={openCreateProjectModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
              >
                <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
                <span>New Project</span>
              </button>
            </div>
          </div>

          {records.projects.length === 0 ? (
            <div className="bg-white border border-[#E5E8EE] rounded-lg p-8 text-center space-y-3">
              <p className="text-sm text-slate-500">No launch or operational projects created yet.</p>
              <button
                type="button"
                onClick={openCreateProjectModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
                <span>Create First Project</span>
              </button>
            </div>
          ) : (
            records.projects.map((proj) => {
              const p = proj.payload as ProjectPayload;
              const projTasks = records.tasks.filter(
                (t) => (t.payload as TaskPayload).projectId === proj.id
              );
              const doneProjTasks = projTasks.filter((t) => getEffectiveStatus(t) === 'Completed').length;
              const projHoursLogged = Math.round(
                projTasks.reduce(
                  (s, t) => s + parseHoursInput((t.payload as TaskPayload).actualHours),
                  0
                ) * 100
              ) / 100;
              const canManageProject =
                isExecutiveAssigner || (Boolean(firebaseUser?.uid) && proj.ownerId === firebaseUser?.uid);

              return (
                <div key={proj.id} className="bg-white border border-[#E5E8EE] rounded-lg p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E5E8EE]">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-semibold text-[#14263D]">{proj.title}</h2>
                        <span className="text-xs font-medium text-[#176B68]">· {proj.status}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 max-w-3xl">{p.description}</p>
                      <div className="text-xs text-slate-500 mt-2 font-mono tabular-nums flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>Budget: {formatGBP(p.budgetGbp)}</span>
                        <span>Window: {formatUKDate(p.startDate)} – {formatUKDate(p.endDate)}</span>
                        <span>
                          Tasks: {doneProjTasks}/{projTasks.length} completed
                        </span>
                        <span>Time Logged: {formatHoursSpent(projHoursLogged)}</span>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-2xl font-mono font-semibold text-[#176B68] tabular-nums">
                          {p.progressPct}%
                        </div>
                        <div className="text-xs text-slate-500">Overall Launch Progress</div>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openNewTaskModal('To Do', undefined, proj.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5E8EE] bg-[#F7F8FA] rounded text-[11px] font-medium text-[#14263D] hover:bg-[#F5F1E8]"
                        >
                          <Plus className="w-3 h-3 text-[#176B68]" />
                          <span>Add Task</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openMilestoneModal(proj)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5E8EE] bg-[#F7F8FA] rounded text-[11px] font-medium text-[#14263D] hover:bg-[#F5F1E8]"
                        >
                          <Plus className="w-3 h-3 text-[#C6A66B]" />
                          <span>Add Milestone</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditProjectModal(proj)}
                          aria-label={`Edit project ${proj.title}`}
                          className="p-1.5 border border-[#E5E8EE] rounded text-slate-500 hover:text-[#14263D] hover:bg-[#F7F8FA]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {canManageProject && records.projects.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void deleteRecord('projects', proj.id)}
                            aria-label={`Delete project ${proj.title}`}
                            className="p-1.5 border border-[#E5E8EE] rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {(p.milestones || []).length === 0 ? (
                    <div className="mt-5 p-4 border border-dashed border-[#E5E8EE] rounded-md text-center text-xs text-slate-500">
                      No milestones defined yet.{' '}
                      <button
                        type="button"
                        onClick={() => openMilestoneModal(proj)}
                        className="text-[#176B68] font-medium hover:underline"
                      >
                        Add the first milestone
                      </button>
                    </div>
                  ) : (
                    <div className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {(p.milestones || []).map((m) => (
                        <div key={m.id} className="border border-[#E5E8EE] rounded-md p-4 bg-[#F7F8FA]/60">
                          <div className="flex items-center justify-between gap-2 text-xs text-[#176B68] font-medium">
                            <span className="truncate">{m.windowLabel}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-mono tabular-nums">{m.progressPct}%</span>
                              <button
                                type="button"
                                onClick={() => openMilestoneModal(proj, m)}
                                aria-label={`Edit milestone ${m.name}`}
                                className="p-0.5 text-slate-400 hover:text-[#14263D]"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRemoveMilestone(proj, m.id)}
                                aria-label={`Remove milestone ${m.name}`}
                                className="p-0.5 text-slate-400 hover:text-rose-700"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                          <h3 className="text-sm font-semibold text-[#14263D] mt-1">{m.name}</h3>
                          <div className="text-xs text-slate-500 mt-1">
                            Owner: {m.owner} · {m.status}
                          </div>
                          <div className="mt-3 space-y-2">
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={m.progressPct}
                              onChange={(e) =>
                                void updateMilestone(proj, m.id, {
                                  progressPct: Number(e.target.value),
                                  status:
                                    Number(e.target.value) === 100
                                      ? 'Completed'
                                      : Number(e.target.value) > 0
                                        ? 'In Progress'
                                        : 'Not Started',
                                })
                              }
                              className="w-full accent-[#14263D]"
                            />
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                              <input
                                type="date"
                                value={m.startDate}
                                onChange={(e) => void updateMilestone(proj, m.id, { startDate: e.target.value })}
                                className="border border-[#E5E8EE] rounded px-1.5 py-0.5 bg-white"
                              />
                              <input
                                type="date"
                                value={m.endDate}
                                onChange={(e) => void updateMilestone(proj, m.id, { endDate: e.target.value })}
                                className="border border-[#E5E8EE] rounded px-1.5 py-0.5 bg-white"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {viewMode === 'employees' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {DEPARTMENTS.map((dept) => {
              const deptCount = teamRoster.filter((m) => m.department === dept).length;
              const deptTasks = records.tasks.filter(
                (t) =>
                  t.payload.department === dept &&
                  t.status !== 'Completed' &&
                  t.status !== 'Cancelled'
              ).length;
              return (
                <button
                  key={dept}
                  type="button"
                  onClick={() => {
                    setDeptFilter(dept);
                    setMemberFilter('All');
                    setViewMode('kanban');
                  }}
                  className="bg-white border border-[#E5E8EE] rounded-lg p-4 text-left hover:border-[#176B68]/60 hover:bg-[#F5F1E8]/30 transition-colors"
                >
                  <div className="text-xs font-semibold text-[#14263D]">{dept}</div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {deptCount} staff · {deptTasks} open tasks
                  </div>
                </button>
              );
            })}
          </div>

          <div className="bg-white border border-[#E5E8EE] rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F8FA] border-b border-[#E5E8EE] text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Team Member</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Open / Done</th>
                  <th className="px-4 py-3">Hours Logged</th>
                  <th className="px-4 py-3 text-right">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE] text-sm">
                {memberWorkload.map(({ member, openCount, doneCount, hoursLogged, employeeRecord }) => (
                  <tr key={member.uid || member.name} className="hover:bg-[#F7F8FA]">
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#14263D]">
                        {member.name}
                        {member.isCurrentUser ? ' (You)' : ''}
                      </div>
                      {member.email && <div className="text-xs text-slate-500">{member.email}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{member.department}</td>
                    <td className="px-4 py-3 text-xs text-[#176B68] font-medium">{member.role}</td>
                    <td className="px-4 py-3 text-xs font-mono tabular-nums">
                      {openCount} open · {doneCount} done
                    </td>
                    <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-600">
                      {formatHoursSpent(hoursLogged)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openNewTaskModal('To Do', member.name)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#14263D] border border-[#E5E8EE] rounded bg-[#F7F8FA] hover:bg-[#F5F1E8]"
                        >
                          <Plus className="w-3 h-3 text-[#176B68]" />
                          <span>Assign Task</span>
                        </button>
                        {isExecutiveAssigner && employeeRecord && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditEmployeeModal(employeeRecord)}
                              aria-label={`Edit roster member ${member.name}`}
                              className="p-1.5 text-slate-400 hover:text-[#14263D]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteRecord('employees', employeeRecord.id)}
                              aria-label={`Remove roster member ${member.name}`}
                              className="p-1.5 text-slate-400 hover:text-rose-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Task Modal */}
      <Modal
        isOpen={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={editingTask ? editingTask.title : isExecutiveAssigner ? 'Assign Team Task' : 'Add Task'}
        subtitle={
          isExecutiveAssigner
            ? 'Assign directly to any team member (e.g. Marketing Manager) or track team deliverables'
            : 'Create a task for yourself or your department and track progress with subtasks'
        }
        maxWidth="lg"
      >
        {taskError && (
          <div className="mb-4 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {taskError}
          </div>
        )}

        <form onSubmit={handleSaveTask} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Task Title *</label>
              <input
                required
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                placeholder="e.g. Launch Q4 UK Meta & TikTok retargeting campaign"
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">Assigned Team Member *</label>
                {profile?.fullName && (
                  <button
                    type="button"
                    onClick={() => handleSelectTeamMember(profile.fullName)}
                    className="text-[11px] font-medium text-[#176B68] hover:underline"
                  >
                    Assign to Myself
                  </button>
                )}
              </div>
              {!customAssigneeMode ? (
                <select
                  value={
                    teamRoster.some((m) => m.name === taskForm.assignedTo)
                      ? taskForm.assignedTo
                      : '__custom__'
                  }
                  onChange={(e) => handleSelectTeamMember(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
                >
                  {teamRoster.map((m) => (
                    <option key={m.uid || m.name} value={m.name}>
                      {m.name} — {m.role} ({m.department})
                    </option>
                  ))}
                  <option value="__custom__">+ Enter custom assignee name...</option>
                </select>
              ) : (
                <div className="flex gap-2">
                  <input
                    required
                    value={taskForm.assignedTo}
                    onChange={(e) => setTaskForm({ ...taskForm, assignedTo: e.target.value })}
                    placeholder="Type team member name..."
                    className="flex-1 px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setCustomAssigneeMode(false);
                      if (teamRoster[0]) handleSelectTeamMember(teamRoster[0].name);
                    }}
                    className="px-2.5 py-1 text-xs border border-[#E5E8EE] rounded-md text-slate-600"
                  >
                    Roster
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <select
                value={taskForm.department}
                onChange={(e) => setTaskForm({ ...taskForm, department: e.target.value as DepartmentName })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              {(() => {
                const modalNormalizedDeps = normalizeDependencyLists(
                  taskForm.dependencies,
                  taskForm.dependsOnTaskIds,
                  editingTask?.id
                );
                const modalBlockingCount = resolveTaskDependencies(
                  modalNormalizedDeps.dependencies,
                  records.tasks,
                  getEffectiveStatus
                ).filter((r) => r.isBlocking).length;
                return (
                  <>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-700">Status</label>
                      {modalBlockingCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800">
                          <Lock className="w-3 h-3" />
                          <span>Blocked ({modalBlockingCount})</span>
                        </span>
                      )}
                    </div>
                    <select
                      value={taskForm.status}
                      onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}
                      className={`w-full px-3 py-2 text-sm border rounded-md ${
                        modalBlockingCount > 0
                          ? 'border-amber-300 bg-amber-50/40 text-[#14263D]'
                          : 'border-[#E5E8EE]'
                      }`}
                    >
                      {TASK_STATUSES.map((s) => {
                        const isGuarded =
                          modalBlockingCount > 0 &&
                          (DEPENDENCY_GUARDED_STATUSES as readonly string[]).includes(s) &&
                          taskForm.status !== s;
                        return (
                          <option key={s} value={s} disabled={isGuarded}>
                            {isGuarded ? `${s} (Blocked)` : s}
                          </option>
                        );
                      })}
                    </select>
                  </>
                );
              })()}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">Priority</label>
                <PriorityTag priority={taskForm.priority} />
              </div>
              <select
                value={normalizePriority(taskForm.priority)}
                onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as TaskPriorityLevel })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Project</label>
              <select
                aria-label="Project"
                value={taskForm.projectId}
                onChange={(e) => setTaskForm({ ...taskForm, projectId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
              >
                {records.projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.title}
                  </option>
                ))}
                {!records.projects.some((proj) => proj.id === taskForm.projectId) && (
                  <option value={taskForm.projectId || 'general-ops'}>
                    {taskForm.projectId || 'General Operations'}
                  </option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Estimated Hours</label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={estimatedHoursDraft !== null ? estimatedHoursDraft : taskForm.estimatedHours}
                onChange={(e) => {
                  const val = e.target.value;
                  setEstimatedHoursDraft(val);
                  const nextHours = parseHoursInput(val);
                  setTaskForm((prev) => {
                    if (!editingTask && !datesManuallyEdited && prev.startDate) {
                      const nextDays = estimateDurationDaysFromHours(nextHours);
                      return {
                        ...prev,
                        estimatedHours: nextHours,
                        deadline: addDaysIso(prev.startDate, Math.max(0, nextDays - 1)),
                      };
                    }
                    return { ...prev, estimatedHours: nextHours };
                  });
                }}
                onBlur={() => setEstimatedHoursDraft(null)}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono tabular-nums"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">Time Spent (hrs)</label>
                {getSubtasksTimeSpent(taskForm.checklist) > 0 && (
                  <span className="text-[11px] font-mono text-[#176B68] tabular-nums">
                    {formatHoursSpent(getSubtasksTimeSpent(taskForm.checklist))} in sub-tasks
                  </span>
                )}
              </div>
              <input
                type="number"
                min={0}
                step={0.25}
                aria-label="Time Spent (hrs)"
                value={actualHoursDraft !== null ? actualHoursDraft : taskForm.actualHours}
                onChange={(e) => {
                  const val = e.target.value;
                  setActualHoursDraft(val);
                  setTaskForm({ ...taskForm, actualHours: parseHoursInput(val) });
                }}
                onBlur={() => setActualHoursDraft(null)}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
              <input
                type="date"
                value={taskForm.startDate}
                onChange={(e) => {
                  setDatesManuallyEdited(true);
                  setTaskForm({ ...taskForm, startDate: e.target.value });
                }}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Deadline</label>
              <input
                type="date"
                value={taskForm.deadline}
                onChange={(e) => {
                  setDatesManuallyEdited(true);
                  setTaskForm({ ...taskForm, deadline: e.target.value });
                }}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>

            {/* Scheduling Heuristic Suggestion Strip */}
            <div
              className={`md:col-span-2 px-3 py-2 rounded-md border text-xs flex flex-wrap items-center justify-between gap-2 ${
                modalScheduleSuggestion.hasConflictWithCurrent
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : modalScheduleSuggestion.differsFromCurrent
                    ? 'bg-[#F5F1E8]/80 border-[#C6A66B]/60 text-[#14263D]'
                    : 'bg-[#176B68]/[0.05] border-[#176B68]/25 text-[#14263D]'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                {modalScheduleSuggestion.hasConflictWithCurrent ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                ) : (
                  <Calendar className="w-3.5 h-3.5 text-[#176B68] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>
                      Suggested optimal window:{' '}
                      <span className="font-mono tabular-nums font-semibold">
                        {formatUKDate(modalScheduleSuggestion.suggestedStartDate)} →{' '}
                        {formatUKDate(modalScheduleSuggestion.suggestedDeadline)}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                      ({modalScheduleSuggestion.durationDays}d duration)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">
                    {modalScheduleSuggestion.reason}
                  </div>
                </div>
              </div>

              {modalScheduleSuggestion.differsFromCurrent ? (
                <button
                  type="button"
                  onClick={() => {
                    setDatesManuallyEdited(true);
                    setTaskForm((prev) => ({
                      ...prev,
                      startDate: modalScheduleSuggestion.suggestedStartDate,
                      deadline: modalScheduleSuggestion.suggestedDeadline,
                    }));
                  }}
                  className="px-2.5 py-1 bg-[#14263D] text-white rounded text-[11px] font-medium hover:bg-[#1e3757] shrink-0"
                >
                  Apply Optimal Dates
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#176B68] shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Optimal
                </span>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Brief &amp; Deliverables</label>
            <textarea
              rows={2}
              value={taskForm.description}
              onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
              placeholder="Outline scope, channels, KPIs, or UK compliance requirements..."
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>

          {/* Task Dependencies (Blocked By) */}
          <div className="pt-3 border-t border-[#E5E8EE] space-y-2.5">
            {(() => {
              const normalizedDeps = normalizeDependencyLists(
                taskForm.dependencies,
                taskForm.dependsOnTaskIds,
                editingTask?.id
              );
              const explicitDeps = normalizedDeps.dependencies;
              const selectedIds = normalizedDeps.dependsOnTaskIds;
              const resolvedDeps = resolveTaskDependencies(
                explicitDeps,
                records.tasks,
                getEffectiveStatus
              );
              const blockingCount = resolvedDeps.filter((r) => r.isBlocking).length;
              const candidateTasks = records.tasks.filter((cand) => {
                if (editingTask && cand.id === editingTask.id) return false;
                if (selectedIds.includes(cand.id)) return false;
                if (
                  editingTask &&
                  wouldCreateDependencyCycle(editingTask.id, cand.id, records.tasks)
                ) {
                  return false;
                }
                return true;
              });

              const updateFormDeps = (nextDeps: TaskDependency[]) => {
                const synced = normalizeDependencyLists(nextDeps, undefined, editingTask?.id);
                setTaskForm((prev) => {
                  const nextBase = {
                    ...prev,
                    dependencies: synced.dependencies,
                    dependsOnTaskIds: synced.dependsOnTaskIds,
                  };
                  if (!editingTask && !datesManuallyEdited) {
                    const nextSuggestion = suggestOptimalTaskSchedule({
                      taskId: undefined,
                      status: nextBase.status,
                      startDate: nextBase.startDate,
                      deadline: nextBase.deadline,
                      estimatedHours: nextBase.estimatedHours,
                      dependencies: synced.dependencies,
                      allTasks: records.tasks,
                      todayIso: toIsoToday(0),
                      getEffectiveStatus,
                    });
                    return {
                      ...nextBase,
                      startDate: nextSuggestion.suggestedStartDate,
                      deadline: nextSuggestion.suggestedDeadline,
                    };
                  }
                  return nextBase;
                });
              };

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14263D]">
                      <GitBranch className="w-3.5 h-3.5 text-[#176B68]" />
                      <span>Dependencies (Finish-to-Start Predecessors)</span>
                      {explicitDeps.length > 0 && (
                        <span className="font-mono text-slate-500 tabular-nums font-normal">
                          ({explicitDeps.length})
                        </span>
                      )}
                    </div>
                    {explicitDeps.length > 0 && (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                          blockingCount > 0 ? 'text-amber-800' : 'text-[#176B68]'
                        }`}
                      >
                        {blockingCount > 0 ? (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>{blockingCount} blocking start</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3 h-3" />
                            <span>All predecessors satisfied</span>
                          </>
                        )}
                      </span>
                    )}
                  </div>

                  {blockingCount > 0 && (
                    <div className="px-3 py-2 rounded-md border border-amber-300 bg-amber-50 text-[11px] text-amber-950 flex items-start gap-2">
                      <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        This task is blocked and cannot move to <strong>In Progress</strong>,{' '}
                        <strong>Under Review</strong>, or <strong>Completed</strong> until its
                        enforced predecessor tasks reach <strong>Completed</strong>.
                      </span>
                    </div>
                  )}

                  {resolvedDeps.length > 0 && (
                    <div className="space-y-1.5">
                      {resolvedDeps.map(({ dependency, predecessor, predecessorStatus, isCompleted, isBlocking }) => {
                        if (!predecessor) return null;
                        const predPayload = predecessor.payload as TaskPayload;
                        const projTitle =
                          records.projects.find((pr) => pr.id === predPayload.projectId)?.title ||
                          'General';
                        const hasScheduleConflict =
                          !isCompleted &&
                          Boolean(taskForm.startDate) &&
                          Boolean(predPayload.deadline) &&
                          taskForm.startDate < predPayload.deadline;

                        return (
                          <div
                            key={dependency.predecessorTaskId}
                            className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded border text-xs ${
                              isBlocking
                                ? 'bg-amber-50/70 border-amber-300'
                                : hasScheduleConflict
                                  ? 'bg-rose-50 border-rose-200'
                                  : isCompleted
                                    ? 'bg-[#176B68]/[0.05] border-[#176B68]/30'
                                    : 'bg-[#F7F8FA] border-[#E5E8EE]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-[#14263D] truncate flex items-center gap-1.5">
                                {isBlocking ? (
                                  <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                ) : isCompleted ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#176B68] shrink-0" />
                                ) : (
                                  <Unlock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditTask(predecessor)}
                                  className="truncate hover:underline text-left"
                                  title="Open predecessor task"
                                >
                                  {predecessor.title}
                                </button>
                                {hasScheduleConflict && (
                                  <AlertTriangle
                                    className="w-3.5 h-3.5 text-rose-600 shrink-0"
                                    aria-label="Schedule overlap conflict"
                                  />
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono truncate pl-5">
                                {projTitle} · Due {formatUKDate(predPayload.deadline)} ·{' '}
                                <span
                                  className={
                                    isCompleted
                                      ? 'text-[#176B68] font-semibold'
                                      : isBlocking
                                        ? 'text-amber-800 font-semibold'
                                        : 'text-slate-600'
                                  }
                                >
                                  {predecessorStatus}
                                </span>
                                {hasScheduleConflict ? ' · Starts before predecessor finishes' : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={dependency.enforceBlocking !== false}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    updateFormDeps(
                                      explicitDeps.map((d) =>
                                        d.predecessorTaskId === dependency.predecessorTaskId
                                          ? { ...d, enforceBlocking: checked }
                                          : d
                                      )
                                    );
                                  }}
                                  className="accent-[#14263D]"
                                />
                                <span>Block start</span>
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  updateFormDeps(
                                    explicitDeps.filter(
                                      (d) => d.predecessorTaskId !== dependency.predecessorTaskId
                                    )
                                  )
                                }
                                className="p-1 text-slate-400 hover:text-rose-700 shrink-0"
                                aria-label={`Remove dependency ${predecessor.title}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Select predecessor task"
                      value={newDependencyId}
                      onChange={(e) => setNewDependencyId(e.target.value)}
                      className="flex-1 min-w-[210px] px-2.5 py-1.5 text-xs border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
                    >
                      <option value="">Select a predecessor task that must finish first...</option>
                      {candidateTasks.map((cand) => {
                        const cp = cand.payload as TaskPayload;
                        const projName =
                          records.projects.find((pr) => pr.id === cp.projectId)?.title ||
                          'General';
                        const candStatus = getEffectiveStatus(cand);
                        return (
                          <option key={cand.id} value={cand.id}>
                            {cand.title} — {projName} ({candStatus}, Due {formatUKDate(cp.deadline)})
                          </option>
                        );
                      })}
                    </select>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 px-2 py-1.5 border border-[#E5E8EE] rounded-md bg-[#F7F8FA] cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={newDependencyEnforce}
                        onChange={(e) => setNewDependencyEnforce(e.target.checked)}
                        className="accent-[#14263D]"
                      />
                      <span>Block until completed</span>
                    </label>
                    <button
                      type="button"
                      disabled={!newDependencyId}
                      onClick={() => {
                        if (!newDependencyId) return;
                        updateFormDeps([
                          ...explicitDeps,
                          {
                            predecessorTaskId: newDependencyId,
                            type: 'finish_to_start',
                            enforceBlocking: newDependencyEnforce,
                          },
                        ]);
                        setNewDependencyId('');
                      }}
                      className="px-3 py-1.5 bg-[#F5F1E8] text-xs font-medium rounded-md border border-[#C6A66B]/40 text-[#14263D] disabled:opacity-50 whitespace-nowrap"
                    >
                      Add Dependency
                    </button>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Sub-tasks Checklist */}
          <div className="pt-3 border-t border-[#E5E8EE] space-y-2.5">
            {(() => {
              const list = taskForm.checklist || [];
              const doneCount = list.filter((c) => c.done).length;
              const pct = list.length > 0 ? Math.round((doneCount / list.length) * 100) : 0;
              const subtasksHours = getSubtasksTimeSpent(list);
              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#14263D]">
                      <CheckSquare className="w-3.5 h-3.5 text-[#176B68]" />
                      <span>Sub-tasks Checklist</span>
                      {list.length > 0 && (
                        <span className="font-mono text-slate-500 tabular-nums font-normal">
                          {doneCount}/{list.length} ({pct}%)
                          {subtasksHours > 0 ? ` · ${formatHoursSpent(subtasksHours)} spent` : ''}
                        </span>
                      )}
                    </div>
                    {list.length > 0 && (
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            handleSetAllChecklistDone(doneCount < list.length)
                          }
                          className="text-[#176B68] font-medium hover:underline"
                        >
                          {doneCount < list.length ? 'Check all' : 'Uncheck all'}
                        </button>
                        {doneCount > 0 && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <button
                              type="button"
                              onClick={handleClearCompletedChecklist}
                              className="text-slate-500 hover:text-rose-700"
                            >
                              Clear completed
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {list.length > 0 && (
                    <div className="h-1.5 w-full bg-[#E5E8EE] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#176B68] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}

                  {list.length > 0 && (
                    <div className="space-y-1.5">
                      {list.map((item, idx) => (
                        <div
                          key={item.id || `modal-sub-${idx}`}
                          className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 bg-[#F7F8FA] border border-[#E5E8EE] px-2.5 py-1.5 rounded text-xs"
                        >
                          <div className="flex items-center gap-2 flex-1 min-w-[160px]">
                            <input
                              type="checkbox"
                              checked={item.done}
                              aria-label={`Mark sub-task ${item.label} complete`}
                              onChange={(e) => {
                                const next = list.map((c, i) =>
                                  i === idx ? { ...c, done: e.target.checked } : c
                                );
                                setTaskForm({ ...taskForm, checklist: next });
                              }}
                              className="accent-[#176B68] shrink-0"
                            />
                            <input
                              value={item.label}
                              aria-label={`Sub-task title ${idx + 1}`}
                              onChange={(e) => {
                                const next = list.map((c, i) =>
                                  i === idx ? { ...c, label: e.target.value } : c
                                );
                                setTaskForm({ ...taskForm, checklist: next });
                              }}
                              className={`flex-1 bg-transparent border-b border-transparent focus:border-[#C6A66B] focus:outline-none text-xs py-0.5 ${
                                item.done ? 'line-through text-slate-400' : 'text-[#14263D]'
                              }`}
                            />
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <div className="flex items-center gap-1 bg-white border border-[#E5E8EE] rounded px-1.5 py-0.5">
                              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                              <input
                                type="number"
                                min={0}
                                step={0.25}
                                aria-label={`Sub-task ${idx + 1} time spent (hrs)`}
                                placeholder="0"
                                value={(() => {
                                  const draftKey = item.id || `idx-${idx}`;
                                  if (modalSubtaskHoursDrafts[draftKey] !== undefined) {
                                    return modalSubtaskHoursDrafts[draftKey];
                                  }
                                  return parseHoursInput(item.timeSpentHours) > 0
                                    ? String(parseHoursInput(item.timeSpentHours))
                                    : '';
                                })()}
                                onChange={(e) => {
                                  const draftKey = item.id || `idx-${idx}`;
                                  const rawVal = e.target.value;
                                  setModalSubtaskHoursDrafts((prev) => ({
                                    ...prev,
                                    [draftKey]: rawVal,
                                  }));
                                  const nextHours = parseHoursInput(rawVal);
                                  const next = list.map((c, i) => {
                                    if (i !== idx) return c;
                                    if (nextHours > 0) {
                                      return { ...c, timeSpentHours: nextHours };
                                    }
                                    const { timeSpentHours: _omit, ...rest } = c;
                                    return rest;
                                  });
                                  setTaskForm((prev) => ({
                                    ...prev,
                                    checklist: next,
                                    actualHours: recalculateTaskActualHours(
                                      prev.actualHours,
                                      list,
                                      next
                                    ),
                                  }));
                                }}
                                onBlur={() => {
                                  const draftKey = item.id || `idx-${idx}`;
                                  setModalSubtaskHoursDrafts((prev) => {
                                    const next = { ...prev };
                                    delete next[draftKey];
                                    return next;
                                  });
                                }}
                                className="w-12 text-[11px] font-mono tabular-nums text-right text-[#14263D] focus:outline-none"
                              />
                              <span className="text-[10px] font-mono text-slate-400">h</span>
                            </div>
                            <select
                              aria-label={`Sub-task ${idx + 1} owner`}
                              value={item.assignee || ''}
                              onChange={(e) => {
                                const next = list.map((c, i) =>
                                  i === idx
                                    ? { ...c, assignee: e.target.value || undefined }
                                    : c
                                );
                                setTaskForm({ ...taskForm, checklist: next });
                              }}
                              className="px-1.5 py-1 text-[11px] border border-[#E5E8EE] rounded bg-white text-slate-600 max-w-[115px]"
                            >
                              <option value="">Owner</option>
                              {teamRoster.map((m) => (
                                <option key={m.uid || m.name} value={m.name}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                            <input
                              type="date"
                              aria-label={`Sub-task ${idx + 1} due date`}
                              value={item.dueDate || ''}
                              onChange={(e) => {
                                const next = list.map((c, i) =>
                                  i === idx
                                    ? { ...c, dueDate: e.target.value || undefined }
                                    : c
                                );
                                setTaskForm({ ...taskForm, checklist: next });
                              }}
                              className="px-1.5 py-0.5 text-[11px] font-mono border border-[#E5E8EE] rounded bg-white text-slate-600"
                            />
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveChecklistItem(idx, -1)}
                              aria-label="Move sub-task up"
                              className="p-0.5 text-slate-400 hover:text-[#14263D] disabled:opacity-30"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === list.length - 1}
                              onClick={() => handleMoveChecklistItem(idx, 1)}
                              aria-label="Move sub-task down"
                              className="p-0.5 text-slate-400 hover:text-[#14263D] disabled:opacity-30"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = list.filter((_, i) => i !== idx);
                                setTaskForm((prev) => ({
                                  ...prev,
                                  checklist: next,
                                  actualHours: recalculateTaskActualHours(
                                    prev.actualHours,
                                    list,
                                    next
                                  ),
                                }));
                              }}
                              className="p-0.5 text-slate-400 hover:text-rose-700"
                              aria-label="Remove checklist item"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap sm:flex-nowrap gap-2">
                    <input
                      value={newChecklistItem}
                      onChange={(e) => setNewChecklistItem(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddChecklistItem();
                        }
                      }}
                      placeholder="Add sub-task step..."
                      className="flex-1 min-w-[160px] px-3 py-1.5 text-xs border border-[#E5E8EE] rounded-md"
                    />
                    <div className="flex items-center gap-1 border border-[#E5E8EE] rounded-md bg-white px-2 py-1">
                      <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                      <input
                        type="number"
                        min={0}
                        step={0.25}
                        aria-label="New sub-task time spent (hrs)"
                        placeholder="0h"
                        value={newChecklistHours}
                        onChange={(e) => setNewChecklistHours(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddChecklistItem();
                          }
                        }}
                        className="w-12 text-xs font-mono tabular-nums text-right text-[#14263D] focus:outline-none"
                      />
                      <span className="text-[11px] font-mono text-slate-400">hrs</span>
                    </div>
                    <select
                      aria-label="New sub-task owner"
                      value={newChecklistAssignee}
                      onChange={(e) => setNewChecklistAssignee(e.target.value)}
                      className="px-2 py-1.5 text-xs border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
                    >
                      <option value="">Owner (Optional)</option>
                      {teamRoster.map((m) => (
                        <option key={m.uid || m.name} value={m.name}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      aria-label="New sub-task due date"
                      value={newChecklistDueDate}
                      onChange={(e) => setNewChecklistDueDate(e.target.value)}
                      className="px-2 py-1.5 text-xs font-mono border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
                    />
                    <button
                      type="button"
                      onClick={handleAddChecklistItem}
                      className="px-3 py-1.5 bg-[#F5F1E8] text-xs font-medium rounded-md border border-[#C6A66B]/40 text-[#14263D] whitespace-nowrap"
                    >
                      Add Step
                    </button>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Task File-Handling Service: Documents, Project Briefs & Design Assets */}
          <div className="pt-3 border-t border-[#E5E8EE] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14263D]">
                <Paperclip className="w-3.5 h-3.5 text-[#176B68]" />
                <span>Documents, Project Briefs &amp; Design Assets</span>
                <span className="font-mono text-slate-400 tabular-nums">
                  ({(taskForm.attachments || []).length})
                </span>
              </div>

              <div className="inline-flex p-0.5 bg-[#F7F8FA] border border-[#E5E8EE] rounded text-[11px]">
                {(
                  [
                    ['upload', 'Upload File'],
                    ['repository', 'Document Repo'],
                    ['link', 'Design / Brief Link'],
                  ] as const
                ).map(([tabKey, tabLabel]) => (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => {
                      setAttachmentSourceTab(tabKey);
                      setAttachmentError(null);
                    }}
                    className={`px-2 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                      attachmentSourceTab === tabKey
                        ? 'bg-white text-[#14263D] shadow-xs'
                        : 'text-slate-600 hover:text-[#14263D]'
                    }`}
                  >
                    {tabLabel}
                  </button>
                ))}
              </div>
            </div>

            {attachmentError && (
              <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {attachmentError}
              </div>
            )}

            <div className="bg-[#F7F8FA] border border-[#E5E8EE] rounded-md p-3 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Asset Type
                  </label>
                  <select
                    aria-label="Attachment category"
                    value={attachmentCategory}
                    onChange={(e) => setAttachmentCategory(e.target.value as TaskAttachmentCategory)}
                    className="w-full px-2.5 py-1.5 text-xs border border-[#E5E8EE] rounded bg-white text-[#14263D]"
                  >
                    <option value="Document">Document</option>
                    <option value="Project Brief">Project Brief</option>
                    <option value="Design Asset">Design Asset</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Attachment Note (optional)
                  </label>
                  <input
                    value={attachmentNote}
                    onChange={(e) => setAttachmentNote(e.target.value)}
                    placeholder="e.g. v2 packaging dieline or Q4 brief"
                    className="w-full px-2.5 py-1.5 text-xs border border-[#E5E8EE] rounded bg-white text-[#14263D]"
                  />
                </div>
              </div>

              {attachmentSourceTab === 'upload' && (
                <div className="space-y-2">
                  <input
                    ref={taskFileInputRef}
                    type="file"
                    multiple
                    accept={ACCEPTED_FILE_INPUT_ATTR}
                    onChange={(e) => {
                      if (e.target.files) void handleUploadTaskFiles(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setFileDropActive(true);
                    }}
                    onDragLeave={() => setFileDropActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setFileDropActive(false);
                      if (e.dataTransfer.files?.length) {
                        void handleUploadTaskFiles(e.dataTransfer.files);
                      }
                    }}
                    className={`border border-dashed rounded-md px-3 py-4 text-center transition-colors ${
                      fileDropActive
                        ? 'border-[#176B68] bg-[#176B68]/5'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex flex-col items-center gap-1.5">
                      <Upload className="w-4 h-4 text-[#176B68]" />
                        <div className="font-semibold text-[#14263D]">
                          {uploadingFiles && uploadProgress
                            ? `Uploading ${uploadProgress.fileName} (${uploadProgress.percent}%)...`
                            : 'Drag & drop supporting files or images here, or '}
                          {!uploadingFiles && (
                            <button
                              type="button"
                              onClick={() => taskFileInputRef.current?.click()}
                              className="font-semibold text-[#176B68] hover:underline"
                            >
                              browse files
                            </button>
                          )}
                        </div>
                        {uploadingFiles && uploadProgress && (
                          <div className="w-full max-w-xs h-1.5 bg-[#E5E8EE] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#176B68] transition-all"
                              style={{ width: `${uploadProgress.percent}%` }}
                            />
                          </div>
                        )}
                      <div className="text-[11px] text-slate-400">
                        Max 25 MB per file · Stored in Firebase Storage · PDF, DOCX, XLSX, CSV, MD, PNG, JPG, WEBP, SVG, FIG, PSD, AI, ZIP
                      </div>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncToRepo}
                      onChange={(e) => setSyncToRepo(e.target.checked)}
                      className="accent-[#176B68]"
                    />
                    <span>Also register uploaded file in Central Document Repository</span>
                  </label>
                </div>
              )}

              {attachmentSourceTab === 'repository' && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    aria-label="Select Central Document Repository file"
                    value={selectedRepoDocId}
                    onChange={(e) => setSelectedRepoDocId(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs border border-[#E5E8EE] rounded bg-white text-[#14263D]"
                  >
                    {records.documents.length === 0 ? (
                      <option value="">No documents in repository yet</option>
                    ) : (
                      records.documents.map((docItem) => (
                        <option key={docItem.id} value={docItem.id}>
                          {docItem.title} ({String(docItem.payload?.category || 'Document')})
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    disabled={records.documents.length === 0}
                    onClick={() => void handleAttachRepoDocument()}
                    className="px-3 py-1.5 bg-[#14263D] text-white rounded text-xs font-medium hover:bg-[#1e3757] disabled:opacity-50 whitespace-nowrap"
                  >
                    Attach Document
                  </button>
                </div>
              )}

              {attachmentSourceTab === 'link' && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                    placeholder="Title (e.g. Figma Packaging V2)"
                    className="sm:col-span-5 px-2.5 py-1.5 text-xs border border-[#E5E8EE] rounded bg-white"
                  />
                  <input
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://www.figma.com/file/..."
                    className="sm:col-span-5 px-2.5 py-1.5 text-xs border border-[#E5E8EE] rounded bg-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAttachExternalLink()}
                    className="sm:col-span-2 px-3 py-1.5 bg-[#14263D] text-white rounded text-xs font-medium hover:bg-[#1e3757] whitespace-nowrap"
                  >
                    Attach Link
                  </button>
                </div>
              )}
            </div>

            {(taskForm.attachments || []).length > 0 && (
              <div className="divide-y divide-[#E5E8EE] border border-[#E5E8EE] rounded-md bg-white">
                {(taskForm.attachments || []).map((att) => {
                  const canPreview =
                    att.sourceType === 'repository' ||
                    (att.sourceType === 'upload' &&
                      (isPreviewableImage(att.mimeType, att.name) ||
                        isTextPreviewable(att.mimeType, att.name)));
                  const isImg = isPreviewableImage(att.mimeType, att.name);
                  const IconComp =
                    att.sourceType === 'link'
                      ? Link2
                      : att.category === 'Design Asset' || isImg
                        ? ImageIcon
                        : FileText;

                  return (
                    <div
                      key={att.id}
                      className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        {isImg && att.downloadUrl ? (
                          <button
                            type="button"
                            onClick={() => void handlePreviewAttachment(att)}
                            className="shrink-0 rounded overflow-hidden border border-[#E5E8EE] hover:border-[#C6A66B]"
                            title="Preview image"
                          >
                            <img
                              src={att.downloadUrl}
                              alt={att.name}
                              className="w-9 h-9 object-cover"
                            />
                          </button>
                        ) : (
                          <IconComp className="w-3.5 h-3.5 text-[#176B68] shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-[#14263D] truncate">{att.name}</div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-[#176B68]">{att.category}</span>
                            {att.storagePath && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Firebase Storage</span>
                              </>
                            )}
                            {att.sizeBytes > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {formatFileSize(att.sizeBytes)}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{att.uploadedBy}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatUKDate(att.uploadedAt)}
                            </span>
                            {att.notes && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate max-w-[200px]">{att.notes}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {canPreview && (
                          <button
                            type="button"
                            disabled={previewLoading}
                            onClick={() => void handlePreviewAttachment(att)}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-[#E5E8EE] rounded text-[11px] text-[#14263D] hover:bg-[#F7F8FA]"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDownloadAttachment(att)}
                          className="inline-flex items-center gap-1 px-2 py-1 border border-[#E5E8EE] rounded text-[11px] text-[#14263D] hover:bg-[#F7F8FA]"
                        >
                          {att.sourceType === 'link' ? (
                            <>
                              <ExternalLink className="w-3 h-3" />
                              <span>Open</span>
                            </>
                          ) : (
                            <>
                              <Download className="w-3 h-3" />
                              <span>Download</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove attachment ${att.name}`}
                          onClick={() => void handleRemoveAttachment(att)}
                          className="p-1 text-slate-400 hover:text-rose-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {editingTask && (
            <div className="pt-3 border-t border-[#E5E8EE]">
              <div className="text-xs font-semibold text-[#14263D] mb-2">
                Task Discussion
                {(taskForm.comments || []).length > 0 && (
                  <span className="ml-1.5 font-mono font-normal text-slate-500">
                    ({(taskForm.comments || []).length})
                  </span>
                )}
              </div>
              <div className="flex gap-2 mb-2">
                <input
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddComment();
                    }
                  }}
                  placeholder="Add progress update or @mention..."
                  className="flex-1 px-3 py-1.5 text-xs border border-[#E5E8EE] rounded-md"
                />
                <button
                  type="button"
                  disabled={savingComment || !newComment.trim()}
                  onClick={() => void handleAddComment()}
                  className="px-3 py-1.5 bg-[#F5F1E8] text-xs font-medium rounded-md border border-[#C6A66B]/40 disabled:opacity-50"
                >
                  {savingComment ? 'Posting...' : 'Post'}
                </button>
              </div>
              <div className="space-y-1.5 max-h-28 overflow-y-auto text-xs">
                {(taskForm.comments || []).map((c, idx) => (
                  <div key={idx} className="bg-[#F7F8FA] p-2 rounded">
                    <span className="font-semibold text-[#14263D]">{c.author}</span> ·{' '}
                    <span className="text-slate-400 font-mono">{c.date}</span>: {c.text}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button
              type="button"
              onClick={() => setTaskModalOpen(false)}
              className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingTask || uploadingFiles}
              className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md font-medium disabled:opacity-60"
            >
              {savingTask ? 'Saving...' : editingTask ? 'Update Task' : 'Save Task'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Task Attachment Preview Modal */}
      <Modal
        isOpen={Boolean(previewData)}
        onClose={() => setPreviewData(null)}
        title={previewData?.attachment.name || 'Attachment Preview'}
        subtitle={
          previewData
            ? `${previewData.attachment.category} · Uploaded by ${previewData.attachment.uploadedBy}`
            : undefined
        }
        maxWidth="lg"
      >
        {previewData && (
          <div className="space-y-4">
            {previewData.blobUrl ? (
              <div className="bg-[#F7F8FA] border border-[#E5E8EE] rounded-md p-3 flex justify-center">
                <img
                  src={previewData.blobUrl}
                  alt={previewData.attachment.name}
                  className="max-h-[420px] rounded object-contain"
                />
              </div>
            ) : (
              <pre className="p-4 bg-[#F7F8FA] border border-[#E5E8EE] rounded-md text-xs text-[#14263D] whitespace-pre-wrap max-h-96 overflow-y-auto">
                {previewData.textContent}
              </pre>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E8EE]">
              <button
                type="button"
                onClick={() => void handleDownloadAttachment(previewData.attachment)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium"
              >
                <Download className="w-3.5 h-3.5 text-[#C6A66B]" />
                <span>Download File</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Employee Roster Entry Modal (Admin only) */}
      <Modal
        isOpen={empModalOpen}
        onClose={() => {
          setEmpModalOpen(false);
          setEditingEmpId(null);
        }}
        title={editingEmpId ? 'Edit Team Roster Entry' : 'Add Team Roster Entry'}
        maxWidth="md"
      >
        <form onSubmit={handleSaveEmployee} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              required
              value={empForm.fullName}
              onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Position</label>
            <input
              required
              value={empForm.position}
              onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })}
              placeholder="e.g. Marketing Manager"
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <select
                value={empForm.department}
                onChange={(e) => setEmpForm({ ...empForm, department: e.target.value as DepartmentName })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
              <input
                value={empForm.role}
                onChange={(e) => setEmpForm({ ...empForm, role: e.target.value })}
                placeholder="e.g. Marketing Manager"
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button
              type="button"
              onClick={() => {
                setEmpModalOpen(false);
                setEditingEmpId(null);
              }}
              className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              {editingEmpId ? 'Update Member' : 'Save Member'}
            </button>
          </div>
        </form>
      </Modal>

      <CreateTeamAccountModal isOpen={accountModalOpen} onClose={() => setAccountModalOpen(false)} />

      {/* Create / Edit Project Modal */}
      <Modal
        isOpen={projectModalOpen}
        onClose={() => {
          setProjectModalOpen(false);
          setEditingProject(null);
        }}
        title={editingProject ? 'Edit Project Details' : 'Create Launch / Operational Project'}
        subtitle="Group tasks across workstreams and track milestones on the Gantt timeline"
        maxWidth="md"
      >
        <form onSubmit={handleSaveProject} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Project Name *</label>
            <input
              required
              value={projectForm.title}
              onChange={(e) => setProjectForm({ ...projectForm, title: e.target.value })}
              placeholder="e.g. Q1 TikTok Shop & Influencer Push"
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Scope &amp; Objectives</label>
            <textarea
              rows={2}
              value={projectForm.description}
              onChange={(e) => setProjectForm({ ...projectForm, description: e.target.value })}
              placeholder="Key deliverables, channels, or target SKUs..."
              className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
              <input
                type="date"
                value={projectForm.startDate}
                onChange={(e) => setProjectForm({ ...projectForm, startDate: e.target.value })}
                className="w-full px-2.5 py-2 text-xs border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target End</label>
              <input
                type="date"
                value={projectForm.endDate}
                onChange={(e) => setProjectForm({ ...projectForm, endDate: e.target.value })}
                className="w-full px-2.5 py-2 text-xs border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Budget (£)</label>
              <input
                type="number"
                min={0}
                value={projectForm.budgetGbp}
                onChange={(e) => setProjectForm({ ...projectForm, budgetGbp: Number(e.target.value) })}
                className="w-full px-2.5 py-2 text-xs border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Project Status</label>
              <select
                value={projectForm.status}
                onChange={(e) => setProjectForm({ ...projectForm, status: e.target.value })}
                className="w-full px-2.5 py-2 text-xs border border-[#E5E8EE] rounded-md bg-white"
              >
                <option value="Planned">Planned</option>
                <option value="In Progress">In Progress</option>
                <option value="At Risk">At Risk</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button
              type="button"
              onClick={() => {
                setProjectModalOpen(false);
                setEditingProject(null);
              }}
              className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingProject}
              className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md font-medium disabled:opacity-60"
            >
              {savingProject ? 'Saving...' : editingProject ? 'Update Project' : 'Create Project'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Milestone Modal */}
      <Modal
        isOpen={milestoneModalOpen}
        onClose={() => setMilestoneModalOpen(false)}
        title={editingMilestoneId ? 'Edit Project Milestone' : 'Add Project Milestone'}
        subtitle={milestoneProject ? milestoneProject.title : undefined}
        maxWidth="md"
      >
        <form onSubmit={handleSaveMilestone} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Milestone Name *</label>
              <input
                required
                value={milestoneForm.name}
                onChange={(e) => setMilestoneForm({ ...milestoneForm, name: e.target.value })}
                placeholder="e.g. First FBA Replenishment Dispatch"
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phase Label</label>
              <input
                value={milestoneForm.windowLabel}
                onChange={(e) => setMilestoneForm({ ...milestoneForm, windowLabel: e.target.value })}
                placeholder="e.g. Days 1–30"
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Owner</label>
              <select
                value={
                  teamRoster.some((m) => m.name === milestoneForm.owner)
                    ? milestoneForm.owner
                    : '__other__'
                }
                onChange={(e) => {
                  if (e.target.value !== '__other__') {
                    setMilestoneForm({ ...milestoneForm, owner: e.target.value });
                  }
                }}
                className="w-full px-2.5 py-2 text-xs border border-[#E5E8EE] rounded-md bg-white"
              >
                {teamRoster.map((m) => (
                  <option key={m.uid || m.name} value={m.name}>
                    {m.name}
                  </option>
                ))}
                {!teamRoster.some((m) => m.name === milestoneForm.owner) && (
                  <option value="__other__">{milestoneForm.owner || 'Project Lead'}</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
              <input
                type="date"
                value={milestoneForm.startDate}
                onChange={(e) => setMilestoneForm({ ...milestoneForm, startDate: e.target.value })}
                className="w-full px-2.5 py-2 text-xs border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
              <input
                type="date"
                value={milestoneForm.endDate}
                onChange={(e) => setMilestoneForm({ ...milestoneForm, endDate: e.target.value })}
                className="w-full px-2.5 py-2 text-xs border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-medium text-slate-700">Completion Progress</span>
              <span className="font-mono text-[#176B68] font-semibold tabular-nums">
                {milestoneForm.progressPct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={milestoneForm.progressPct}
              onChange={(e) =>
                setMilestoneForm({
                  ...milestoneForm,
                  progressPct: Number(e.target.value),
                })
              }
              className="w-full accent-[#14263D]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button
              type="button"
              onClick={() => setMilestoneModalOpen(false)}
              className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingMilestone}
              className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md font-medium disabled:opacity-60"
            >
              {savingMilestone ? 'Saving...' : editingMilestoneId ? 'Update Milestone' : 'Save Milestone'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Live Toast Alerts for Predecessor Unblocks, Overdue Tasks & Status Changes */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-label="Task notifications"
          className="fixed bottom-4 right-4 z-50 w-[min(380px,calc(100vw-2rem))] space-y-2"
        >
          {toasts.map((toast) => {
            const targetTask = toast.taskId
              ? records.tasks.find((t) => t.id === toast.taskId)
              : undefined;
            const label =
              toast.kind === 'subtask'
                ? 'Sub-task Added'
                : toast.kind === 'predecessor'
                  ? 'Predecessor Completed'
                  : toast.kind === 'overdue'
                    ? 'Overdue Alert'
                    : toast.kind === 'status'
                      ? 'Status Update'
                      : 'Task Assigned';

            const borderClass =
              toast.kind === 'overdue'
                ? 'border-rose-300 bg-rose-50/40'
                : toast.kind === 'predecessor'
                  ? 'border-[#176B68]/50 bg-white'
                  : 'border-[#C6A66B]/70 bg-white';

            const headerTextClass =
              toast.kind === 'overdue' ? 'text-rose-700' : 'text-[#176B68]';

            return (
              <div
                key={toast.id}
                role="status"
                className={`border rounded-lg shadow-lg p-3.5 text-xs ${borderClass}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {toast.kind === 'subtask' ? (
                      <CheckSquare className="w-3.5 h-3.5 text-[#176B68] shrink-0" />
                    ) : toast.kind === 'predecessor' ? (
                      <GitBranch className="w-3.5 h-3.5 text-[#176B68] shrink-0" />
                    ) : toast.kind === 'overdue' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                    ) : (
                      <Bell className="w-3.5 h-3.5 text-[#C6A66B] shrink-0" />
                    )}
                    <span className={`font-semibold whitespace-nowrap ${headerTextClass}`}>
                      {label}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-slate-500 truncate">{toast.department}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={() => dismissToast(toast.id)}
                    className="p-0.5 text-slate-400 hover:text-[#14263D] shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="font-semibold text-[#14263D] mt-1 truncate">{toast.title}</div>
                <p className="text-slate-600 mt-0.5 leading-snug">{toast.message}</p>

                {targetTask && (
                  <div className="mt-2 pt-2 border-t border-[#E5E8EE] flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        openEditTask(targetTask);
                        dismissToast(toast.id);
                      }}
                      className="text-[11px] font-medium text-[#176B68] hover:underline"
                    >
                      Open Task
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
