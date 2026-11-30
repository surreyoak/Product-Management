import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { formatUKDate } from '../../lib/formatters';
import {
  buildTeamRoster,
  isTaskAssignedToUser,
} from '../../lib/teamRoster';
import {
  DEPARTMENTS,
  DailyStandupPayload,
  TaskPayload,
  WorkspaceRecord,
} from '../../types/erp';
import { StatusText } from '../ui/StatusText';

function toIsoDate(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function DailyStandupSection() {
  const {
    records,
    usersList,
    createRecord,
    updateRecord,
    deleteRecord,
    pushNotification,
  } = useWorkspace();
  const { profile, firebaseUser, effectiveRole } = useAuth();

  const todayIso = toIsoDate(0);
  const yesterdayIso = toIsoDate(-1);

  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [blockersOnly, setBlockersOnly] = useState<boolean>(false);
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [yesterdayText, setYesterdayText] = useState<string>('');
  const [todayFocusText, setTodayFocusText] = useState<string>('');
  const [blockersText, setBlockersText] = useState<string>('');
  const [alignmentStatus, setAlignmentStatus] = useState<'On Track' | 'At Risk' | 'Blocked'>('On Track');

  const isAdmin = effectiveRole === 'Super Admin' || effectiveRole === 'Business Manager';

  const teamRoster = useMemo(
    () => buildTeamRoster(usersList, records.employees, profile),
    [usersList, records.employees, profile]
  );

  // Standups for the selected date
  const dateStandups = useMemo(() => {
    return (records.daily_standups as WorkspaceRecord<DailyStandupPayload>[])
      .filter((item) => item.payload?.standupDate === selectedDate)
      .sort((a, b) => {
        const aIsMe = a.payload?.authorUid === firebaseUser?.uid;
        const bIsMe = b.payload?.authorUid === firebaseUser?.uid;
        if (aIsMe && !bIsMe) return -1;
        if (!aIsMe && bIsMe) return 1;
        return (a.payload?.authorName || '').localeCompare(b.payload?.authorName || '');
      });
  }, [records.daily_standups, selectedDate, firebaseUser]);

  // Signed-in user's standup for the selected date (if already logged)
  const myStandupForDate = useMemo(() => {
    if (!profile && !firebaseUser) return null;
    return (
      dateStandups.find(
        (s) =>
          (firebaseUser?.uid && s.payload?.authorUid === firebaseUser.uid) ||
          (profile?.fullName &&
            (s.payload?.authorName || '').trim().toLowerCase() === profile.fullName.trim().toLowerCase())
      ) || null
    );
  }, [dateStandups, profile, firebaseUser]);

  // Filtered feed
  const visibleStandups = useMemo(() => {
    return dateStandups.filter((s) => {
      const p = s.payload;
      if (deptFilter !== 'All' && p?.department !== deptFilter) return false;
      if (blockersOnly && p?.alignmentStatus === 'On Track' && !p?.blockers?.trim()) return false;
      return true;
    });
  }, [dateStandups, deptFilter, blockersOnly]);

  // Coverage per team member for selectedDate
  const participation = useMemo(() => {
    return teamRoster.map((member) => {
      const entry = dateStandups.find(
        (s) =>
          (member.uid && s.payload?.authorUid === member.uid) ||
          (s.payload?.authorName || '').trim().toLowerCase() === member.name.trim().toLowerCase()
      );
      return { member, entry };
    });
  }, [teamRoster, dateStandups]);

  const checkedInCount = participation.filter((x) => Boolean(x.entry)).length;
  const blockerCount = dateStandups.filter(
    (s) => s.payload?.alignmentStatus !== 'On Track' || Boolean(s.payload?.blockers?.trim())
  ).length;

  // Quick-insert task suggestions for the logged-in user
  const myTaskSuggestions = useMemo(() => {
    const myTasks = records.tasks.filter((t) => isTaskAssignedToUser(t.payload as TaskPayload, profile));
    const yesterdaySuggestions = myTasks
      .filter((t) => t.status === 'Completed' || t.status === 'Under Review' || t.status === 'In Progress')
      .slice(0, 4)
      .map((t) => t.title);
    const todaySuggestions = myTasks
      .filter((t) => t.status === 'To Do' || t.status === 'In Progress' || t.status === 'Under Review')
      .slice(0, 4)
      .map((t) => t.title);

    const mySocial = records.social_posts
      .filter(
        (p) =>
          profile?.fullName &&
          String(p.payload?.assignedTo || '').trim().toLowerCase() === profile.fullName.trim().toLowerCase()
      )
      .slice(0, 2)
      .map((p) => `${p.payload?.contentFormat || 'Post'}: ${p.title}`);

    return {
      yesterday: yesterdaySuggestions,
      today: [...todaySuggestions, ...mySocial].slice(0, 5),
    };
  }, [records.tasks, records.social_posts, profile]);

  const openComposer = (existing?: WorkspaceRecord<DailyStandupPayload> | null) => {
    const target = existing ?? myStandupForDate;
    setFormError(null);
    if (target) {
      setEditingId(target.id);
      setYesterdayText(target.payload?.yesterday || '');
      setTodayFocusText(target.payload?.todayFocus || '');
      setBlockersText(target.payload?.blockers || '');
      setAlignmentStatus(target.payload?.alignmentStatus || 'On Track');
    } else {
      setEditingId(null);
      setYesterdayText('');
      setTodayFocusText('');
      setBlockersText('');
      setAlignmentStatus('On Track');
    }
    setComposerOpen(true);
  };

  const appendChip = (field: 'yesterday' | 'today', text: string) => {
    const bullet = `• ${text}`;
    if (field === 'yesterday') {
      setYesterdayText((prev) => (prev.trim() ? `${prev.trim()}\n${bullet}` : bullet));
    } else {
      setTodayFocusText((prev) => (prev.trim() ? `${prev.trim()}\n${bullet}` : bullet));
    }
  };

  const handleSaveStandup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!yesterdayText.trim() || !todayFocusText.trim()) {
      setFormError('Please enter both what you worked on yesterday and your focus for today.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const authorName = profile?.fullName || profile?.email || 'Team Member';
      const authorDept = profile?.department || 'Management';
      const authorRole = profile?.role || effectiveRole;

      const payload: DailyStandupPayload = {
        standupDate: selectedDate,
        authorUid: firebaseUser?.uid || profile?.uid || '',
        authorName: authorName.slice(0, 120),
        authorRole,
        department: authorDept,
        yesterday: yesterdayText.trim().slice(0, 1500),
        todayFocus: todayFocusText.trim().slice(0, 1500),
        blockers: blockersText.trim().slice(0, 600),
        alignmentStatus,
      };

      const title = `${authorName} — ${formatUKDate(selectedDate)}`.slice(0, 240);

      if (editingId) {
        await updateRecord('daily_standups', editingId, {
          title,
          status: alignmentStatus,
          payload: payload as unknown as Record<string, unknown>,
        });
      } else {
        await createRecord(
          'daily_standups',
          title,
          'dashboard',
          alignmentStatus,
          payload as unknown as Record<string, unknown>,
          false
        );
      }

      if (alignmentStatus !== 'On Track' || blockersText.trim()) {
        await pushNotification({
          title: `Standup ${alignmentStatus}: ${authorName}`,
          message:
            blockersText.trim() ||
            `${authorName} (${authorDept}) flagged ${alignmentStatus} during Daily Standup for ${formatUKDate(selectedDate)}.`,
          type: 'Daily Standup',
          department: authorDept,
          linkModule: 'dashboard',
        });
      }

      setComposerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save standup update.');
    } finally {
      setSaving(false);
    }
  };

  const canDelete = (entry: WorkspaceRecord<DailyStandupPayload>) =>
    isAdmin || (Boolean(firebaseUser?.uid) && entry.ownerId === firebaseUser?.uid);

  const canEdit = (entry: WorkspaceRecord<DailyStandupPayload>) => {
    const uid = firebaseUser?.uid;
    return Boolean(uid) && (entry.ownerId === uid || entry.payload?.authorUid === uid);
  };

  return (
    <section id="daily-standup" className="bg-white border border-[#E5E8EE] rounded-lg overflow-hidden">
      {/* Section Header */}
      <div className="p-5 border-b border-[#E5E8EE] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#176B68]">
            <span>Business Alignment</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono tabular-nums text-slate-600">{formatUKDate(selectedDate)}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono tabular-nums text-slate-600">
              {checkedInCount}/{teamRoster.length} checked in
            </span>
            {blockerCount > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono tabular-nums text-amber-700">
                  {blockerCount} {blockerCount === 1 ? 'blocker / risk' : 'blockers / risks'}
                </span>
              </>
            )}
          </div>
          <h2 className="text-base font-semibold text-[#14263D] mt-0.5">
            Daily Standup &amp; Team Alignment
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Log what you completed yesterday, your top focus for today, and any blockers so every department stays aligned.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex p-0.5 bg-[#F7F8FA] border border-[#E5E8EE] rounded-md text-xs">
            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className={`px-2.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap ${
                selectedDate === todayIso
                  ? 'bg-white text-[#14263D] shadow-xs'
                  : 'text-slate-600 hover:text-[#14263D]'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(yesterdayIso)}
              className={`px-2.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap ${
                selectedDate === yesterdayIso
                  ? 'bg-white text-[#14263D] shadow-xs'
                  : 'text-slate-600 hover:text-[#14263D]'
              }`}
            >
              Yesterday
            </button>
          </div>

          <div className="inline-flex items-center gap-1.5 border border-[#E5E8EE] rounded-md px-2.5 py-1.5 bg-white">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="date"
              aria-label="Select standup date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="text-xs font-mono text-[#14263D] bg-transparent focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => (composerOpen ? setComposerOpen(false) : openComposer())}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757] whitespace-nowrap"
          >
            {myStandupForDate ? (
              <>
                <Edit3 className="w-3.5 h-3.5 text-[#C6A66B]" />
                <span>{composerOpen ? 'Close Standup Form' : 'Update My Standup'}</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
                <span>{composerOpen ? 'Close Standup Form' : 'Log My Standup'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Team Participation & Filter Strip */}
      <div className="bg-[#F7F8FA] border-b border-[#E5E8EE] px-5 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#14263D] mr-1">
            <Users className="w-3.5 h-3.5 text-[#176B68]" />
            <span>Team Check-Ins:</span>
          </span>
          {participation.map(({ member, entry }) => (
            <button
              key={member.uid || member.name}
              type="button"
              onClick={() => {
                if (entry) {
                  setDeptFilter(String(entry.payload?.department || 'All'));
                } else if (member.isCurrentUser) {
                  openComposer(null);
                }
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] transition-colors ${
                entry
                  ? 'bg-white border-[#176B68]/35 text-[#14263D]'
                  : 'bg-white/60 border-[#E5E8EE] text-slate-500 hover:text-[#14263D]'
              }`}
            >
              {entry ? (
                <Check className="w-3 h-3 text-[#176B68]" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-slate-300" aria-hidden="true" />
              )}
              <span className="font-medium">{member.name}</span>
              <span className="text-slate-400">({member.role})</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Filter standups by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="text-xs border border-[#E5E8EE] rounded px-2.5 py-1 bg-white text-[#14263D]"
          >
            <option value="All">All Departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setBlockersOnly((v) => !v)}
            className={`px-2.5 py-1 rounded border text-xs font-medium transition-colors whitespace-nowrap ${
              blockersOnly
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-white border-[#E5E8EE] text-slate-600 hover:text-[#14263D]'
            }`}
          >
            {blockersOnly ? 'Showing Blockers / Risks' : 'Blockers Only'}
          </button>
        </div>
      </div>

      {/* Quick Check-In Prompt Banner (if user hasn't logged today and composer isn't open) */}
      {!myStandupForDate && !composerOpen && selectedDate === todayIso && (
        <div className="px-5 py-3.5 bg-[#F5F1E8]/70 border-b border-[#C6A66B]/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[#14263D]">
            <ClipboardList className="w-4 h-4 text-[#176B68] shrink-0" />
            <span>
              <strong>{profile?.fullName || 'Team Member'}</strong>, share your 30-second update for today ({formatUKDate(todayIso)}) so leadership and teammates stay aligned.
            </span>
          </div>
          <button
            type="button"
            onClick={() => openComposer(null)}
            className="px-3 py-1.5 bg-[#14263D] text-white rounded text-xs font-medium hover:bg-[#1e3757] whitespace-nowrap"
          >
            Write Today&apos;s Update
          </button>
        </div>
      )}

      {/* Inline Quick Standup Composer */}
      {composerOpen && (
        <form onSubmit={handleSaveStandup} className="p-5 bg-[#F5F1E8]/45 border-b border-[#E5E8EE] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#14263D]">
              {editingId ? 'Update Your Daily Standup' : 'Log Daily Standup'} ·{' '}
              <span className="font-normal text-slate-600">
                {profile?.fullName || profile?.email} ({profile?.role || effectiveRole} · {profile?.department || 'Management'})
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">Status:</span>
              {(['On Track', 'At Risk', 'Blocked'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setAlignmentStatus(st)}
                  className={`px-2.5 py-1 rounded border text-xs font-medium transition-colors ${
                    alignmentStatus === st
                      ? st === 'Blocked'
                        ? 'bg-rose-700 text-white border-rose-700'
                        : st === 'At Risk'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-[#176B68] text-white border-[#176B68]'
                      : 'bg-white text-slate-600 border-[#E5E8EE]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <label className="block font-semibold text-[#14263D]">
                1. What did you work on yesterday? *
              </label>
              <textarea
                required
                rows={3}
                value={yesterdayText}
                onChange={(e) => setYesterdayText(e.target.value)}
                placeholder="e.g. Finalised Amazon UK Q4 PPC bids, reviewed Magnesium Reel rough cut..."
                className="w-full px-3 py-2 text-xs border border-[#E5E8EE] rounded-md bg-white focus:outline-none focus:border-[#14263D]"
              />
              {myTaskSuggestions.yesterday.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Insert task:</span>
                  {myTaskSuggestions.yesterday.map((title) => (
                    <button
                      key={title}
                      type="button"
                      onClick={() => appendChip('yesterday', title)}
                      className="px-2 py-0.5 bg-white border border-[#E5E8EE] rounded text-[11px] text-[#14263D] hover:border-[#176B68] truncate max-w-[220px]"
                    >
                      + {title}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="block font-semibold text-[#14263D]">
                2. What do you plan to focus on today? *
              </label>
              <textarea
                required
                rows={3}
                value={todayFocusText}
                onChange={(e) => setTodayFocusText(e.target.value)}
                placeholder="e.g. Publish 2 TikTok reels, send supplier carton quotes for approval..."
                className="w-full px-3 py-2 text-xs border border-[#E5E8EE] rounded-md bg-white focus:outline-none focus:border-[#14263D]"
              />
              {myTaskSuggestions.today.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Insert task:</span>
                  {myTaskSuggestions.today.map((title) => (
                    <button
                      key={title}
                      type="button"
                      onClick={() => appendChip('today', title)}
                      className="px-2 py-0.5 bg-white border border-[#E5E8EE] rounded text-[11px] text-[#14263D] hover:border-[#176B68] truncate max-w-[220px]"
                    >
                      + {title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-xs">
            <div className="flex-1">
              <label className="block font-semibold text-[#14263D] mb-1">
                3. Blockers or cross-team alignment needed (optional)
              </label>
              <input
                value={blockersText}
                onChange={(e) => setBlockersText(e.target.value)}
                placeholder="e.g. Waiting on UK compliance sign-off for Multivitamin label copy"
                className="w-full px-3 py-2 border border-[#E5E8EE] rounded-md bg-white focus:outline-none focus:border-[#14263D]"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-3.5 py-2 border border-[#E5E8EE] bg-white rounded-md text-slate-600 hover:text-[#14263D]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14263D] text-white rounded-md font-medium hover:bg-[#1e3757] disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#C6A66B]" />
                <span>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Post Standup'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Team Standups Grid */}
      <div className="p-5">
        {visibleStandups.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-xs text-slate-500">
              No standup updates logged for {formatUKDate(selectedDate)}
              {deptFilter !== 'All' ? ` in ${deptFilter}` : ''}.
            </p>
            <button
              type="button"
              onClick={() => openComposer(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#14263D] text-white rounded-md text-xs font-medium hover:bg-[#1e3757]"
            >
              <Plus className="w-3.5 h-3.5 text-[#C6A66B]" />
              <span>Log First Standup for {formatUKDate(selectedDate)}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {visibleStandups.map((item) => {
              const p = item.payload;
              const hasBlocker = p.alignmentStatus !== 'On Track' || Boolean(p.blockers?.trim());
              return (
                <article
                  key={item.id}
                  className="bg-[#F7F8FA]/60 border border-[#E5E8EE] rounded-lg p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#E5E8EE]">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#14263D] truncate">
                          {p.authorName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {p.authorRole} · {p.department}
                        </div>
                      </div>
                      <StatusText status={p.alignmentStatus || item.status} />
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-0.5">
                          Yesterday
                        </div>
                        <p className="text-[#14263D] whitespace-pre-line leading-relaxed">
                          {p.yesterday}
                        </p>
                      </div>

                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#176B68] mb-0.5">
                          Today&apos;s Focus
                        </div>
                        <p className="text-[#14263D] whitespace-pre-line leading-relaxed">
                          {p.todayFocus}
                        </p>
                      </div>

                      {hasBlocker && (
                        <div className="p-2.5 rounded bg-amber-50/80 border border-amber-200/80 text-amber-900">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold mb-0.5">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Blocker / Alignment Needed</span>
                          </div>
                          <p className="whitespace-pre-line leading-relaxed">
                            {p.blockers?.trim() || `Flagged as ${p.alignmentStatus}`}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[#E5E8EE] flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-mono tabular-nums">{formatUKDate(p.standupDate)}</span>
                    <div className="flex items-center gap-2">
                      {canEdit(item) && (
                        <button
                          type="button"
                          onClick={() => openComposer(item)}
                          className="inline-flex items-center gap-1 text-[#176B68] font-medium hover:underline"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}
                      {canDelete(item) && (
                        <button
                          type="button"
                          onClick={() => void deleteRecord('daily_standups', item.id)}
                          aria-label={`Delete standup by ${p.authorName}`}
                          className="text-slate-400 hover:text-rose-700"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
