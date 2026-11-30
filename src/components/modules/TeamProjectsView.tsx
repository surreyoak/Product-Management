import React, { useMemo, useState } from 'react';
import { Calendar, CheckSquare, Plus, Trash2, UserPlus, Users } from 'lucide-react';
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
import { ModuleHeader } from '../ui/ModuleHeader';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

const TASK_STATUSES = ['To Do', 'In Progress', 'Under Review', 'Blocked', 'Completed', 'Cancelled'];

export function TeamTasksView() {
  const { records, usersList, createRecord, updateRecord, deleteRecord } = useWorkspace();
  const { profile, effectiveRole } = useAuth();

  const [viewMode, setViewMode] = useState<'kanban' | 'list' | 'projects' | 'employees'>('kanban');
  const [filterScope, setFilterScope] = useState<'all' | 'mine' | 'overdue'>('all');
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkspaceRecord<TaskPayload> | null>(null);
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [newComment, setNewComment] = useState('');

  const assigneeOptions = useMemo(() => {
    const names = new Set<string>();
    records.employees.forEach((e) => {
      if (e.title) names.add(e.title);
    });
    usersList.forEach((u) => {
      if (u.fullName) names.add(u.fullName);
    });
    if (profile?.fullName) names.add(profile.fullName);
    return Array.from(names);
  }, [records.employees, usersList, profile]);

  const [taskForm, setTaskForm] = useState<TaskPayload & { title: string; status: string }>({
    title: '',
    status: 'To Do',
    description: '',
    department: 'Product Research',
    assignedTo: profile?.fullName || 'Team Member',
    createdBy: profile?.fullName || 'Manager',
    projectId: 'inhire-uk-launch-2026-2027',
    priority: 'Medium',
    startDate: new Date().toISOString().slice(0, 10),
    deadline: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    estimatedHours: 4,
    actualHours: 0,
    checklist: [],
    comments: [],
    completionNotes: '',
  });

  const [empForm, setEmpForm] = useState({
    fullName: '',
    position: '',
    department: DEPARTMENTS[0],
    role: 'Employee',
    reportingManager: 'Business Manager',
  });

  const filteredTasks = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return records.tasks.filter((t) => {
      const p = t.payload as TaskPayload;
      if (deptFilter !== 'All' && p.department !== deptFilter) return false;
      if (filterScope === 'mine' && p.assignedTo !== profile?.fullName && p.assignedTo !== profile?.email) {
        return false;
      }
      if (filterScope === 'overdue' && (p.deadline >= today || t.status === 'Completed' || t.status === 'Cancelled')) {
        return false;
      }
      return true;
    });
  }, [records.tasks, deptFilter, filterScope, profile]);

  const openEditTask = (t: WorkspaceRecord<TaskPayload>) => {
    setEditingTask(t);
    setTaskForm({ ...t.payload, title: t.title, status: t.status });
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskForm.title.trim()) return;
    const { title, status, ...payload } = taskForm;
    if (editingTask) {
      await updateRecord('tasks', editingTask.id, {
        title: title.trim(),
        status,
        payload: payload as unknown as Record<string, unknown>,
      });
    } else {
      await createRecord('tasks', title.trim(), 'tasks', status, payload as unknown as Record<string, unknown>);
    }
    setTaskModalOpen(false);
  };

  const handleAddComment = () => {
    if (!newComment.trim()) return;
    setTaskForm((prev) => ({
      ...prev,
      comments: [
        ...(prev.comments || []),
        {
          author: profile?.fullName || profile?.email || 'Team Member',
          date: new Date().toISOString().slice(0, 10),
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
      joiningDate: new Date().toISOString().slice(0, 10),
      assignedProjects: ['INHIRE PRODUCTS – UK E-commerce Launch 2026–2027'],
      performanceScore: 95,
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
      nextMilestones.reduce((s, m) => s + Number(m.progressPct || 0), 0) / Math.max(1, nextMilestones.length)
    );
    await updateRecord('projects', proj.id, {
      payload: {
        ...proj.payload,
        milestones: nextMilestones,
        progressPct: avgProgress,
      },
    });
  };

  return (
    <div>
      <ModuleHeader
        title="Team, Departments & Launch Projects"
        description="Coordinate all 12 INHIRE departments across Kanban boards, task deadlines, employee rosters, and the 90-day UK Launch Programme."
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
            <button
              type="button"
              onClick={() => setEmpModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E5E8EE] bg-white rounded-md text-xs font-medium text-[#14263D] hover:bg-[#F7F8FA]"
            >
              <Users className="w-3.5 h-3.5" />
              Add Roster Entry
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setTaskModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              New Task
            </button>
          </>
        }
      />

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
                ['mine', 'My Tasks'],
                ['overdue', 'Overdue'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterScope(k)}
                className={`px-3 py-1.5 rounded text-xs font-medium ${
                  filterScope === k ? 'bg-[#176B68] text-white' : 'bg-white border border-[#E5E8EE] text-slate-600'
                }`}
              >
                {lbl}
              </button>
            ))}
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="text-xs border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-white"
            >
              <option value="All">All 12 Departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
          {TASK_STATUSES.slice(0, 5).map((colStatus) => {
            const colTasks = filteredTasks.filter((t) => t.status === colStatus);
            return (
              <div key={colStatus} className="bg-[#F7F8FA] border border-[#E5E8EE] rounded-lg p-3 min-h-[320px]">
                <div className="flex items-center justify-between mb-3 px-1">
                  <span className="text-xs font-semibold text-[#14263D]">{colStatus}</span>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">{colTasks.length}</span>
                </div>
                <div className="space-y-2.5">
                  {colTasks.map((t) => {
                    const p = t.payload as TaskPayload;
                    return (
                      <div
                        key={t.id}
                        onClick={() => openEditTask(t)}
                        className="bg-white border border-[#E5E8EE] rounded-md p-3 cursor-pointer hover:border-[#C6A66B] transition-colors"
                      >
                        <div className="text-xs font-semibold text-[#14263D]">{t.title}</div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {p.department} · {p.assignedTo}
                        </div>
                        <div className="mt-2 pt-2 border-t border-[#E5E8EE] flex items-center justify-between text-[11px]">
                          <span className="font-medium text-[#176B68]">{p.priority}</span>
                          <span className="font-mono text-slate-500 tabular-nums">{formatUKDate(p.deadline)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'list' && (
        <div className="bg-white border border-[#E5E8EE] rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F7F8FA] border-b border-[#E5E8EE] text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Task</th>
                <th className="px-4 py-3">Department &amp; Assignee</th>
                <th className="px-4 py-3">Deadline</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EE] text-sm">
              {filteredTasks.map((t) => {
                const p = t.payload as TaskPayload;
                return (
                  <tr key={t.id} onClick={() => openEditTask(t)} className="hover:bg-[#F5F1E8]/40 cursor-pointer">
                    <td className="px-4 py-3 font-medium text-[#14263D]">{t.title}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {p.department} · {p.assignedTo}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono tabular-nums">{formatUKDate(p.deadline)}</td>
                    <td className="px-4 py-3">
                      <StatusText status={t.status} isDemo={t.isDemoData} />
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => void deleteRecord('tasks', t.id)} className="p-1.5 text-slate-400 hover:text-rose-700">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
              const deptCount = records.employees.filter((e) => e.payload.department === dept).length;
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
                  <th className="px-4 py-3">Department &amp; Position</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Reporting To</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EE] text-sm">
                {records.employees.map((e) => (
                  <tr key={e.id} className="hover:bg-[#F7F8FA]">
                    <td className="px-4 py-3 font-medium text-[#14263D]">{e.title}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {e.payload.department} · {e.payload.position}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#176B68] font-medium">{e.payload.role}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{e.payload.reportingManager}</td>
                    <td className="px-4 py-3">
                      <StatusText status={e.status} isDemo={e.isDemoData} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Task Modal */}
      <Modal isOpen={taskModalOpen} onClose={() => setTaskModalOpen(false)} title={editingTask ? editingTask.title : 'Create Team Task'} maxWidth="lg">
        <form onSubmit={handleSaveTask} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Task Title *</label>
              <input required value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <select value={taskForm.department} onChange={(e) => setTaskForm({ ...taskForm, department: e.target.value as DepartmentName })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Employee</label>
              <input
                list="inhire-team-assignees"
                value={taskForm.assignedTo}
                onChange={(e) => setTaskForm({ ...taskForm, assignedTo: e.target.value })}
                placeholder="Select or type team member..."
                className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md"
              />
              <datalist id="inhire-team-assignees">
                {assigneeOptions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select value={taskForm.status} onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as TaskPayload['priority'] })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Deadline</label>
              <input type="date" value={taskForm.deadline} onChange={(e) => setTaskForm({ ...taskForm, deadline: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea rows={2} value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
          </div>

          {editingTask && (
            <div className="pt-3 border-t border-[#E5E8EE]">
              <div className="text-xs font-semibold text-[#14263D] mb-2">Task Discussion</div>
              <div className="flex gap-2 mb-2">
                <input value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder="Add comment or @mention..." className="flex-1 px-3 py-1.5 text-xs border border-[#E5E8EE] rounded-md" />
                <button type="button" onClick={handleAddComment} className="px-3 py-1.5 bg-[#F5F1E8] text-xs font-medium rounded-md border border-[#C6A66B]/40">
                  Post
                </button>
              </div>
              <div className="space-y-1.5 max-h-24 overflow-y-auto text-xs">
                {(taskForm.comments || []).map((c, idx) => (
                  <div key={idx} className="bg-[#F7F8FA] p-2 rounded">
                    <span className="font-semibold text-[#14263D]">{c.author}</span> · <span className="text-slate-400 font-mono">{c.date}</span>: {c.text}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E8EE]">
            <button type="button" onClick={() => setTaskModalOpen(false)} className="px-4 py-2 text-xs border border-[#E5E8EE] rounded-md">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs bg-[#14263D] text-white rounded-md">
              Save Task
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Employee Modal */}
      <Modal isOpen={empModalOpen} onClose={() => setEmpModalOpen(false)} title="Add Team Member" maxWidth="md">
        <form onSubmit={handleSaveEmployee} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input required value={empForm.fullName} onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Position</label>
            <input required value={empForm.position} onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
            <select value={empForm.department} onChange={(e) => setEmpForm({ ...empForm, department: e.target.value as DepartmentName })} className="w-full px-3 py-2 text-sm border border-[#E5E8EE] rounded-md">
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
