import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckSquare,
  Film,
  Image as ImageIcon,
  Kanban,
  List,
  Plus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { PRODUCT_IMAGES } from '../../lib/seedData';
import { formatUKDate } from '../../lib/formatters';
import { TaskChecklistItem, TaskPayload, WorkspaceRecord } from '../../types/erp';
import { buildTeamRoster } from '../../lib/teamRoster';
import {
  getExplicitTaskDependencies,
  validateStatusAgainstDependencies,
} from '../../lib/taskDependencies';
import { Modal } from '../ui/Modal';

export type SocialContentFormat = 'Post' | 'Reel' | 'Carousel' | 'Story';

export const SOCIAL_PIPELINE_STAGES = [
  'Idea',
  'Assigned',
  'Content Creation',
  'Internal Review',
  'Approved',
  'Scheduled',
  'Published',
] as const;

const SOCIAL_PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'Facebook', 'LinkedIn', 'Pinterest'] as const;

const DEFAULT_SUBTASKS: Array<{ label: string; done: boolean }> = [
  { label: 'Hook, script & brief', done: false },
  { label: 'Shoot / design creative', done: false },
  { label: 'Caption & UK claims check', done: false },
  { label: 'Schedule & publish', done: false },
];

export interface SocialPostPayload {
  platform: string;
  contentFormat?: SocialContentFormat;
  contentType?: string;
  caption?: string;
  hashtags?: string;
  scheduledDate?: string;
  createdDate?: string;
  assignedTo?: string;
  createdByName?: string;
  createdByUid?: string;
  priority?: 'Low' | 'Medium' | 'High' | 'Urgent';
  campaignTag?: string;
  deliverableUrl?: string;
  subtasks?: Array<{ label: string; done: boolean }>;
  reach?: number;
  engagement?: number;
  clicks?: number;
  assetUrl?: string;
  syncToTasksBoard?: boolean;
}

interface SocialTaskTrackerProps {
  dateStart?: Date;
  dateEnd?: Date;
  filterByDate?: boolean;
  liveOnly?: boolean;
  onOpenStudio?: () => void;
}

function parseIsoLocal(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
}

