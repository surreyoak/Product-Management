import { DepartmentName, TaskPayload, UserProfile, WorkspaceRecord } from '../types/erp';

export interface TeamMemberOption {
  name: string;
  uid?: string;
  email?: string;
  role: string;
  department: DepartmentName | string;
  isCurrentUser?: boolean;
}

export function buildTeamRoster(
  usersList: UserProfile[],
  employees: WorkspaceRecord<Record<string, unknown>>[],
  currentProfile: UserProfile | null
): TeamMemberOption[] {
  const byKey = new Map<string, TeamMemberOption>();

  const upsert = (entry: TeamMemberOption) => {
    const cleanName = entry.name.trim();
    if (!cleanName) return;
    const key = entry.uid
      ? `uid:${entry.uid}`
      : entry.email
        ? `email:${entry.email.trim().toLowerCase()}`
        : `name:${cleanName.toLowerCase()}`;

    // Also merge if same email or same name already exists under another key
    let matchedKey = key;
    for (const [k, existing] of byKey.entries()) {
      if (
        (entry.uid && existing.uid === entry.uid) ||
        (entry.email && existing.email && entry.email.toLowerCase() === existing.email.toLowerCase()) ||
        existing.name.toLowerCase() === cleanName.toLowerCase()
      ) {
        matchedKey = k;
        break;
      }
    }

    const prev = byKey.get(matchedKey);
    byKey.set(matchedKey, {
      name: cleanName || prev?.name || '',
      uid: entry.uid || prev?.uid,
      email: entry.email || prev?.email,
      role: entry.role || prev?.role || 'Employee',
      department: entry.department || prev?.department || 'Management',
      isCurrentUser: Boolean(entry.isCurrentUser || prev?.isCurrentUser),
    });
  };

  for (const e of employees) {
    if (e.status === 'Suspended' || e.status === 'Inactive') continue;
    const p = (e.payload || {}) as Record<string, unknown>;
    upsert({
      name: String(p.fullName || e.title || ''),
      uid: typeof p.uid === 'string' ? p.uid : undefined,
      email: typeof p.email === 'string' ? p.email : undefined,
      role: String(p.role || p.position || 'Employee'),
      department: String(p.department || 'Management'),
      isCurrentUser:
        Boolean(currentProfile?.uid && p.uid === currentProfile.uid) ||
        Boolean(currentProfile?.fullName && e.title === currentProfile.fullName),
    });
  }

  for (const u of usersList) {
    if (u.status === 'Suspended') continue;
    upsert({
      name: u.fullName || u.email,
      uid: u.uid,
      email: u.email,
      role: u.role,
      department: u.department,
      isCurrentUser: currentProfile?.uid === u.uid,
    });
  }

  if (currentProfile) {
    upsert({
      name: currentProfile.fullName || currentProfile.email,
      uid: currentProfile.uid,
      email: currentProfile.email,
      role: currentProfile.role,
      department: currentProfile.department,
      isCurrentUser: true,
    });
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.isCurrentUser && !b.isCurrentUser) return -1;
    if (!a.isCurrentUser && b.isCurrentUser) return 1;
    return a.name.localeCompare(b.name);
  });
}

export function isTaskAssignedToUser(
  payload: Partial<TaskPayload>,
  profile: UserProfile | null
): boolean {
  if (!profile) return false;
  if (payload.assignedToUid && payload.assignedToUid === profile.uid) return true;
  const assignee = (payload.assignedTo || '').trim().toLowerCase();
  if (!assignee) return false;
  if (profile.fullName && assignee === profile.fullName.trim().toLowerCase()) return true;
  if (profile.email && assignee === profile.email.trim().toLowerCase()) return true;
  return false;
}

export function isTaskCreatedByUser(
  payload: Partial<TaskPayload>,
  recordOwnerId: string | undefined,
  profile: UserProfile | null
): boolean {
  if (!profile) return false;
  if (payload.createdByUid && payload.createdByUid === profile.uid) return true;
  if (recordOwnerId && recordOwnerId === profile.uid) return true;
  const creator = (payload.createdBy || '').trim().toLowerCase();
  if (profile.fullName && creator === profile.fullName.trim().toLowerCase()) return true;
  if (profile.email && creator === profile.email.trim().toLowerCase()) return true;
  return false;
}

export function isTaskAssignedToMember(
  payload: Partial<TaskPayload>,
  member: TeamMemberOption
): boolean {
  if (member.uid && payload.assignedToUid && payload.assignedToUid === member.uid) return true;
  const assignee = (payload.assignedTo || '').trim().toLowerCase();
  return (
    assignee === member.name.trim().toLowerCase() ||
    (Boolean(member.email) && assignee === member.email!.trim().toLowerCase())
  );
}
