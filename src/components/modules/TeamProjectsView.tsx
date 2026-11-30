import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  CheckSquare,
  GripVertical,
  Minus,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { CreateTeamAccountModal } from '../CreateTeamAccountModal';
import {
  DEPARTMENTS,
  DepartmentName,
  ProjectMilestone,
  ProjectPayload,
  TaskPayload,
  WorkspaceRecord,
} from '../../types/erp';
import { formatGBP, formatUKDate } from '../../lib/formatters';
import {
  buildTeamRoster,
  isTaskAssignedToMember,
  isTaskAssignedToUser,
  isTaskCreatedByUser,
} from '../../lib/teamRoster';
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

export function TeamTasksView() {
  const {
    records,
    usersList,
    createRecord,
    updateRecord,
    deleteRecord,
    pushNotification,
  } = useWorkspace();
  const { profile, firebaseUser, effectiveRole } = useAuth();

  const isExecutiveAssigner =
    effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager';

  const [viewMode, setViewMode] = useState<'kanban' | 'list' | 'projects' | 'employees'>('kanban');
  const [filterScope, setFilterScope] = useState<'all' | 'mine' | 'created' | 'overdue'>('all');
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
  const [newComment, setNewComment] = useState('');

  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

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
    completionNotes: '',
  });

  const [customAssigneeMode, setCustomAssigneeMode] = useState(false);

  const [empForm, setEmpForm] = useState({
    fullName: '',
    position: '',
    department: DEPARTMENTS[0],
    role: 'Employee',
    reportingManager: 'Business Manager',
  });

  // Workload summary per current team member (shows assigned vs self-created & open/done)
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
      return {
        member,
        total: assigned.length,
        openCount,
        doneCount,
        selfAdded,
      };
    });
  }, [teamRoster, records.tasks]);

  const getEffectiveStatus = (t: WorkspaceRecord<TaskPayload>) =>
    optimisticStatuses[t.id] ?? t.status;

  const filteredTasks = useMemo(() => {
    const today = toIsoToday(0);
    return records.tasks
      .filter((t) => {
        const p = t.payload as TaskPayload;
        const effectiveStatus = optimisticStatuses[t.id] ?? t.status;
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

  const openNewTaskModal = (presetStatus = 'To Do', presetMemberName?: string) => {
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
    setNewChecklistItem('');
    setNewComment('');
    setCustomAssigneeMode(false);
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
      projectId: records.projects[0]?.id || 'inhire-uk-launch-2026-2027',
      priority: 'Medium',
      startDate: toIsoToday(0),
      deadline: toIsoToday(7),
      estimatedHours: 4,
      actualHours: 0,
      checklist: [],
      comments: [],
      completionNotes: '',
    });
    setTaskModalOpen(true);
  };

  const openEditTask = (t: WorkspaceRecord<TaskPayload>) => {
    const p = t.payload;
    const knownMember = teamRoster.some(
      (m) =>
        (p.assignedToUid && m.uid === p.assignedToUid) ||
        m.name.toLowerCase() === (p.assignedTo || '').trim().toLowerCase()
    );
    setEditingTask(t);
    setTaskError(null);
    setNewChecklistItem('');
    setNewComment('');
    setCustomAssigneeMode(Boolean(p.assignedTo) && !knownMember);
    setTaskForm({
      ...p,
      priority: normalizePriority(p.priority),
      checklist: Array.isArray(p.checklist) ? p.checklist.map((c) => ({ ...c })) : [],
      comments: Array.isArray(p.comments) ? p.comments.map((c) => ({ ...c })) : [],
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
    setSavingTask(true);
    setTaskError(null);
    try {
      const { title, status, ...rawPayload } = taskForm;
      const cleanPayload: TaskPayload = {
        ...rawPayload,
        assignedTo: rawPayload.assignedTo.trim(),
        createdBy: editingTask
          ? rawPayload.createdBy || profile?.fullName || 'Team Member'
          : profile?.fullName || profile?.email || 'Team Member',
        createdByUid: editingTask
          ? rawPayload.createdByUid
          : firebaseUser?.uid || profile?.uid,
      };

      if (editingTask) {
        await updateRecord('tasks', editingTask.id, {
          title: title.trim(),
          status,
          payload: cleanPayload as unknown as Record<string, unknown>,
        });
      } else {
        await createRecord(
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
          await pushNotification({
            title: `Task Assigned: ${title.trim()}`,
            message: `${profile?.fullName || 'Super Admin'} assigned a ${cleanPayload.priority} priority ${cleanPayload.department} task to ${cleanPayload.assignedTo} (due ${formatUKDate(cleanPayload.deadline)}).`,
            type: 'Task Assignment',
            department: cleanPayload.department,
            linkModule: 'team-tasks',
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

  const handleQuickStatusChange = async (
    task: WorkspaceRecord<TaskPayload>,
    nextStatus: string
  ) => {
    if (getEffectiveStatus(task) === nextStatus) return;
    setBoardError(null);
    setOptimisticStatuses((prev) => ({ ...prev, [task.id]: nextStatus }));
    try {
      await updateRecord('tasks', task.id, { status: nextStatus });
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

  const handleAddChecklistItem = () => {
    if (!newChecklistItem.trim()) return;
    setTaskForm((prev) => ({
      ...prev,
      checklist: [...(prev.checklist || []), { label: newChecklistItem.trim(), done: false }],
    }));
    setNewChecklistItem('');
  };

  const handleAddComment = () => {
    if (!newComment.trim()) return;
    setTaskForm((prev) => ({
      ...prev,
      comments: [
        ...(prev.comments || []),
        {
          author: profile?.fullName || profile?.email || 'Team Member',
          date: toIsoToday(0),
          text: newComment.trim(),
        },
      ],
    }));
    setNewComment('');
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empForm.fullName.trim()) return;
    await createRecord('employees', empForm.fullName.trim(), 'employees', 'Active', {
      ...empForm,
      joiningDate: toIsoToday(0),
      assignedProjects: ['INHIRE PRODUCTS – UK E-commerce Launch 2026–2027'],
      performanceScore: 95,
    });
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
    const nextMilestones = proj.payload.milestones.map((m) =>
      m.id === milestoneId ? { ...m, ...updates } : m
    );
    const avgProgress = Math.round(
      nextMilestones.reduce((s, m) => s + Number(m.progressPct || 0), 0) /
        Math.max(1, nextMilestones.length)
    );
    await updateRecord('projects', proj.id, {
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
                onClick={() => setEmpModalOpen(true)}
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
      {(viewMode === 'kanban' || viewMode === 'list') && memberWorkload.length > 0 && (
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
                    <span className={`font-mono tabular-nums ${active ? 'text-[#C6A66B]' : 'text-[#176B68]'}`}>
                      {total}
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

        {(viewMode === 'kanban' || viewMode === 'list') && (
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', 'All Tasks'],
                ['mine', 'Assigned to Me'],
                ['created', 'Created by Me'],
                ['overdue', 'Overdue'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterScope(k)}
                className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap ${
                  filterScope === k ? 'bg-[#176B68] text-white' : 'bg-white border border-[#E5E8EE] text-slate-600'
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
                    isDropTarget
                      ? 'bg-[#176B68]/[0.05] border-[#176B68] border-dashed'
                      : 'bg-[#F7F8FA] border-[#E5E8EE]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3 px-1">
                    <span className="text-xs font-semibold text-[#14263D]">{colStatus}</span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">{colTasks.length}</span>
                  </div>

                  {isDropTarget && (
                    <div className="mb-2.5 px-2.5 py-1.5 rounded border border-dashed border-[#176B68]/60 bg-white/90 text-[11px] font-medium text-[#176B68] text-center">
                      Drop to move to {colStatus}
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
                          className={`bg-white border rounded-md p-3 cursor-grab active:cursor-grabbing transition-all ${
                            isDragging
                              ? 'opacity-45 border-[#176B68]'
                              : 'border-[#E5E8EE] hover:border-[#C6A66B]'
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
                            {currentStatus !== 'Completed' && (
                              <button
                                type="button"
                                title="Mark Completed"
                                aria-label={`Complete ${t.title}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleQuickStatusChange(t, 'Completed');
                                }}
                                className="w-4 h-4 rounded-full border border-slate-300 hover:border-[#176B68] hover:text-[#176B68] text-transparent flex items-center justify-center shrink-0 mt-0.5"
                              >
                                <Check className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 pl-5">
                            {p.department} · <span className="font-medium text-[#14263D]">{p.assignedTo}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 pl-5">
                            {isSelfAdded ? 'Self-created task' : `Assigned by ${p.createdBy || 'Manager'}`}
                          </div>
                          <div className="mt-2.5 pt-2 border-t border-[#E5E8EE] flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5">
                              <PriorityTag
                                priority={p.priority}
                                ariaLabel={`Change priority for ${t.title}`}
                                onChange={(nextPrio) => void handleQuickPriorityChange(t, nextPrio)}
                              />
                              {checklist.length > 0 && (
                                <span className="inline-flex items-center gap-1 font-mono text-slate-400 tabular-nums">
                                  <CheckSquare className="w-3 h-3" />
                                  {doneCheck}/{checklist.length}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-slate-500 tabular-nums flex items-center gap-1 shrink-0">
                              <Calendar className="w-3 h-3" />
                              {formatUKDate(p.deadline)}
                            </span>
                          </div>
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
                    return (
                      <tr key={t.id} onClick={() => openEditTask(t)} className="hover:bg-[#F5F1E8]/40 cursor-pointer">
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#14263D]">{t.title}</div>
                          {Array.isArray(p.checklist) && p.checklist.length > 0 && (
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums">
                              {p.checklist.filter((c) => c.done).length}/{p.checklist.length} subtasks done
                            </div>
                          )}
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
                            value={getEffectiveStatus(t)}
                            onChange={(e) => void handleQuickStatusChange(t, e.target.value)}
                            className="text-xs border border-[#E5E8EE] rounded px-2 py-1 bg-[#F7F8FA] text-[#14263D]"
                          >
                            {TASK_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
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
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {viewMode === 'projects' && (
        <div className="space-y-6">
          {records.projects.map((proj) => {
            const p = proj.payload as ProjectPayload;
            return (
              <div key={proj.id} className="bg-white border border-[#E5E8EE] rounded-lg p-6">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E5E8EE]">
                  <div>
                    <h2 className="text-lg font-semibold text-[#14263D]">{proj.title}</h2>
                    <p className="text-xs text-slate-600 mt-1 max-w-3xl">{p.description}</p>
                    <div className="text-xs text-slate-500 mt-2 font-mono tabular-nums">
                      Budget: {formatGBP(p.budgetGbp)} · Window: {formatUKDate(p.startDate)} – {formatUKDate(p.endDate)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-mono font-semibold text-[#176B68] tabular-nums">{p.progressPct}%</div>
                    <div className="text-xs text-slate-500">Overall Launch Progress</div>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(p.milestones || []).map((m) => (
                    <div key={m.id} className="border border-[#E5E8EE] rounded-md p-4 bg-[#F7F8FA]/60">
                      <div className="flex items-center justify-between text-xs text-[#176B68] font-medium">
                        <span>{m.windowLabel}</span>
                        <span className="font-mono tabular-nums">{m.progressPct}%</span>
                      </div>
                      <h3 className="text-sm font-semibold text-[#14263D] mt-1">{m.name}</h3>
                      <div className="text-xs text-slate-500 mt-1">Owner: {m.owner}</div>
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
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'employees' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {DEPARTMENTS.map((dept) => {
              const deptCount = teamRoster.filter((m) => m.department === dept).length;
              const deptTasks = records.tasks.filter((t) => t.payload.department === dept && t.status !== 'Completed').length;
              return (
                <div key={dept} className="bg-white border border-[#E5E8EE] rounded-lg p-4">
                  <div className="text-xs font-semibold text-[#14263D]">{dept}</div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {deptCount} staff · {deptTasks} open tasks
                  </div>
                </div>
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
                  <th className="px-4 py-3">Open Tasks</th>
                  <th className="px-4 py-3 text-right">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE] text-sm">
                {memberWorkload.map(({ member, openCount }) => (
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
                    <td className="px-4 py-3 text-xs font-mono tabular-nums">{openCount}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openNewTaskModal('To Do', member.name)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#14263D] border border-[#E5E8EE] rounded bg-[#F7F8FA] hover:bg-[#F5F1E8]"
                      >
                        <Plus className="w-3 h-3 text-[#176B68]" />
                        <span>Assign Task</span>
                      </button>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={taskForm.status}
                onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Deadline</label>
              <input
                type="date"
                value={taskForm.deadline}
                onChange={(e) => setTaskForm({ ...taskForm, deadline: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Estimated Hours</label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={taskForm.estimatedHours}
                onChange={(e) => setTaskForm({ ...taskForm, estimatedHours: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md font-mono"
              />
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

          {/* Checklist Subtasks */}
          <div className="pt-3 border-t border-[#E5E8EE]">
            <div className="text-xs font-semibold text-[#14263D] mb-2">Subtasks Checklist</div>
            {(taskForm.checklist || []).length > 0 && (
              <div className="space-y-1.5 mb-2.5">
                {(taskForm.checklist || []).map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 bg-[#F7F8FA] px-2.5 py-1.5 rounded text-xs">
                    <label className="flex items-center gap-2 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={(e) => {
                          const next = (taskForm.checklist || []).map((c, i) =>
                            i === idx ? { ...c, done: e.target.checked } : c
                          );
                          setTaskForm({ ...taskForm, checklist: next });
                        }}
                        className="accent-[#176B68]"
                      />
                      <span className={item.done ? 'line-through text-slate-400' : 'text-[#14263D]'}>
                        {item.label}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setTaskForm({
                          ...taskForm,
                          checklist: (taskForm.checklist || []).filter((_, i) => i !== idx),
                        })
                      }
                      className="text-slate-400 hover:text-rose-700"
                      aria-label="Remove checklist item"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={newChecklistItem}
                onChange={(e) => setNewChecklistItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddChecklistItem();
                  }
                }}
                placeholder="Add subtask step..."
                className="flex-1 px-3 py-1.5 text-xs border border-[#E5E8EE] rounded-md"
              />
              <button
                type="button"
                onClick={handleAddChecklistItem}
                className="px-3 py-1.5 bg-[#F5F1E8] text-xs font-medium rounded-md border border-[#C6A66B]/40 text-[#14263D]"
              >
                Add Step
              </button>
            </div>
          </div>

          {editingTask && (
            <div className="pt-3 border-t border-[#E5E8EE]">
              <div className="text-xs font-semibold text-[#14263D] mb-2">Task Discussion</div>
              <div className="flex gap-2 mb-2">
                <input
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Add progress update or @mention..."
                  className="flex-1 px-3 py-1.5 text-xs border border-[#E5E8EE] rounded-md"
                />
                <button
                  type="button"
                  onClick={handleAddComment}
                  className="px-3 py-1.5 bg-[#F5F1E8] text-xs font-medium rounded-md border border-[#C6A66B]/40"
                >
                  Post
                </button>
              </div>
              <div className="space-y-1.5 max-h-24 overflow-y-auto text-xs">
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
              disabled={savingTask}
              className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md font-medium disabled:opacity-60"
            >
              {savingTask ? 'Saving...' : editingTask ? 'Update Task' : 'Save Task'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Employee Roster Entry Modal (Admin only) */}
      <Modal isOpen={empModalOpen} onClose={() => setEmpModalOpen(false)} title="Add Team Roster Entry" maxWidth="md">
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
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setEmpModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Member
            </button>
          </div>
        </form>
      </Modal>

      <CreateTeamAccountModal isOpen={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
    </div>
  );
}
