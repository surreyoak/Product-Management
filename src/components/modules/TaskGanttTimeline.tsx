import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  GitBranch,
  Link2,
  Lock,
  Plus,
  Unlink,
} from 'lucide-react';
import {
  ProjectMilestone,
  ProjectPayload,
  TaskPayload,
  WorkspaceRecord,
} from '../../types/erp';
import { formatUKDate } from '../../lib/formatters';
import {
  addDaysIso,
  computeOptimalSchedulePlan,
  diffDaysIso,
  getBlockingPredecessors,
  getDownstreamTaskIds,
  getNormalizedTaskDates,
  getTaskDependencies,
  getUpstreamTaskIds,
  hasFinishToStartConflict,
  isValidIsoDate,
  ScheduledTaskProposal,
  wouldCreateDependencyCycle,
} from '../../lib/taskDependencies';

type ZoomScale = 'day' | 'week' | 'month';

const ZOOM_PX_PER_DAY: Record<ZoomScale, number> = {
  day: 36,
  week: 16,
  month: 7,
};

const LEFT_PANE_WIDTH = 340;
const PROJECT_ROW_HEIGHT = 40;
const TASK_ROW_HEIGHT = 44;

interface TaskGanttTimelineProps {
  tasks: WorkspaceRecord<TaskPayload>[];
  allTasks: WorkspaceRecord<TaskPayload>[];
  projects: WorkspaceRecord<ProjectPayload>[];
  todayIso: string;
  getEffectiveStatus: (task: WorkspaceRecord<TaskPayload>) => string;
  onSelectTask: (task: WorkspaceRecord<TaskPayload>) => void;
  onUpdateTaskDates: (
    task: WorkspaceRecord<TaskPayload>,
    nextStartDate: string,
    nextDeadline: string
  ) => Promise<void>;
  onUpdateTaskDependencies: (
    task: WorkspaceRecord<TaskPayload>,
    nextDependsOnTaskIds: string[]
  ) => Promise<void>;
  onAutoScheduleTasks?: (
    updates: Array<{
      task: WorkspaceRecord<TaskPayload>;
      startDate: string;
      deadline: string;
    }>
  ) => Promise<void>;
  onCreateTaskForProject: (projectId: string) => void;
}

interface TimelineRow {
  kind: 'project' | 'task';
  key: string;
  projectId: string;
  projectTitle: string;
  project?: WorkspaceRecord<ProjectPayload>;
  task?: WorkspaceRecord<TaskPayload>;
  taskCount?: number;
  doneCount?: number;
  height: number;
  yTop: number;
}

interface DragState {
  taskId: string;
  mode: 'move' | 'resize-start' | 'resize-end';
  initialClientX: number;
  origStart: string;
  origEnd: string;
  previewStart: string;
  previewEnd: string;
  moved: boolean;
}