function toIsoToday(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function resolveFormat(p: SocialPostPayload): SocialContentFormat {
  if (p.contentFormat) return p.contentFormat;
  const ct = (p.contentType || '').toLowerCase();
  if (ct.includes('reel') || ct.includes('video') || ct.includes('short')) return 'Reel';
  if (ct.includes('carousel')) return 'Carousel';
  if (ct.includes('story')) return 'Story';
  return 'Post';
}

export function SocialTaskTracker({
  dateStart,
  dateEnd,
  filterByDate = false,
  liveOnly = false,
  onOpenStudio,
}: SocialTaskTrackerProps) {
  const { records, usersList, createRecord, updateRecord, deleteRecord, pushNotification } = useWorkspace();
  const { profile, firebaseUser, effectiveRole } = useAuth();

  const isAdmin = effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager';

  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');
  const [respectPeriod, setRespectPeriod] = useState<boolean>(false);
  const [managerFilter, setManagerFilter] = useState<string>('All');
  const [formatFilter, setFormatFilter] = useState<'All' | SocialContentFormat>('All');
  const [platformFilter, setPlatformFilter] = useState<string>('All');

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingPost, setEditingPost] = useState<WorkspaceRecord<SocialPostPayload> | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [newSubtaskText, setNewSubtaskText] = useState<string>('');

  // Unified active team roster for assigning / tracking Marketing & Social Media Managers
  const teamMembers = useMemo(
    () => buildTeamRoster(usersList, records.employees, profile),
    [usersList, records.employees, profile]
  );

  const defaultAssignee = useMemo(() => {
    if (!isAdmin && profile?.fullName) {
      return profile.fullName;
    }
    const socialSpecialist = teamMembers.find(
      (m) =>
        m.role.toLowerCase().includes('marketing') ||
        m.role.toLowerCase().includes('social') ||
        String(m.department).toLowerCase().includes('marketing') ||
        String(m.department).toLowerCase().includes('social')
    );
    return socialSpecialist?.name || profile?.fullName || teamMembers[0]?.name || 'Social Media Manager';
  }, [teamMembers, profile, isAdmin]);

  const [form, setForm] = useState<{
    title: string;
    status: string;
    platform: string;
    contentFormat: SocialContentFormat;
    assignedTo: string;
    priority: 'Low' | 'Medium' | 'High' | 'Urgent';
    scheduledDate: string;
    campaignTag: string;
    caption: string;
    hashtags: string;
    deliverableUrl: string;
    subtasks: Array<{ label: string; done: boolean }>;
    syncToTasksBoard: boolean;
  }>({
    title: '',
    status: 'Assigned',
    platform: 'Instagram',
    contentFormat: 'Reel',
    assignedTo: defaultAssignee,
    priority: 'High',
    scheduledDate: toIsoToday(2),
    campaignTag: 'UK Wellness Launch',
    caption: '',
    hashtags: '#InhireProducts #UKWellness',
    deliverableUrl: '',
    subtasks: DEFAULT_SUBTASKS.map((s) => ({ ...s })),
    syncToTasksBoard: true,
  });

  // Base scoped social posts (optionally filtered by Live-Only & active dashboard Period)
  const scopedPosts = useMemo(() => {
    return (records.social_posts as WorkspaceRecord<SocialPostPayload>[])
      .filter((item) => {
        if (liveOnly && item.isDemoData) return false;
        if (respectPeriod && filterByDate && dateStart && dateEnd) {
          const p = item.payload || {};
          const d = parseIsoLocal(p.scheduledDate || p.createdDate);
          if (d && (d < dateStart || d > dateEnd)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = a.payload?.scheduledDate || '9999-12-31';
        const dbDate = b.payload?.scheduledDate || '9999-12-31';
        return da.localeCompare(dbDate);
      });
  }, [records.social_posts, liveOnly, respectPeriod, filterByDate, dateStart, dateEnd]);

  // Admin Accountability Leaderboard: Posts & Reels created/owned per Social Media Manager
  const managerStats = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        total: number;
        posts: number;
        reels: number;
        published: number;
        inProgress: number;
        createdCount: number;
      }
    >();

    const ensure = (name: string) => {
      if (!map.has(name)) {
        map.set(name, {
          name,
          total: 0,
          posts: 0,
          reels: 0,
          published: 0,
          inProgress: 0,
          createdCount: 0,
        });
      }
      return map.get(name)!;
    };

    for (const item of scopedPosts) {
      const p = item.payload || {};
      const fmt = resolveFormat(p);
      const assignee = (p.assignedTo || 'Unassigned').trim();
      const creator = (p.createdByName || assignee).trim();
      const isPublished = item.status === 'Published' || item.status === 'Approved';

      const entry = ensure(assignee);
      entry.total += 1;
      if (fmt === 'Reel') entry.reels += 1;
      else entry.posts += 1;
      if (isPublished) entry.published += 1;
      else entry.inProgress += 1;

      const creatorEntry = ensure(creator);
      creatorEntry.createdCount += 1;
    }

    return Array.from(map.values()).sort((a, b) => b.total - a.total || b.createdCount - a.createdCount);
  }, [scopedPosts]);

  // Filtered view items
  const visiblePosts = useMemo(() => {
    return scopedPosts.filter((item) => {
      const p = item.payload || {};
      const fmt = resolveFormat(p);
      if (managerFilter !== 'All') {
        const assignee = (p.assignedTo || 'Unassigned').trim();
        const creator = (p.createdByName || '').trim();
        if (assignee !== managerFilter && creator !== managerFilter) return false;
      }
      if (formatFilter !== 'All' && fmt !== formatFilter) return false;
      if (platformFilter !== 'All' && p.platform !== platformFilter) return false;
      return true;
    });
  }, [scopedPosts, managerFilter, formatFilter, platformFilter]);

  const summaryCounts = useMemo(() => {
    let posts = 0;
    let reels = 0;
    let published = 0;
    let scheduled = 0;
    let inProduction = 0;
    for (const item of visiblePosts) {
      const fmt = resolveFormat(item.payload || {});
      if (fmt === 'Reel') reels += 1;
      else posts += 1;
      if (item.status === 'Published') published += 1;
      else if (item.status === 'Scheduled' || item.status === 'Approved') scheduled += 1;
      else inProduction += 1;
    }
    return { total: visiblePosts.length, posts, reels, published, scheduled, inProduction };
  }, [visiblePosts]);

  const openCreateModal = (presetFormat: SocialContentFormat = 'Reel', presetStatus = 'Assigned') => {
    setEditingPost(null);
    setFormError(null);
    setNewSubtaskText('');
    setForm({
      title: '',
      status: presetStatus,
      platform: 'Instagram',
      contentFormat: presetFormat,
      assignedTo: managerFilter !== 'All' ? managerFilter : defaultAssignee,
      priority: 'High',
      scheduledDate: toIsoToday(2),
      campaignTag: 'UK Wellness Launch',
      caption: '',
      hashtags: '#InhireProducts #UKWellness',
      deliverableUrl: '',
      subtasks: DEFAULT_SUBTASKS.map((s) => ({ ...s })),
      syncToTasksBoard: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (item: WorkspaceRecord<SocialPostPayload>) => {
    const p = item.payload || {};
    setEditingPost(item);
    setFormError(null);
    setNewSubtaskText('');
    setForm({
      title: item.title,
      status: item.status,
      platform: p.platform || 'Instagram',
      contentFormat: resolveFormat(p),
      assignedTo: p.assignedTo || defaultAssignee,
      priority: p.priority || 'Medium',
      scheduledDate: p.scheduledDate || toIsoToday(2),
      campaignTag: p.campaignTag || '',
      caption: p.caption || '',
      hashtags: p.hashtags || '',
      deliverableUrl: p.deliverableUrl || '',
      subtasks: Array.isArray(p.subtasks) && p.subtasks.length > 0
        ? p.subtasks.map((s) => ({ ...s }))
        : DEFAULT_SUBTASKS.map((s) => ({ ...s })),
      syncToTasksBoard: false,
    });
    setModalOpen(true);
  };

  const mapSocialStatusToTaskStatus = (socialStatus: string): string => {
    if (socialStatus === 'Published') return 'Completed';
    if (socialStatus === 'Internal Review') return 'Under Review';
    if (socialStatus === 'Content Creation' || socialStatus === 'Scheduled' || socialStatus === 'Approved') {
      return 'In Progress';
    }
    return 'To Do';
  };

  const findLinkedTask = (socialPostId: string) =>
    (records.tasks as WorkspaceRecord<TaskPayload & { linkedSocialPostId?: string }>[]).find(
      (t) => t.payload?.linkedSocialPostId === socialPostId
    );

  const mergeSyncedChecklist = (
    socialSubtasks: Array<{ label: string; done: boolean }> | undefined,
    existingTaskChecklist: TaskChecklistItem[] | undefined
  ): TaskChecklistItem[] => {
    const incoming = Array.isArray(socialSubtasks) ? socialSubtasks : [];
    const existing = Array.isArray(existingTaskChecklist) ? existingTaskChecklist : [];
    return incoming.map((sub, idx) => {
      const prev =
        existing.find((c) => c.label.trim().toLowerCase() === sub.label.trim().toLowerCase()) ||
        existing[idx];
      return {
        id: prev?.id || `sub-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        label: sub.label,
        done: Boolean(sub.done),
        ...(prev?.assignee ? { assignee: prev.assignee } : {}),
        ...(prev?.dueDate ? { dueDate: prev.dueDate } : {}),
        ...(prev?.timeSpentHours && prev.timeSpentHours > 0
          ? { timeSpentHours: prev.timeSpentHours }
          : {}),
      };
    });
  };

  const validateLinkedTaskTransition = (
    socialPostId: string,
    nextSocialStatus: string
  ): { allowed: true } | { allowed: false; reason: string } => {
    const linked = findLinkedTask(socialPostId);
    if (!linked) return { allowed: true };
    const nextTaskStatus = mapSocialStatusToTaskStatus(nextSocialStatus);
    if (linked.status === nextTaskStatus) return { allowed: true };
    return validateStatusAgainstDependencies(
      linked.title,
      nextTaskStatus,
      getExplicitTaskDependencies(linked),
      records.tasks,
      (item) => item.status
    );
  };

  const syncLinkedTask = async (
    socialPostId: string,
    title: string,
    socialStatus: string,
    payload: SocialPostPayload
  ) => {
    const linked = findLinkedTask(socialPostId);
    if (!linked) return;
    const chosenMember = teamMembers.find((m) => m.name === payload.assignedTo);
    const mergedChecklist = mergeSyncedChecklist(payload.subtasks, linked.payload.checklist);
    await updateRecord('tasks', linked.id, {
      title: `[${resolveFormat(payload)} · ${payload.platform}] ${title}`,
      status: mapSocialStatusToTaskStatus(socialStatus),
      payload: {
        ...linked.payload,
        assignedTo: payload.assignedTo || linked.payload.assignedTo,
        ...(chosenMember?.uid ? { assignedToUid: chosenMember.uid } : {}),
        ...(chosenMember?.role ? { assignedToRole: chosenMember.role } : {}),
        deadline: payload.scheduledDate || linked.payload.deadline,
        priority: payload.priority || linked.payload.priority,
        checklist: mergedChecklist,
      },
    });
  };

  const handleStageChange = async (item: WorkspaceRecord<SocialPostPayload>, nextStatus: string) => {
    const depCheck = validateLinkedTaskTransition(item.id, nextStatus);
    if (!depCheck.allowed) {
      setTrackerError(depCheck.reason);
      return;
    }
    setTrackerError(null);
    await updateRecord('social_posts', item.id, { status: nextStatus });
    await syncLinkedTask(item.id, item.title, nextStatus, item.payload);
  };

  const handleTogglePublished = async (item: WorkspaceRecord<SocialPostPayload>) => {
    const nextStatus = item.status === 'Published' ? 'Content Creation' : 'Published';
    await handleStageChange(item, nextStatus);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError('Post or Reel task title is required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const contentTypeLabel =
        form.contentFormat === 'Reel'
          ? 'Reel / Short Video'
          : form.contentFormat === 'Carousel'
            ? 'Carousel Post'
            : form.contentFormat === 'Story'
              ? 'Story Sequence'
              : 'Static / Photo Post';

      const payload: SocialPostPayload = {
        ...(editingPost?.payload || {}),
        platform: form.platform,
        contentFormat: form.contentFormat,
        contentType: contentTypeLabel,
        caption: form.caption.trim(),
        hashtags: form.hashtags.trim(),
        scheduledDate: form.scheduledDate,
        createdDate: editingPost?.payload?.createdDate || toIsoToday(0),
        assignedTo: form.assignedTo.trim() || defaultAssignee,
        createdByName: editingPost?.payload?.createdByName || profile?.fullName || profile?.email || 'Admin',
        createdByUid: editingPost?.payload?.createdByUid || firebaseUser?.uid || '',
        priority: form.priority,
        campaignTag: form.campaignTag.trim(),
        deliverableUrl: form.deliverableUrl.trim(),
        subtasks: form.subtasks,
        assetUrl: editingPost?.payload?.assetUrl || PRODUCT_IMAGES.multivitamin,
      };

      if (editingPost) {
        const depCheck = validateLinkedTaskTransition(editingPost.id, form.status);
        if (!depCheck.allowed) {
          setFormError(depCheck.reason);
          setSaving(false);
          return;
        }
        await updateRecord('social_posts', editingPost.id, {
          title: form.title.trim(),
          status: form.status,
          payload: payload as unknown as Record<string, unknown>,
        });
        await syncLinkedTask(editingPost.id, form.title.trim(), form.status, payload);
      } else {
        const socialId = await createRecord(
          'social_posts',
          form.title.trim(),
          'social',
          form.status,
          payload as unknown as Record<string, unknown>,
          false
        );

        if (form.syncToTasksBoard) {
          const chosenMember = teamMembers.find((m) => m.name === payload.assignedTo);
          const taskPayload: TaskPayload & { linkedSocialPostId: string } = {
            description:
              form.caption.trim() ||
              `${form.contentFormat} deliverable for ${form.platform} (${form.campaignTag || 'INHIRE UK'}).`,
            department: 'Social Media',
            assignedTo: payload.assignedTo || defaultAssignee,
            assignedToUid: chosenMember?.uid,
            assignedToRole: chosenMember?.role,
            createdBy: payload.createdByName || 'Admin',
            createdByUid: payload.createdByUid,
            projectId: records.projects[0]?.id || 'inhire-uk-launch-2026-2027',
            priority: form.priority,
            startDate: toIsoToday(0),
            deadline: form.scheduledDate,
            estimatedHours: form.contentFormat === 'Reel' ? 3 : 1.5,
            actualHours: 0,
            checklist: mergeSyncedChecklist(form.subtasks, undefined),
            comments: [],
            linkedSocialPostId: socialId,
          };
          await createRecord(
            'tasks',
            `[${form.contentFormat} · ${form.platform}] ${form.title.trim()}`,
            'tasks',
            mapSocialStatusToTaskStatus(form.status),
            taskPayload as unknown as Record<string, unknown>,
            false
          );
        }

        const assignedToSelf =
          (payload.assignedTo || '').trim().toLowerCase() === (profile?.fullName || '').trim().toLowerCase();
        if (!assignedToSelf && payload.assignedTo) {
          await pushNotification({
            title: `${form.contentFormat} Task Assigned: ${form.title.trim()}`,
            message: `${payload.createdByName || 'Super Admin'} assigned a ${form.platform} ${form.contentFormat} to ${payload.assignedTo} (due ${formatUKDate(form.scheduledDate)}).`,
            type: 'Task Assignment',
            department: 'Social Media',
            linkModule: 'dashboard',
          });
        }
      }

      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save social task.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePost = async (item: WorkspaceRecord<SocialPostPayload>) => {
    await deleteRecord('social_posts', item.id);
    const linked = (records.tasks as WorkspaceRecord<TaskPayload & { linkedSocialPostId?: string }>[]).find(
      (t) => t.payload?.linkedSocialPostId === item.id
    );
    if (linked) {
      await deleteRecord('tasks', linked.id).catch(() => {});
    }
  };

  const handleAddSubtask = () => {
    if (!newSubtaskText.trim()) return;
    setForm((prev) => ({
      ...prev,
      subtasks: [...prev.subtasks, { label: newSubtaskText.trim(), done: false }],
    }));
    setNewSubtaskText('');
  };

  const boardColumns: Array<{ label: string; statuses: string[]; targetStatus: string }> = [
    { label: 'Backlog & Assigned', statuses: ['Idea', 'Assigned'], targetStatus: 'Assigned' },
    { label: 'In Production', statuses: ['Content Creation'], targetStatus: 'Content Creation' },
    { label: 'Internal Review', statuses: ['Internal Review'], targetStatus: 'Internal Review' },
    { label: 'Approved & Scheduled', statuses: ['Approved', 'Scheduled'], targetStatus: 'Scheduled' },
    { label: 'Published', statuses: ['Published'], targetStatus: 'Published' },
  ];

  const todayIso = toIsoToday(0);

  return (
    <section className="bg-white border border-[#E5E8EE] rounded-lg overflow-hidden">
      {/* Asana-Style Project Header */}
      <div className="p-5 border-b border-[#E5E8EE] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#176B68]">
            <span>Social Media Workspace</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono tabular-nums text-slate-600">
              {summaryCounts.total} tasks ({summaryCounts.posts} Posts · {summaryCounts.reels} Reels)
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono tabular-nums text-slate-600">
              {summaryCounts.published} Published
            </span>
          </div>
          <h2 className="text-base font-semibold text-[#14263D] mt-0.5">
            Social Media Posts &amp; Reels Task Tracker
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Assign posts and reels as trackable deliverables, monitor Social Media Manager output, and move items from Idea to Published.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex p-0.5 bg-[#F7F8FA] border border-[#E5E8EE] rounded-md text-xs">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap ${
                viewMode === 'list' ? 'bg-white text-[#14263D] shadow-xs' : 'text-slate-600 hover:text-[#14263D]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap ${
                viewMode === 'board' ? 'bg-white text-[#14263D] shadow-xs' : 'text-slate-600 hover:text-[#14263D]'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              <span>Board</span>
            </button>
          </div>

          {onOpenStudio && (
            <button
              type="button"
              onClick={onOpenStudio}
              className="px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA] whitespace-nowrap"
            >
              Content Studio
            </button>
          )}

          <button
            type="button"
            onClick={() => openCreateModal('Post')}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#14263D]/25 bg-[#F5F1E8] text-[#14263D] rounded-md text-xs font-medium hover:bg-[#ebe3d3] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-[#176B68]" />
            <span>Add Post Task</span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModal('Reel')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757] whitespace-nowrap"
          >
            <Film className="w-3.5 h-3.5 text-[#C6A66B]" />
            <span>Add Reel Task</span>
          </button>
        </div>
      </div>

      {trackerError && (
        <div className="mx-5 mt-4 p-3 rounded-md bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-center justify-between gap-2">
          <span>{trackerError}</span>
          <button
            type="button"
            onClick={() => setTrackerError(null)}
            className="font-medium hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Admin Accountability Strip: Posts & Reels Created per Social Media Manager */}
      <div className="bg-[#F7F8FA] border-b border-[#E5E8EE] px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#14263D]">
            <UserCheck className="w-3.5 h-3.5 text-[#176B68]" />
            <span>Social Media Manager Output Breakdown</span>
            <span className="text-slate-400 font-normal">· Click a manager to filter their tasks</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {filterByDate && (
              <button
                type="button"
                onClick={() => setRespectPeriod((v) => !v)}
                className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                  respectPeriod
                    ? 'bg-[#14263D] text-white border-[#14263D]'
                    : 'bg-white text-slate-600 border-[#E5E8EE] hover:text-[#14263D]'
                }`}
              >
                {respectPeriod ? 'Filtered by Dashboard Period' : 'Showing All Dates'}
              </button>
            )}

            <select
              aria-label="Filter by content format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as 'All' | SocialContentFormat)}
              className="text-xs border border-[#E5E8EE] rounded px-2 py-1 bg-white text-[#14263D]"
            >
              <option value="All">All Formats</option>
              <option value="Post">Posts Only</option>
              <option value="Reel">Reels Only</option>
              <option value="Carousel">Carousels</option>
              <option value="Story">Stories</option>
            </select>

            <select
              aria-label="Filter by social platform"
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="text-xs border border-[#E5E8EE] rounded px-2 py-1 bg-white text-[#14263D]"
            >
              <option value="All">All Platforms</option>
              {SOCIAL_PLATFORMS.map((pl) => (
                <option key={pl} value={pl}>
                  {pl}
                </option>
              ))}
            </select>
          </div>
        </div>

        {managerStats.length === 0 ? (
          <div className="text-xs text-slate-500 py-1">
            No social media posts or reels logged yet. Add a Post or Reel task to start tracking manager output.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setManagerFilter('All')}
              className={`px-3 py-2 rounded-md border text-left text-xs transition-colors ${
                managerFilter === 'All'
                  ? 'bg-[#14263D] text-white border-[#14263D]'
                  : 'bg-white text-[#14263D] border-[#E5E8EE] hover:bg-[#F5F1E8]/50'
              }`}
            >
              <div className="font-medium">All Managers</div>
              <div
                className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                  managerFilter === 'All' ? 'text-[#C6A66B]' : 'text-slate-500'
                }`}
              >
                {scopedPosts.length} total deliverables
              </div>
            </button>

            {managerStats.map((m) => {
              const active = managerFilter === m.name;
              const pct = m.total > 0 ? Math.round((m.published / m.total) * 100) : 0;
              return (
                <button
                  key={m.name}
                  type="button"
                  onClick={() => setManagerFilter(active ? 'All' : m.name)}
                  className={`px-3 py-2 rounded-md border text-left text-xs transition-colors ${
                    active
                      ? 'bg-[#14263D] text-white border-[#14263D]'
                      : 'bg-white text-[#14263D] border-[#E5E8EE] hover:bg-[#F5F1E8]/50'
                  }`}
                >
                  <div className="font-medium flex items-center justify-between gap-3">
                    <span>{m.name}</span>
                    <span className={`font-mono tabular-nums ${active ? 'text-[#C6A66B]' : 'text-[#176B68]'}`}>
                      {m.total}
                    </span>
                  </div>
                  <div
                    className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                      active ? 'text-[#F5F1E8]/80' : 'text-slate-500'
                    }`}
                  >
                    {m.posts} Posts · {m.reels} Reels · {m.createdCount} Created · {m.published} Pub ({pct}%)
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Asana List View */}
      {viewMode === 'list' ? (
        visiblePosts.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-xs text-slate-500">
              No social media post or reel tasks match the current filter.
            </p>
            <button
              type="button"
              onClick={() => openCreateModal('Reel')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              <span>Create First Social Post / Reel Task</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E8EE] text-[11px] font-semibold text-slate-500 bg-white">
                  <th className="py-3 pl-5 pr-2 w-10">Done</th>
                  <th className="py-3 px-3">Task (Post / Reel)</th>
                  <th className="py-3 px-3">Format &amp; Platform</th>
                  <th className="py-3 px-3">Assignee (Manager)</th>
                  <th className="py-3 px-3">Created By</th>
                  <th className="py-3 px-3">Due / Scheduled</th>
                  <th className="py-3 px-3">Stage</th>
                  <th className="py-3 pl-2 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE] text-xs">
                {visiblePosts.map((item) => {
                  const p = item.payload || {};
                  const fmt = resolveFormat(p);
                  const isPublished = item.status === 'Published';
                  const subtasks = Array.isArray(p.subtasks) ? p.subtasks : [];
                  const doneSubtasks = subtasks.filter((s) => s.done).length;
                  const isOverdue = Boolean(p.scheduledDate) && p.scheduledDate! < todayIso && !isPublished;

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-[#F5F1E8]/35 transition-colors ${
                        isPublished ? 'bg-slate-50/60' : ''
                      }`}
                    >
                      <td className="py-3 pl-5 pr-2 align-middle">
                        <button
                          type="button"
                          onClick={() => void handleTogglePublished(item)}
                          aria-label={isPublished ? `Mark ${item.title} unpublished` : `Mark ${item.title} published`}
                          className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${
                            isPublished
                              ? 'bg-[#176B68] border-[#176B68] text-white'
                              : 'border-slate-300 text-transparent hover:border-[#176B68] hover:text-[#176B68]'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </td>

                      <td className="py-3 px-3 max-w-xs">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="text-left group"
                        >
                          <div
                            className={`font-medium group-hover:text-[#176B68] transition-colors ${
                              isPublished ? 'line-through text-slate-400' : 'text-[#14263D]'
                            }`}
                          >
                            {item.title}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                            {p.campaignTag && <span>{p.campaignTag}</span>}
                            {subtasks.length > 0 && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-400">
                                <CheckSquare className="w-3 h-3" />
                                {doneSubtasks}/{subtasks.length}
                              </span>
                            )}
                            {item.isDemoData && <span className="text-amber-700 font-medium">Demo</span>}
                          </div>
                        </button>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-medium text-[#14263D]">
                          {fmt === 'Reel' ? (
                            <Film className="w-3.5 h-3.5 text-[#C6A66B]" />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5 text-[#176B68]" />
                          )}
                          <span>{fmt}</span>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-600 font-normal">{p.platform}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap font-medium text-[#14263D]">
                        {p.assignedTo || 'Unassigned'}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap text-slate-500">
                        {p.createdByName || p.assignedTo || 'Team'}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums">
                        <span className={isOverdue ? 'text-rose-700 font-semibold' : 'text-slate-600'}>
                          {formatUKDate(p.scheduledDate)}
                        </span>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          aria-label={`Stage for ${item.title}`}
                          value={item.status}
                          onChange={(e) => void handleStageChange(item, e.target.value)}
                          className={`text-xs border rounded px-2 py-1 font-medium ${
                            isPublished
                              ? 'border-[#176B68]/40 bg-[#176B68]/10 text-[#176B68]'
                              : 'border-[#E5E8EE] bg-[#F7F8FA] text-[#14263D]'
                          }`}
                        >
                          {SOCIAL_PIPELINE_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3 pl-2 pr-5 text-right whitespace-nowrap">
                        {isAdmin || (Boolean(firebaseUser?.uid) && item.ownerId === firebaseUser?.uid) ? (
                          <button
                            type="button"
                            onClick={() => void handleDeletePost(item)}
                            aria-label={`Delete ${item.title}`}
                            className="p-1.5 text-slate-400 hover:text-rose-700 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Assigned</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : (
        /* Asana Kanban Board View */
        <div className="p-5 grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
          {boardColumns.map((col) => {
            const colItems = visiblePosts.filter((p) => col.statuses.includes(p.status));
            return (
              <div key={col.label} className="bg-[#F7F8FA] border border-[#E5E8EE] rounded-lg p-3 min-h-[260px] flex flex-col">
                <div className="flex items-center justify-between mb-3 px-1">
                  <span className="text-xs font-semibold text-[#14263D]">{col.label}</span>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">{colItems.length}</span>
                </div>

                <div className="space-y-2.5 flex-1">
                  {colItems.map((item) => {
                    const p = item.payload || {};
                    const fmt = resolveFormat(p);
                    const subtasks = Array.isArray(p.subtasks) ? p.subtasks : [];
                    const doneSubtasks = subtasks.filter((s) => s.done).length;
                    const isPublished = item.status === 'Published';

                    return (
                      <div
                        key={item.id}
                        className="bg-white border border-[#E5E8EE] rounded-md p-3 hover:border-[#C6A66B] transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => void handleTogglePublished(item)}
                            title={isPublished ? 'Published' : 'Mark Published'}
                            className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              isPublished
                                ? 'bg-[#176B68] border-[#176B68] text-white'
                                : 'border-slate-300 text-transparent hover:border-[#176B68] hover:text-[#176B68]'
                            }`}
                          >
                            <Check className="w-2.5 h-2.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="text-xs font-semibold text-[#14263D] leading-snug">
                              {item.title}
                            </div>
                          </button>
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1 font-medium text-[#176B68]">
                            {fmt === 'Reel' ? <Film className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
                            {fmt} · {p.platform}
                          </span>
                          {subtasks.length > 0 && (
                            <span className="font-mono tabular-nums">
                              {doneSubtasks}/{subtasks.length}
                            </span>
                          )}
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-[#E5E8EE] flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-600 truncate">{p.assignedTo || 'Unassigned'}</span>
                          <span className="font-mono text-slate-500 tabular-nums shrink-0 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {formatUKDate(p.scheduledDate)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => openCreateModal('Reel', col.targetStatus)}
                  className="mt-3 w-full py-1.5 text-xs text-slate-500 hover:text-[#14263D] hover:bg-white rounded border border-transparent hover:border-[#E5E8EE] transition-colors inline-flex items-center justify-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add task</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Asana-Style Post / Reel Task Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingPost ? editingPost.title : `New ${form.contentFormat} Task`}
        subtitle="Track content creation, assign Social Media Manager, and manage subtasks like Asana"
        maxWidth="lg"
      >
        {formError && (
          <div className="mb-4 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {formError}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Post / Reel Task Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. 30s Magnesium Evening Routine Reel"
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Content Format</label>
              <select
                value={form.contentFormat}
                onChange={(e) => setForm({ ...form, contentFormat: e.target.value as SocialContentFormat })}
                className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
              >
                <option value="Post">Post</option>
                <option value="Reel">Reel / Short Video</option>
                <option value="Carousel">Carousel</option>
                <option value="Story">Story</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Platform</label>
              <select
                value={form.platform}
                onChange={(e) => setForm({ ...form, platform: e.target.value })}
                className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
              >
                {SOCIAL_PLATFORMS.map((pl) => (
                  <option key={pl} value={pl}>
                    {pl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-medium text-slate-700">Assigned Social / Marketing Manager</label>
                {profile?.fullName && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, assignedTo: profile.fullName })}
                    className="text-[11px] font-medium text-[#176B68] hover:underline"
                  >
                    Assign to Myself
                  </button>
                )}
              </div>
              <select
                value={form.assignedTo}
                onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
                className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md bg-white text-[#14263D]"
              >
                {teamMembers.map((m) => (
                  <option key={m.uid || m.name} value={m.name}>
                    {m.name} — {m.role} ({m.department})
                  </option>
                ))}
                {!teamMembers.some((m) => m.name === form.assignedTo) && form.assignedTo && (
                  <option value={form.assignedTo}>{form.assignedTo}</option>
                )}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Workflow Stage</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
              >
                {SOCIAL_PIPELINE_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Scheduled / Due Date</label>
              <input
                type="date"
                value={form.scheduledDate}
                onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
                className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md font-mono"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as 'Low' | 'Medium' | 'High' | 'Urgent' })}
                className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Campaign / Theme</label>
              <input
                value={form.campaignTag}
                onChange={(e) => setForm({ ...form, campaignTag: e.target.value })}
                placeholder="e.g. Q4 Hydration Launch"
                className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Draft / Live Post URL</label>
              <input
                value={form.deliverableUrl}
                onChange={(e) => setForm({ ...form, deliverableUrl: e.target.value })}
                placeholder="https://..."
                className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Creative Brief &amp; Caption</label>
            <textarea
              rows={2}
              value={form.caption}
              onChange={(e) => setForm({ ...form, caption: e.target.value })}
              placeholder="Hook, talking points, CTA, and UK compliance notes..."
              className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md"
            />
          </div>

          {/* Asana-Style Subtasks Checklist */}
          <div className="pt-3 border-t border-[#E5E8EE]">
            <div className="font-semibold text-[#14263D] mb-2">Subtasks Checklist</div>
            <div className="space-y-1.5 mb-2.5">
              {form.subtasks.map((st, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 bg-[#F7F8FA] px-2.5 py-1.5 rounded">
                  <label className="flex items-center gap-2 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      checked={st.done}
                      onChange={(e) => {
                        const next = form.subtasks.map((s, i) =>
                          i === idx ? { ...s, done: e.target.checked } : s
                        );
                        setForm({ ...form, subtasks: next });
                      }}
                      className="accent-[#176B68]"
                    />
                    <span className={st.done ? 'line-through text-slate-400' : 'text-[#14263D]'}>{st.label}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, subtasks: form.subtasks.filter((_, i) => i !== idx) })
                    }
                    className="text-slate-400 hover:text-rose-700"
                    aria-label="Remove subtask"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newSubtaskText}
                onChange={(e) => setNewSubtaskText(e.target.value)}
                placeholder="Add subtask (e.g. Record B-roll, Add captions)..."
                className="flex-1 px-3 py-1.5 border border-[#E5E8EE] rounded-md"
              />
              <button
                type="button"
                onClick={handleAddSubtask}
                className="px-3 py-1.5 bg-[#F5F1E8] border border-[#C6A66B]/40 rounded-md font-medium text-[#14263D]"
              >
                Add Subtask
              </button>
            </div>
          </div>

          {!editingPost && (
            <label className="flex items-center gap-2 pt-2 text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={form.syncToTasksBoard}
                onChange={(e) => setForm({ ...form, syncToTasksBoard: e.target.checked })}
                className="accent-[#14263D]"
              />
              <span>Also sync to Departmental Team &amp; Tasks Board (Social Media department)</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 border border-[#E5E8EE] rounded-md text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-[#14263D] text-white rounded-md font-medium disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingPost ? 'Update Social Task' : 'Create Social Task'}
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