function formatMonthHeader(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getBarVisuals(
  status: string,
  isOverdue: boolean,
  hasConflict: boolean,
  isDependencyBlocked: boolean
): { barClass: string; fillClass: string; badgeText: string | null } {
  if (status === 'Completed') {
    return {
      barClass: 'bg-[#176B68]/15 border-[#176B68] text-[#14263D]',
      fillClass: 'bg-[#176B68]',
      badgeText: 'Done',
    };
  }
  if (status === 'Cancelled') {
    return {
      barClass: 'bg-slate-100 border-slate-300 text-slate-500',
      fillClass: 'bg-slate-300',
      badgeText: 'Cancelled',
    };
  }
  if (hasConflict || isOverdue) {
    return {
      barClass: 'bg-rose-50 border-rose-500 text-rose-900',
      fillClass: 'bg-rose-600',
      badgeText: isDependencyBlocked
        ? 'Blocked'
        : hasConflict
          ? 'Conflict'
          : 'Overdue',
    };
  }
  if (status === 'Blocked' || isDependencyBlocked) {
    return {
      barClass: 'bg-amber-50 border-amber-500 text-amber-950 border-dashed',
      fillClass: 'bg-amber-500',
      badgeText: 'Blocked',
    };
  }
  if (status === 'Under Review') {
    return {
      barClass: 'bg-amber-50 border-amber-500 text-amber-950',
      fillClass: 'bg-amber-500',
      badgeText: 'Review',
    };
  }
  if (status === 'In Progress') {
    return {
      barClass: 'bg-[#14263D]/10 border-[#14263D] text-[#14263D]',
      fillClass: 'bg-[#14263D]',
      badgeText: null,
    };
  }
  return {
    barClass: 'bg-slate-100 border-slate-400 text-[#14263D]',
    fillClass: 'bg-slate-500',
    badgeText: null,
  };
}

export function TaskGanttTimeline({
  tasks,
  allTasks,
  projects,
  todayIso,
  getEffectiveStatus,
  onSelectTask,
  onUpdateTaskDates,
  onUpdateTaskDependencies,
  onAutoScheduleTasks,
  onCreateTaskForProject,
}: TaskGanttTimelineProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const [zoom, setZoom] = useState<ZoomScale>('week');
  const [projectFilter, setProjectFilter] = useState<string>('All');
  const [showDependencies, setShowDependencies] = useState<boolean>(true);
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null);
  const [linkingTargetTaskId, setLinkingTargetTaskId] = useState<string | null>(null);
  const [timelineNotice, setTimelineNotice] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [showSchedulePreview, setShowSchedulePreview] = useState<boolean>(false);
  const [applyingSchedule, setApplyingSchedule] = useState<boolean>(false);
  const [hoveredMilestone, setHoveredMilestone] = useState<{
    milestone: ProjectMilestone;
    projectTitle: string;
  } | null>(null);

  const pxPerDay = ZOOM_PX_PER_DAY[zoom];

  const allTasksById = useMemo(() => {
    const map = new Map<string, WorkspaceRecord<TaskPayload>>();
    for (const t of allTasks) map.set(t.id, t);
    return map;
  }, [allTasks]);

  const projectsById = useMemo(() => {
    const map = new Map<string, WorkspaceRecord<ProjectPayload>>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);

  // Group filtered tasks by project across all projects
  const projectGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        projectId: string;
        projectTitle: string;
        project?: WorkspaceRecord<ProjectPayload>;
        tasks: WorkspaceRecord<TaskPayload>[];
      }
    >();

    for (const p of projects) {
      groups.set(p.id, {
        projectId: p.id,
        projectTitle: p.title,
        project: p,
        tasks: [],
      });
    }

    for (const t of tasks) {
      const pid = (t.payload as TaskPayload).projectId || 'general-ops';
      const existing = groups.get(pid);
      if (existing) {
        existing.tasks.push(t);
      } else {
        groups.set(pid, {
          projectId: pid,
          projectTitle:
            pid === 'inhire-uk-launch-2026-2027'
              ? 'INHIRE PRODUCTS – UK E-commerce Launch 2026–2027'
              : pid === 'general-ops'
                ? 'General & Cross-Department Operations'
                : `Project: ${pid}`,
          tasks: [t],
        });
      }
    }

    const result = Array.from(groups.values())
      .filter((g) => (projectFilter === 'All' ? g.tasks.length > 0 || Boolean(g.project) : g.projectId === projectFilter))
      .map((g) => ({
        ...g,
        tasks: [...g.tasks].sort((a, b) => {
          const da = getNormalizedTaskDates(a, todayIso);
          const db = getNormalizedTaskDates(b, todayIso);
          const startDiff = da.startDate.localeCompare(db.startDate);
          if (startDiff !== 0) return startDiff;
          return da.deadline.localeCompare(db.deadline);
        }),
      }));

    return result;
  }, [projects, tasks, projectFilter, todayIso]);

  const scheduleProposals = useMemo(() => {
    const visibleIds = new Set<string>();
    for (const grp of projectGroups) {
      for (const t of grp.tasks) visibleIds.add(t.id);
    }
    if (visibleIds.size === 0) return [];
    return computeOptimalSchedulePlan(allTasks, todayIso, getEffectiveStatus, visibleIds);
  }, [projectGroups, allTasks, todayIso, getEffectiveStatus]);

  const proposalByTaskId = useMemo(() => {
    const map = new Map<string, ScheduledTaskProposal>();
    for (const prop of scheduleProposals) {
      map.set(prop.task.id, prop);
    }
    return map;
  }, [scheduleProposals]);

  // Flatten into positioned rows for precise SVG arrow coordinates
  const { rows, rowYByTaskId, totalHeight } = useMemo(() => {
    const list: TimelineRow[] = [];
    const yMap = new Map<string, number>();
    let y = 0;

    for (const grp of projectGroups) {
      const doneCount = grp.tasks.filter(
        (t) => getEffectiveStatus(t) === 'Completed'
      ).length;

      list.push({
        kind: 'project',
        key: `proj-${grp.projectId}`,
        projectId: grp.projectId,
        projectTitle: grp.projectTitle,
        project: grp.project,
        taskCount: grp.tasks.length,
        doneCount,
        height: PROJECT_ROW_HEIGHT,
        yTop: y,
      });
      y += PROJECT_ROW_HEIGHT;

      if (!collapsedProjects[grp.projectId]) {
        for (const t of grp.tasks) {
          list.push({
            kind: 'task',
            key: `task-${t.id}`,
            projectId: grp.projectId,
            projectTitle: grp.projectTitle,
            project: grp.project,
            task: t,
            height: TASK_ROW_HEIGHT,
            yTop: y,
          });
          yMap.set(t.id, y);
          y += TASK_ROW_HEIGHT;
        }
      }
    }

    return { rows: list, rowYByTaskId: yMap, totalHeight: y };
  }, [projectGroups, collapsedProjects, getEffectiveStatus]);

  // Compute timeline date window covering tasks, projects, milestones, and today
  const { windowStartIso, totalDays } = useMemo(() => {
    let minIso = addDaysIso(todayIso, -7);
    let maxIso = addDaysIso(todayIso, 35);

    const expand = (iso?: string) => {
      if (!isValidIsoDate(iso)) return;
      if (iso < minIso) minIso = iso;
      if (iso > maxIso) maxIso = iso;
    };

    for (const grp of projectGroups) {
      if (grp.project) {
        const pp = grp.project.payload as ProjectPayload;
        expand(pp.startDate);
        expand(pp.endDate);
        for (const m of pp.milestones || []) {
          expand(m.startDate);
          expand(m.endDate);
        }
      }
      for (const t of grp.tasks) {
        const d = getNormalizedTaskDates(t, todayIso);
        expand(d.startDate);
        expand(d.deadline);
        if (showSchedulePreview) {
          const prop = proposalByTaskId.get(t.id);
          if (prop) {
            expand(prop.suggestedStartDate);
            expand(prop.suggestedDeadline);
          }
        }
      }
    }

    const paddedStart = addDaysIso(minIso, -7);
    const paddedEnd = addDaysIso(maxIso, 14);
    const days = Math.max(30, diffDaysIso(paddedStart, paddedEnd) + 1);
    return { windowStartIso: paddedStart, totalDays: days };
  }, [projectGroups, todayIso, showSchedulePreview, proposalByTaskId]);

  const timelineWidth = totalDays * pxPerDay;
  const todayOffsetPx = diffDaysIso(windowStartIso, todayIso) * pxPerDay;

  const scrollToToday = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const viewportGridWidth = Math.max(300, el.clientWidth - LEFT_PANE_WIDTH);
    const targetLeft = Math.max(0, todayOffsetPx - viewportGridWidth * 0.3);
    el.scrollTo({ left: targetLeft, behavior: 'smooth' });
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const viewportGridWidth = Math.max(300, el.clientWidth - LEFT_PANE_WIDTH);
    el.scrollLeft = Math.max(0, todayOffsetPx - viewportGridWidth * 0.25);
    // Run on zoom change or initial mount
  }, [zoom, todayOffsetPx]);

  // Build month segments and tick marks for the sticky top header
  const { monthSegments, ticks } = useMemo(() => {
    const months: Array<{ label: string; startDayIdx: number; spanDays: number }> = [];
    const tickItems: Array<{
      dayIdx: number;
      iso: string;
      label: string;
      isWeekend: boolean;
      spanDays: number;
    }> = [];

    let curMonthKey = '';
    for (let i = 0; i < totalDays; i++) {
      const iso = addDaysIso(windowStartIso, i);
      const monthKey = iso.slice(0, 7);
      if (monthKey !== curMonthKey) {
        months.push({
          label: formatMonthHeader(iso),
          startDayIdx: i,
          spanDays: 1,
        });
        curMonthKey = monthKey;
      } else {
        months[months.length - 1].spanDays += 1;
      }

      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      const dow = dt.getUTCDay();
      const isWeekend = dow === 0 || dow === 6;

      if (zoom === 'day') {
        tickItems.push({
          dayIdx: i,
          iso,
          label: String(d).padStart(2, '0'),
          isWeekend,
          spanDays: 1,
        });
      } else if (zoom === 'week') {
        if (dow === 1 || i === 0) {
          const span = Math.min(7, totalDays - i);
          tickItems.push({
            dayIdx: i,
            iso,
            label: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
            isWeekend: false,
            spanDays: span,
          });
        }
      } else {
        // Month zoom: show 1st and 15th markers cleanly
        if (d === 1 || d === 15) {
          tickItems.push({
            dayIdx: i,
            iso,
            label: d === 1 ? '01' : '15',
            isWeekend: false,
            spanDays: d === 1 ? 14 : Math.max(1, Math.min(16, totalDays - i)),
          });
        }
      }
    }

    return { monthSegments: months, ticks: tickItems };
  }, [windowStartIso, totalDays, zoom]);

  // Global mouse move / mouse up handlers for dragging & resizing task bars
  useEffect(() => {
    if (!dragState) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaPx = e.clientX - dragState.initialClientX;
      const deltaDays = Math.round(deltaPx / pxPerDay);
      const hasMoved = Math.abs(deltaPx) > 3;

      let nextStart = dragState.origStart;
      let nextEnd = dragState.origEnd;

      if (dragState.mode === 'move') {
        nextStart = addDaysIso(dragState.origStart, deltaDays);
        nextEnd = addDaysIso(dragState.origEnd, deltaDays);
      } else if (dragState.mode === 'resize-start') {
        const candidate = addDaysIso(dragState.origStart, deltaDays);
        nextStart = candidate <= dragState.origEnd ? candidate : dragState.origEnd;
      } else if (dragState.mode === 'resize-end') {
        const candidate = addDaysIso(dragState.origEnd, deltaDays);
        nextEnd = candidate >= dragState.origStart ? candidate : dragState.origStart;
      }

      setDragState((prev) =>
        prev
          ? {
              ...prev,
              previewStart: nextStart,
              previewEnd: nextEnd,
              moved: prev.moved || hasMoved,
            }
          : null
      );
    };

    const handleMouseUp = () => {
      const finished = dragState;
      setDragState(null);

      if (!finished.moved) {
        const clickedTask = allTasksById.get(finished.taskId);
        if (clickedTask) onSelectTask(clickedTask);
        return;
      }

      if (
        finished.previewStart !== finished.origStart ||
        finished.previewEnd !== finished.origEnd
      ) {
        const targetTask = allTasksById.get(finished.taskId);
        if (targetTask) {
          void onUpdateTaskDates(targetTask, finished.previewStart, finished.previewEnd);
        }
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragState, pxPerDay, allTasksById, onSelectTask, onUpdateTaskDates]);

  const getEffectiveTaskDates = (task: WorkspaceRecord<TaskPayload>) => {
    if (dragState && dragState.taskId === task.id) {
      return { startDate: dragState.previewStart, deadline: dragState.previewEnd };
    }
    return getNormalizedTaskDates(task, todayIso);
  };

  // Highlighted upstream & downstream chain on hover or linking mode
  const activeChain = useMemo(() => {
    const focusId = linkingTargetTaskId || hoveredTaskId;
    if (!focusId) return null;
    const up = getUpstreamTaskIds(focusId, allTasks);
    const down = getDownstreamTaskIds(focusId, allTasks);
    const set = new Set<string>([focusId, ...up, ...down]);
    return set;
  }, [hoveredTaskId, linkingTargetTaskId, allTasks]);

  // Compute dependency edges across visible tasks (including cross-project edges)
  const dependencyEdges = useMemo(() => {
    const edges: Array<{
      id: string;
      fromId: string;
      toId: string;
      path: string;
      isConflict: boolean;
      isHighlighted: boolean;
      fromTitle: string;
      toTitle: string;
    }> = [];

    for (const row of rows) {
      if (row.kind !== 'task' || !row.task) continue;
      const toTask = row.task;
      const toY = rowYByTaskId.get(toTask.id);
      if (toY === undefined) continue;

      const toDates = getEffectiveTaskDates(toTask);
      const toStartX = diffDaysIso(windowStartIso, toDates.startDate) * pxPerDay;
      const toCenterY = toY + TASK_ROW_HEIGHT / 2;

      for (const predId of getTaskDependencies(toTask)) {
        const fromTask = allTasksById.get(predId);
        const fromY = rowYByTaskId.get(predId);
        if (!fromTask || fromY === undefined) continue;

        const fromDates = getEffectiveTaskDates(fromTask);
        const fromEndX =
          (diffDaysIso(windowStartIso, fromDates.deadline) + 1) * pxPerDay;
        const fromCenterY = fromY + TASK_ROW_HEIGHT / 2;

        const isConflict =
          getEffectiveStatus(fromTask) !== 'Completed' &&
          toDates.startDate < fromDates.deadline;

        const focusId = linkingTargetTaskId || hoveredTaskId;
        const isHighlighted =
          Boolean(focusId) && (fromTask.id === focusId || toTask.id === focusId);

        // Clean orthogonal elbow connector
        const gap = toStartX - fromEndX;
        let path: string;
        if (gap >= 14) {
          const midX = fromEndX + gap / 2;
          path = `M ${fromEndX} ${fromCenterY} L ${midX} ${fromCenterY} L ${midX} ${toCenterY} L ${toStartX - 3} ${toCenterY}`;
        } else {
          const stepOut = 10;
          const stepBack = 12;
          const midY =
            fromCenterY < toCenterY
              ? fromY + TASK_ROW_HEIGHT - 2
              : fromY + 2;
          path = `M ${fromEndX} ${fromCenterY} L ${fromEndX + stepOut} ${fromCenterY} L ${fromEndX + stepOut} ${midY} L ${toStartX - stepBack} ${midY} L ${toStartX - stepBack} ${toCenterY} L ${toStartX - 3} ${toCenterY}`;
        }

        edges.push({
          id: `${fromTask.id}->${toTask.id}`,
          fromId: fromTask.id,
          toId: toTask.id,
          path,
          isConflict,
          isHighlighted,
          fromTitle: fromTask.title,
          toTitle: toTask.title,
        });
      }
    }

    return edges;
  }, [
    rows,
    rowYByTaskId,
    windowStartIso,
    pxPerDay,
    allTasksById,
    hoveredTaskId,
    linkingTargetTaskId,
    dragState,
    getEffectiveStatus,
  ]);

  // Summary counters
  const stats = useMemo(() => {
    let totalDeps = 0;
    let conflicts = 0;
    let overdueCount = 0;
    let blockedCount = 0;

    for (const grp of projectGroups) {
      for (const t of grp.tasks) {
        const status = getEffectiveStatus(t);
        const dates = getNormalizedTaskDates(t, todayIso);
        if (
          dates.deadline < todayIso &&
          status !== 'Completed' &&
          status !== 'Cancelled'
        ) {
          overdueCount += 1;
        }
        const deps = getTaskDependencies(t);
        totalDeps += deps.length;
        if (
          status !== 'Completed' &&
          status !== 'Cancelled' &&
          getBlockingPredecessors(t, allTasks, getEffectiveStatus).length > 0
        ) {
          blockedCount += 1;
        }
        for (const predId of deps) {
          const pred = allTasksById.get(predId);
          if (
            pred &&
            getEffectiveStatus(pred) !== 'Completed' &&
            hasFinishToStartConflict(pred, t, todayIso)
          ) {
            conflicts += 1;
          }
        }
      }
    }

    return {
      visibleTasks: projectGroups.reduce((sum, g) => sum + g.tasks.length, 0),
      projectCount: projectGroups.length,
      totalDeps,
      conflicts,
      overdueCount,
      blockedCount,
    };
  }, [projectGroups, allTasks, allTasksById, todayIso, getEffectiveStatus]);

  const handleLinkClick = async (candidatePred: WorkspaceRecord<TaskPayload>) => {
    if (!linkingTargetTaskId) return;
    const targetTask = allTasksById.get(linkingTargetTaskId);
    if (!targetTask) {
      setLinkingTargetTaskId(null);
      return;
    }

    setTimelineNotice(null);
    if (candidatePred.id === targetTask.id) {
      setLinkingTargetTaskId(null);
      return;
    }

    const currentDeps = getTaskDependencies(targetTask);
    const alreadyLinked = currentDeps.includes(candidatePred.id);

    if (alreadyLinked) {
      const nextDeps = currentDeps.filter((id) => id !== candidatePred.id);
      await onUpdateTaskDependencies(targetTask, nextDeps);
      setTimelineNotice(
        `Removed dependency: "${candidatePred.title}" no longer blocks "${targetTask.title}".`
      );
      setLinkingTargetTaskId(null);
      return;
    }

    if (wouldCreateDependencyCycle(targetTask.id, candidatePred.id, allTasks)) {
      setTimelineNotice(
        `Cannot link "${candidatePred.title}" because it would create a circular dependency loop.`
      );
      return;
    }

    await onUpdateTaskDependencies(targetTask, [...currentDeps, candidatePred.id]);
    setTimelineNotice(
      `Linked dependency: "${targetTask.title}" now waits for "${candidatePred.title}".`
    );
    setLinkingTargetTaskId(null);
  };

  const linkingTargetTask = linkingTargetTaskId
    ? allTasksById.get(linkingTargetTaskId) || null
    : null;

  return (
    <div className="bg-white border border-[#E5E8EE] rounded-lg overflow-hidden">
      {/* Gantt Toolbar & Summary Strip */}
      <div className="px-4 py-3 border-b border-[#E5E8EE] bg-[#F7F8FA]/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-[#14263D]">
            <GitBranch className="w-4 h-4 text-[#176B68]" />
            <span>Cross-Project Timeline &amp; Dependencies</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-slate-500 font-mono tabular-nums">
            <span>{stats.visibleTasks} tasks</span>
            <span aria-hidden="true">·</span>
            <span>{stats.projectCount} projects</span>
            <span aria-hidden="true">·</span>
            <span>{stats.totalDeps} dependencies</span>
            {stats.blockedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                  <Lock className="w-3 h-3" />
                  {stats.blockedCount} blocked
                </span>
              </>
            )}
            {stats.overdueCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-rose-700 font-medium">
                  {stats.overdueCount} overdue
                </span>
              </>
            )}
            {stats.conflicts > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                  <AlertTriangle className="w-3 h-3" />
                  {stats.conflicts} dependency conflict{stats.conflicts > 1 ? 's' : ''}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter timeline by project"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="text-xs border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-white text-[#14263D] max-w-[230px]"
          >
            <option value="All">All Projects ({projects.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>

          <div
            className="inline-flex p-0.5 bg-white border border-[#E5E8EE] rounded-md"
            role="group"
            aria-label="Timeline zoom scale"
          >
            {(['day', 'week', 'month'] as const).map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => setZoom(scale)}
                className={`px-2.5 py-1 text-xs font-medium rounded capitalize transition-colors ${
                  zoom === scale
                    ? 'bg-[#14263D] text-white'
                    : 'text-slate-600 hover:text-[#14263D]'
                }`}
              >
                {scale}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowDependencies((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors ${
              showDependencies
                ? 'bg-[#F5F1E8] border-[#C6A66B]/60 text-[#14263D]'
                : 'bg-white border-[#E5E8EE] text-slate-600'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 text-[#176B68]" />
            <span>{showDependencies ? 'Arrows: On' : 'Arrows: Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (scheduleProposals.length === 0) {
                setTimelineNotice(
                  'All visible tasks already start on or after their optimal predecessor completion dates.'
                );
                setShowSchedulePreview(false);
              } else {
                setShowSchedulePreview((v) => !v);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors ${
              showSchedulePreview && scheduleProposals.length > 0
                ? 'bg-[#14263D] border-[#14263D] text-white'
                : scheduleProposals.length > 0
                  ? 'bg-[#F5F1E8] border-[#C6A66B]/60 text-[#14263D] hover:bg-[#ebe3d0]'
                  : 'bg-white border-[#E5E8EE] text-slate-500 hover:text-[#14263D]'
            }`}
            title="Suggest optimal start dates from task duration and predecessor completion dates"
          >
            <Clock
              className={`w-3.5 h-3.5 ${
                showSchedulePreview && scheduleProposals.length > 0
                  ? 'text-[#C6A66B]'
                  : 'text-[#176B68]'
              }`}
            />
            <span>
              {scheduleProposals.length > 0
                ? `Auto-Schedule (${scheduleProposals.length})`
                : 'Schedule Optimal'}
            </span>
          </button>

          <button
            type="button"
            onClick={scrollToToday}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E5E8EE] bg-white text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA]"
          >
            <Calendar className="w-3.5 h-3.5 text-[#176B68]" />
            <span>Today</span>
          </button>
        </div>
      </div>

      {/* Auto-Schedule Suggestions Preview Drawer */}
      {showSchedulePreview && scheduleProposals.length > 0 && (
        <div className="px-4 py-3 bg-[#F5F1E8]/60 border-b border-[#C6A66B]/50 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#14263D] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#176B68]" />
                <span>
                  Suggested Optimal Start Dates ({scheduleProposals.length}{' '}
                  {scheduleProposals.length === 1 ? 'task' : 'tasks'})
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Computed from task duration and upstream predecessor completion dates. Dashed teal outlines on the timeline preview proposed dates.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={applyingSchedule}
                onClick={async () => {
                  const updates = scheduleProposals.map((prop) => ({
                    task: prop.task,
                    startDate: prop.suggestedStartDate,
                    deadline: prop.suggestedDeadline,
                  }));
                  setApplyingSchedule(true);
                  try {
                    if (onAutoScheduleTasks) {
                      await onAutoScheduleTasks(updates);
                    } else {
                      for (const u of updates) {
                        await onUpdateTaskDates(u.task, u.startDate, u.deadline);
                      }
                    }
                    setTimelineNotice(
                      `Applied optimal schedule to ${updates.length} ${
                        updates.length === 1 ? 'task' : 'tasks'
                      }.`
                    );
                    setShowSchedulePreview(false);
                  } finally {
                    setApplyingSchedule(false);
                  }
                }}
                className="px-3 py-1.5 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757] disabled:opacity-50"
              >
                {applyingSchedule
                  ? 'Applying...'
                  : `Apply All (${scheduleProposals.length})`}
              </button>
              <button
                type="button"
                onClick={() => setShowSchedulePreview(false)}
                className="px-2.5 py-1.5 bg-white border border-[#E5E8EE] rounded-md text-xs font-medium text-slate-600 hover:text-[#14263D]"
              >
                Dismiss
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
            {scheduleProposals.map((prop) => (
              <div
                key={prop.task.id}
                className={`bg-white border rounded-md px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                  prop.hadConflict ? 'border-rose-300' : 'border-[#E5E8EE]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-[#14263D] truncate flex items-center gap-1.5">
                    {prop.hadConflict && (
                      <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectTask(prop.task)}
                      className="truncate hover:underline text-left"
                    >
                      {prop.task.title}
                    </button>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 flex flex-wrap items-center gap-1 mt-0.5">
                    <span className="line-through text-slate-400">
                      {formatUKDate(prop.currentStartDate)}–{formatUKDate(prop.currentDeadline)}
                    </span>
                    <ArrowRight className="w-3 h-3 text-[#176B68] shrink-0" />
                    <span className="font-semibold text-[#176B68]">
                      {formatUKDate(prop.suggestedStartDate)}–{formatUKDate(prop.suggestedDeadline)}
                    </span>
                    <span className="text-slate-400">({prop.durationDays}d)</span>
                  </div>
                  <div className="text-[10px] text-slate-500 truncate mt-0.5">
                    {prop.reason}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={applyingSchedule}
                  onClick={async () => {
                    setApplyingSchedule(true);
                    try {
                      await onUpdateTaskDates(
                        prop.task,
                        prop.suggestedStartDate,
                        prop.suggestedDeadline
                      );
                      setTimelineNotice(
                        `Updated "${prop.task.title}" to start ${formatUKDate(
                          prop.suggestedStartDate
                        )} (${prop.durationDays}d).`
                      );
                    } finally {
                      setApplyingSchedule(false);
                    }
                  }}
                  className="px-2 py-1 border border-[#E5E8EE] bg-[#F7F8FA] hover:bg-[#14263D] hover:text-white rounded text-[11px] font-medium text-[#14263D] shrink-0 transition-colors"
                >
                  Apply
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Linking Banner */}
      {linkingTargetTask && (
        <div className="px-4 py-2.5 bg-[#14263D] text-white text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="w-3.5 h-3.5 text-[#C6A66B] shrink-0" />
            <span>
              Linking predecessor for <strong className="text-[#F5F1E8]">{linkingTargetTask.title}</strong>: click any task bar or row below (across any project) to link or unlink it as a blocker.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLinkingTargetTaskId(null)}
            className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-medium"
          >
            Done Linking
          </button>
        </div>
      )}

      {/* Feedback Banner */}
      {timelineNotice && (
        <div className="px-4 py-2 bg-[#F5F1E8] border-b border-[#C6A66B]/40 text-xs text-[#14263D] flex items-center justify-between gap-2">
          <span>{timelineNotice}</span>
          <button
            type="button"
            onClick={() => setTimelineNotice(null)}
            className="text-slate-600 hover:text-[#14263D] font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Legend & Interaction Hint */}
      <div className="px-4 py-2 border-b border-[#E5E8EE] bg-white flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#14263D] inline-block" />
            <span>In Progress</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#176B68] inline-block" />
            <span>Completed</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
            <span>Under Review</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-50 border border-dashed border-amber-500 inline-block" />
            <span>Dependency Blocked</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-600 inline-block" />
            <span>Overdue / Conflict</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rotate-45 bg-[#C6A66B] border border-[#14263D] inline-block" />
            <span>Project Milestone</span>
          </span>
        </div>
        <span>Drag bars horizontally to reschedule · Drag bar edges to resize · Click bar to edit</span>
      </div>

      {/* Empty State */}
      {rows.length === 0 ? (
        <div className="py-14 px-6 text-center">
          <p className="text-sm font-medium text-[#14263D]">
            No tasks or projects match the active filters.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Adjust your department, assignee, or priority filters, or create a task to plot it on the timeline.
          </p>
          <button
            type="button"
            onClick={() =>
              onCreateTaskForProject(projects[0]?.id || 'inhire-uk-launch-2026-2027')
            }
            className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
          >
            <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
            <span>Create Task</span>
          </button>
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          className="relative overflow-auto max-h-[680px] select-none"
        >
          <div
            style={{ width: LEFT_PANE_WIDTH + timelineWidth }}
            className="relative"
          >
            {/* Sticky Header Row */}
            <div className="sticky top-0 z-30 flex bg-[#F7F8FA] border-b border-[#E5E8EE]">
              {/* Left Sticky Corner */}
              <div
                style={{ width: LEFT_PANE_WIDTH }}
                className="sticky left-0 z-40 shrink-0 bg-[#F7F8FA] border-r border-[#E5E8EE] px-4 py-2 flex items-end justify-between"
              >
                <span className="text-xs font-semibold text-[#14263D]">
                  Project &amp; Task
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  Owner · Deadline
                </span>
              </div>

              {/* Calendar Date Scale */}
              <div
                style={{ width: timelineWidth, height: 48 }}
                className="relative shrink-0"
              >
                {/* Top Month Band */}
                <div className="h-6 border-b border-[#E5E8EE] relative">
                  {monthSegments.map((seg) => (
                    <div
                      key={`${seg.label}-${seg.startDayIdx}`}
                      style={{
                        left: seg.startDayIdx * pxPerDay,
                        width: seg.spanDays * pxPerDay,
                      }}
                      className="absolute top-0 bottom-0 border-r border-[#E5E8EE] px-2 flex items-center text-[11px] font-semibold text-[#14263D] truncate"
                    >
                      {seg.label}
                    </div>
                  ))}
                </div>

                {/* Bottom Day / Week Band */}
                <div className="h-6 relative">
                  {ticks.map((tick) => (
                    <div
                      key={`${tick.iso}-${tick.dayIdx}`}
                      style={{
                        left: tick.dayIdx * pxPerDay,
                        width: tick.spanDays * pxPerDay,
                      }}
                      className={`absolute top-0 bottom-0 border-r border-[#E5E8EE]/80 px-1 flex items-center text-[10px] font-mono tabular-nums ${
                        tick.iso === todayIso
                          ? 'bg-[#C6A66B]/25 text-[#14263D] font-bold'
                          : tick.isWeekend
                            ? 'bg-slate-100/70 text-slate-400'
                            : 'text-slate-500'
                      }`}
                    >
                      {tick.label}
                    </div>
                  ))}
                </div>

                {/* Today Header Marker */}
                {todayOffsetPx >= 0 && todayOffsetPx <= timelineWidth && (
                  <div
                    style={{ left: todayOffsetPx }}
                    className="absolute top-0 bottom-0 w-px bg-[#C6A66B] pointer-events-none"
                  >
                    <span className="absolute bottom-0.5 left-1 px-1 py-0 bg-[#14263D] text-[#F5F1E8] text-[9px] font-mono rounded-xs whitespace-nowrap">
                      Today
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Body Rows + Grid + Dependency SVG Overlay */}
            <div className="relative" style={{ height: totalHeight }}>
              {/* Background vertical grid lines (Right Pane) */}
              <div
                style={{
                  left: LEFT_PANE_WIDTH,
                  width: timelineWidth,
                  height: totalHeight,
                }}
                className="absolute top-0 pointer-events-none"
              >
                {ticks.map((tick) => (
                  <div
                    key={`bg-${tick.iso}-${tick.dayIdx}`}
                    style={{
                      left: tick.dayIdx * pxPerDay,
                      width: tick.spanDays * pxPerDay,
                    }}
                    className={`absolute top-0 bottom-0 border-r border-[#E5E8EE]/55 ${
                      tick.isWeekend ? 'bg-slate-50/70' : ''
                    }`}
                  />
                ))}

                {/* Today Vertical Line */}
                {todayOffsetPx >= 0 && todayOffsetPx <= timelineWidth && (
                  <div
                    style={{ left: todayOffsetPx }}
                    className="absolute top-0 bottom-0 w-[1.5px] bg-[#C6A66B]/85 z-10"
                  />
                )}
              </div>

              {/* SVG Dependency Arrows Layer */}
              {showDependencies && dependencyEdges.length > 0 && (
                <svg
                  width={timelineWidth}
                  height={totalHeight}
                  style={{ left: LEFT_PANE_WIDTH }}
                  className="absolute top-0 z-10 pointer-events-none overflow-visible"
                >
                  <defs>
                    <marker
                      id="gantt-arrow-default"
                      viewBox="0 0 10 10"
                      refX="7"
                      refY="5"
                      markerWidth="5.5"
                      markerHeight="5.5"
                      orient="auto"
                    >
                      <path d="M 0 1 L 8 5 L 0 9 z" fill="#64748B" />
                    </marker>
                    <marker
                      id="gantt-arrow-active"
                      viewBox="0 0 10 10"
                      refX="7"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto"
                    >
                      <path d="M 0 1 L 8 5 L 0 9 z" fill="#176B68" />
                    </marker>
                    <marker
                      id="gantt-arrow-conflict"
                      viewBox="0 0 10 10"
                      refX="7"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto"
                    >
                      <path d="M 0 1 L 8 5 L 0 9 z" fill="#DC2626" />
                    </marker>
                  </defs>

                  {dependencyEdges.map((edge) => {
                    const dimmed =
                      activeChain &&
                      !activeChain.has(edge.fromId) &&
                      !activeChain.has(edge.toId);
                    const strokeColor = edge.isConflict
                      ? '#DC2626'
                      : edge.isHighlighted
                        ? '#176B68'
                        : '#64748B';
                    const markerId = edge.isConflict
                      ? 'url(#gantt-arrow-conflict)'
                      : edge.isHighlighted
                        ? 'url(#gantt-arrow-active)'
                        : 'url(#gantt-arrow-default)';

                    return (
                      <path
                        key={edge.id}
                        d={edge.path}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={edge.isHighlighted || edge.isConflict ? 2 : 1.35}
                        strokeDasharray={edge.isConflict ? '4 2.5' : undefined}
                        opacity={dimmed ? 0.16 : edge.isHighlighted ? 1 : 0.72}
                        markerEnd={markerId}
                      />
                    );
                  })}
                </svg>
              )}

              {/* Rendered Swimlane & Task Rows */}
              {rows.map((row) => {
                if (row.kind === 'project') {
                  const isCollapsed = Boolean(collapsedProjects[row.projectId]);
                  const pp = row.project?.payload as ProjectPayload | undefined;
                  const hasWindow =
                    pp && isValidIsoDate(pp.startDate) && isValidIsoDate(pp.endDate);
                  const projStartPx = hasWindow
                    ? diffDaysIso(windowStartIso, pp!.startDate) * pxPerDay
                    : 0;
                  const projWidthPx = hasWindow
                    ? Math.max(
                        pxPerDay,
                        (diffDaysIso(pp!.startDate, pp!.endDate) + 1) * pxPerDay
                      )
                    : 0;

                  return (
                    <div
                      key={row.key}
                      style={{ height: row.height }}
                      className="flex border-b border-[#E5E8EE] bg-[#F5F1E8]/55"
                    >
                      {/* Sticky Left Project Header */}
                      <div
                        style={{ width: LEFT_PANE_WIDTH }}
                        className="sticky left-0 z-20 shrink-0 bg-[#F5F1E8] border-r border-[#E5E8EE] px-3 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedProjects((prev) => ({
                              ...prev,
                              [row.projectId]: !prev[row.projectId],
                            }))
                          }
                          className="flex items-center gap-1.5 min-w-0 text-left flex-1"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5 text-[#14263D] shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-[#14263D] shrink-0" />
                          )}
                          <span
                            className="text-xs font-semibold text-[#14263D] truncate"
                            title={row.projectTitle}
                          >
                            {row.projectTitle}
                          </span>
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] font-mono tabular-nums text-slate-600">
                            {row.doneCount}/{row.taskCount}
                          </span>
                          <button
                            type="button"
                            onClick={() => onCreateTaskForProject(row.projectId)}
                            title={`Add task to ${row.projectTitle}`}
                            className="p-1 rounded hover:bg-[#C6A66B]/25 text-[#14263D]"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Right Project Span Bar + Milestone Diamonds */}
                      <div
                        style={{ width: timelineWidth }}
                        className="relative shrink-0 flex items-center"
                      >
                        {hasWindow && (
                          <div
                            style={{
                              left: projStartPx,
                              width: projWidthPx,
                            }}
                            className="absolute h-2.5 rounded-xs bg-[#C6A66B]/30 border border-[#C6A66B]/70"
                          />
                        )}

                        {(pp?.milestones || []).map((m) => {
                          if (!isValidIsoDate(m.endDate)) return null;
                          const mPx =
                            (diffDaysIso(windowStartIso, m.endDate) + 0.5) * pxPerDay;
                          return (
                            <div
                              key={m.id}
                              style={{ left: mPx - 6 }}
                              onMouseEnter={() =>
                                setHoveredMilestone({
                                  milestone: m,
                                  projectTitle: row.projectTitle,
                                })
                              }
                              onMouseLeave={() => setHoveredMilestone(null)}
                              title={`${m.name} (${formatUKDate(m.endDate)} · ${m.progressPct}%)`}
                              className={`absolute w-3 h-3 rotate-45 border z-20 cursor-default ${
                                m.status === 'Completed'
                                  ? 'bg-[#176B68] border-[#14263D]'
                                  : 'bg-[#C6A66B] border-[#14263D]'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                // Task Row
                const task = row.task!;
                const p = task.payload as TaskPayload;
                const status = getEffectiveStatus(task);
                const dates = getEffectiveTaskDates(task);
                const deps = getTaskDependencies(task);

                const isOverdue =
                  dates.deadline < todayIso &&
                  status !== 'Completed' &&
                  status !== 'Cancelled';

                const conflictingDeps = deps.filter((predId) => {
                  const pred = allTasksById.get(predId);
                  return (
                    pred &&
                    getEffectiveStatus(pred) !== 'Completed' &&
                    dates.startDate < getEffectiveTaskDates(pred).deadline
                  );
                });
                const hasConflict = conflictingDeps.length > 0;
                const blockingDeps =
                  status !== 'Completed' && status !== 'Cancelled'
                    ? getBlockingPredecessors(task, allTasks, getEffectiveStatus)
                    : [];
                const isDependencyBlocked = blockingDeps.length > 0;

                const startOffsetPx =
                  diffDaysIso(windowStartIso, dates.startDate) * pxPerDay;
                const durationDays = Math.max(
                  1,
                  diffDaysIso(dates.startDate, dates.deadline) + 1
                );
                const barWidthPx = Math.max(22, durationDays * pxPerDay);

                const checklist = Array.isArray(p.checklist) ? p.checklist : [];
                const doneChecks = checklist.filter((c) => c.done).length;
                const progressPct =
                  status === 'Completed'
                    ? 100
                    : checklist.length > 0
                      ? Math.round((doneChecks / checklist.length) * 100)
                      : status === 'In Progress'
                        ? 40
                        : status === 'Under Review'
                          ? 80
                          : 0;

                const { barClass, fillClass, badgeText } = getBarVisuals(
                  status,
                  isOverdue,
                  hasConflict,
                  isDependencyBlocked
                );

                const isDimmed = Boolean(activeChain && !activeChain.has(task.id));
                const isLinkingTarget = linkingTargetTaskId === task.id;
                const isPredecessorOfTarget =
                  Boolean(linkingTargetTask) &&
                  getTaskDependencies(linkingTargetTask!).includes(task.id);

                return (
                  <div
                    key={row.key}
                    style={{ height: row.height }}
                    onMouseEnter={() => setHoveredTaskId(task.id)}
                    onMouseLeave={() =>
                      setHoveredTaskId((prev) => (prev === task.id ? null : prev))
                    }
                    className={`flex border-b border-[#E5E8EE] transition-opacity ${
                      isLinkingTarget
                        ? 'bg-[#F5F1E8]/80'
                        : isDimmed
                          ? 'opacity-45 bg-white'
                          : isDependencyBlocked
                            ? 'bg-amber-50/35 hover:bg-amber-50/60'
                            : 'bg-white hover:bg-[#F7F8FA]/70'
                    }`}
                  >
                    {/* Sticky Left Task Label Cell */}
                    <div
                      style={{ width: LEFT_PANE_WIDTH }}
                      className={`sticky left-0 z-20 shrink-0 border-r border-[#E5E8EE] px-3 flex items-center justify-between gap-2 ${
                        isDependencyBlocked ? 'bg-amber-50/75' : 'bg-white'
                      }`}
                    >
                      <div className="min-w-0 flex-1 pl-3">
                        <div className="flex items-center gap-1.5">
                          {isDependencyBlocked && !linkingTargetTaskId && (
                            <Lock
                              className="w-3 h-3 text-amber-700 shrink-0"
                              aria-label="Blocked by incomplete predecessor"
                            />
                          )}
                          {linkingTargetTaskId && linkingTargetTaskId !== task.id ? (
                            <button
                              type="button"
                              onClick={() => void handleLinkClick(task)}
                              className={`text-xs font-medium text-left truncate hover:underline ${
                                isPredecessorOfTarget
                                  ? 'text-[#176B68]'
                                  : 'text-[#14263D]'
                              }`}
                            >
                              {isPredecessorOfTarget ? '✓ ' : '+ '}
                              {task.title}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectTask(task)}
                              title={task.title}
                              className="text-xs font-medium text-[#14263D] hover:text-[#176B68] truncate text-left"
                            >
                              {task.title}
                            </button>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-1.5 truncate">
                          <span className="truncate">{p.assignedTo}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums shrink-0">
                            {formatUKDate(dates.deadline)}
                          </span>
                          {deps.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-mono tabular-nums shrink-0 ${
                                  hasConflict
                                    ? 'text-rose-700 font-semibold'
                                    : isDependencyBlocked
                                      ? 'text-amber-800 font-semibold'
                                      : 'text-[#176B68]'
                                }`}
                              >
                                {isDependencyBlocked
                                  ? `Blocked (${blockingDeps.length})`
                                  : hasConflict
                                    ? `Conflict (${deps.length})`
                                    : `${deps.length} dep${deps.length > 1 ? 's' : ''}`}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setLinkingTargetTaskId((prev) =>
                            prev === task.id ? null : task.id
                          )
                        }
                        title={
                          isLinkingTarget
                            ? 'Cancel dependency linking'
                            : 'Link or unlink task dependencies'
                        }
                        className={`p-1.5 rounded border text-[11px] shrink-0 transition-colors ${
                          isLinkingTarget
                            ? 'bg-[#14263D] border-[#14263D] text-white'
                            : deps.length > 0
                              ? 'bg-[#F5F1E8] border-[#C6A66B]/60 text-[#14263D]'
                              : 'border-transparent text-slate-400 hover:border-[#E5E8EE] hover:text-[#14263D]'
                        }`}
                      >
                        {isLinkingTarget ? (
                          <Unlink className="w-3 h-3" />
                        ) : (
                          <Link2 className="w-3 h-3" />
                        )}
                      </button>
                    </div>

                    {/* Right Timeline Track & Interactive Task Bar */}
                    <div
                      style={{ width: timelineWidth }}
                      className="relative shrink-0 flex items-center"
                    >
                      {showSchedulePreview &&
                        (() => {
                          const prop = proposalByTaskId.get(task.id);
                          if (!prop) return null;
                          const propLeft =
                            diffDaysIso(windowStartIso, prop.suggestedStartDate) * pxPerDay;
                          const propDays = Math.max(
                            1,
                            diffDaysIso(prop.suggestedStartDate, prop.suggestedDeadline) + 1
                          );
                          const propWidth = Math.max(22, propDays * pxPerDay);
                          return (
                            <div
                              style={{ left: propLeft, width: propWidth }}
                              title={`Suggested: ${formatUKDate(prop.suggestedStartDate)} – ${formatUKDate(prop.suggestedDeadline)}`}
                              className="absolute h-8 rounded border border-dashed border-[#176B68] bg-[#176B68]/10 pointer-events-none z-10"
                            />
                          );
                        })()}
                      <div
                        style={{
                          left: startOffsetPx,
                          width: barWidthPx,
                        }}
                        onMouseDown={(e) => {
                          if (linkingTargetTaskId) {
                            e.stopPropagation();
                            void handleLinkClick(task);
                            return;
                          }
                          e.stopPropagation();
                          setDragState({
                            taskId: task.id,
                            mode: 'move',
                            initialClientX: e.clientX,
                            origStart: dates.startDate,
                            origEnd: dates.deadline,
                            previewStart: dates.startDate,
                            previewEnd: dates.deadline,
                            moved: false,
                          });
                        }}
                        className={`group absolute h-7 rounded border flex items-center overflow-hidden z-20 transition-shadow ${
                          linkingTargetTaskId
                            ? isPredecessorOfTarget
                              ? 'cursor-pointer ring-2 ring-[#176B68] border-[#176B68] bg-[#176B68]/15'
                              : 'cursor-pointer hover:ring-2 hover:ring-[#14263D]'
                            : 'cursor-grab active:cursor-grabbing hover:shadow-sm'
                        } ${barClass}`}
                        title={`${task.title} (${formatUKDate(dates.startDate)} – ${formatUKDate(dates.deadline)}) · ${status}${
                          isDependencyBlocked
                            ? ` · Blocked by: ${blockingDeps
                                .map((b) => b.predecessor?.title || b.dependency.predecessorTaskId)
                                .join(', ')}`
                            : ''
                        }`}
                      >
                        {/* Internal Progress Fill */}
                        {progressPct > 0 && (
                          <div
                            style={{ width: `${progressPct}%` }}
                            className={`absolute left-0 top-0 bottom-0 opacity-20 pointer-events-none ${fillClass}`}
                          />
                        )}

                        {/* Left Resize Handle */}
                        {!linkingTargetTaskId && (
                          <div
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              setDragState({
                                taskId: task.id,
                                mode: 'resize-start',
                                initialClientX: e.clientX,
                                origStart: dates.startDate,
                                origEnd: dates.deadline,
                                previewStart: dates.startDate,
                                previewEnd: dates.deadline,
                                moved: true,
                              });
                            }}
                            title="Drag to adjust start date"
                            className="w-2 h-full cursor-ew-resize shrink-0 hover:bg-[#14263D]/20 z-10"
                          />
                        )}

                        {/* Bar Label */}
                        <div className="relative z-10 flex items-center gap-1.5 px-1.5 min-w-0 flex-1 text-[11px] font-medium truncate">
                          {status === 'Completed' && (
                            <Check className="w-3 h-3 text-[#176B68] shrink-0" />
                          )}
                          {isDependencyBlocked && (
                            <Lock className="w-3 h-3 text-amber-800 shrink-0" />
                          )}
                          {hasConflict && (
                            <AlertTriangle className="w-3 h-3 text-rose-700 shrink-0" />
                          )}
                          <span className="truncate">{task.title}</span>
                          {badgeText && barWidthPx > 120 && (
                            <span className="text-[10px] font-mono opacity-80 shrink-0">
                              · {badgeText}
                            </span>
                          )}
                        </div>

                        {/* Right Resize Handle */}
                        {!linkingTargetTaskId && (
                          <div
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              setDragState({
                                taskId: task.id,
                                mode: 'resize-end',
                                initialClientX: e.clientX,
                                origStart: dates.startDate,
                                origEnd: dates.deadline,
                                previewStart: dates.startDate,
                                previewEnd: dates.deadline,
                                moved: true,
                              });
                            }}
                            title="Drag to adjust deadline"
                            className="w-2 h-full cursor-ew-resize shrink-0 hover:bg-[#14263D]/20 z-10"
                          />
                        )}
                      </div>

                      {/* Trailing Metadata Label outside bar (dates while dragging or overdue/duration) */}
                      <div
                        style={{ left: startOffsetPx + barWidthPx + 8 }}
                        className="absolute text-[10px] font-mono tabular-nums whitespace-nowrap pointer-events-none flex items-center gap-1.5"
                      >
                        {dragState && dragState.taskId === task.id ? (
                          <span className="px-1.5 py-0.5 rounded bg-[#14263D] text-[#F5F1E8]">
                            {formatUKDate(dates.startDate)} – {formatUKDate(dates.deadline)}
                          </span>
                        ) : (
                          <>
                            <span className="text-slate-400">{durationDays}d</span>
                            {badgeText && barWidthPx <= 120 && (
                              <span
                                className={
                                  badgeText === 'Overdue' || badgeText === 'Conflict'
                                    ? 'text-rose-700 font-medium'
                                    : badgeText === 'Blocked'
                                      ? 'text-amber-800 font-medium'
                                      : badgeText === 'Done'
                                        ? 'text-[#176B68] font-medium'
                                        : 'text-amber-700 font-medium'
                                }
                              >
                                · {badgeText}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Milestone Hover Strip Footer */}
      {hoveredMilestone && (
        <div className="px-4 py-2 border-t border-[#E5E8EE] bg-[#F5F1E8]/60 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rotate-45 bg-[#C6A66B] border border-[#14263D] inline-block shrink-0" />
            <span className="font-semibold text-[#14263D]">
              {hoveredMilestone.milestone.name}
            </span>
            <span className="text-slate-500">· {hoveredMilestone.projectTitle}</span>
          </div>
          <div className="font-mono tabular-nums text-slate-600">
            {hoveredMilestone.milestone.windowLabel} ({formatUKDate(hoveredMilestone.milestone.startDate)} –{' '}
            {formatUKDate(hoveredMilestone.milestone.endDate)}) · Owner:{' '}
            {hoveredMilestone.milestone.owner} · {hoveredMilestone.milestone.progressPct}%
          </div>
        </div>
      )}
    </div>
  );
}
