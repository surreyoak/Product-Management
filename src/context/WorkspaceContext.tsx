import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  signOut as firebaseSignOut,
  setPersistence,
  inMemoryPersistence,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ApprovalRecord,
  CustomerRecord,
  DepartmentName,
  NotificationRecord,
  UserProfile,
  UserRole,
  WorkspaceRecord,
  isBootstrapAdminEmail,
} from '../types/erp';
import { purgeDemoData, seedDemoOperationalData, seedInhireBaseline } from '../lib/seedData';
import { useAuth } from './AuthContext';

export type WorkspaceCollection =
  | 'employees'
  | 'product_research'
  | 'competitors'
  | 'suppliers'
  | 'quotations'
  | 'product_development'
  | 'packaging_projects'
  | 'amazon_listings'
  | 'orders'
  | 'inventory'
  | 'purchase_orders'
  | 'marketing_campaigns'
  | 'social_posts'
  | 'influencers'
  | 'financial_transactions'
  | 'projects'
  | 'tasks'
  | 'documents'
  | 'compliance_records'
  | 'integrations'
  | 'automations'
  | 'website_pages'
  | 'ai_logs'
  | 'daily_standups';

const WORKSPACE_COLLECTIONS: WorkspaceCollection[] = [
  'employees',
  'product_research',
  'competitors',
  'suppliers',
  'quotations',
  'product_development',
  'packaging_projects',
  'amazon_listings',
  'orders',
  'inventory',
  'purchase_orders',
  'marketing_campaigns',
  'social_posts',
  'influencers',
  'financial_transactions',
  'projects',
  'tasks',
  'documents',
  'compliance_records',
  'integrations',
  'automations',
  'website_pages',
  'ai_logs',
  'daily_standups',
];

interface WorkspaceContextValue {
  records: Record<WorkspaceCollection, WorkspaceRecord<any>[]>;
  customers: CustomerRecord[];
  approvals: ApprovalRecord[];
  notifications: NotificationRecord[];
  usersList: UserProfile[];
  isLoading: boolean;
  isSeeding: boolean;
  hasDemoData: boolean;
  lastSyncAt: string;
  createRecord: (
    col: WorkspaceCollection,
    title: string,
    module: string,
    status: string,
    payload: Record<string, unknown>,
    isDemoData?: boolean
  ) => Promise<string>;
  updateRecord: (
    col: WorkspaceCollection,
    id: string,
    updates: { title?: string; status?: string; payload?: Record<string, unknown> }
  ) => Promise<void>;
  deleteRecord: (col: WorkspaceCollection, id: string) => Promise<void>;
  createCustomer: (customer: Omit<CustomerRecord, 'id' | 'workspaceId' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateCustomer: (id: string, updates: Partial<CustomerRecord>) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  submitApproval: (input: {
    title: string;
    entityType: string;
    entityId: string;
    department: string;
    previousStatus: string;
    requestedStatus: string;
  }) => Promise<void>;
  decideApproval: (
    approvalId: string,
    decision: 'Approved' | 'Rejected',
    decisionNote: string
  ) => Promise<void>;
  pushNotification: (input: {
    title: string;
    message: string;
    type: string;
    department: string;
    linkModule?: string;
  }) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  updateUserRole: (uid: string, role: UserRole, department?: string) => Promise<void>;
  updateUserStatus: (uid: string, status: 'Active' | 'Suspended') => Promise<void>;
  createTeamMemberAccount: (input: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    department: DepartmentName;
    position?: string;
    reportingManager?: string;
    addToEmployeeRoster?: boolean;
  }) => Promise<{ uid: string; email: string; verificationSent: boolean }>;
  handleLoadDemoData: () => Promise<void>;
  handlePurgeDemoData: () => Promise<number>;
}

const emptyRecords = (): Record<WorkspaceCollection, WorkspaceRecord<any>[]> => ({
  employees: [],
  product_research: [],
  competitors: [],
  suppliers: [],
  quotations: [],
  product_development: [],
  packaging_projects: [],
  amazon_listings: [],
  orders: [],
  inventory: [],
  purchase_orders: [],
  marketing_campaigns: [],
  social_posts: [],
  influencers: [],
  financial_transactions: [],
  projects: [],
  tasks: [],
  documents: [],
  compliance_records: [],
  integrations: [],
  automations: [],
  website_pages: [],
  ai_logs: [],
  daily_standups: [],
});

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile } = useAuth();
  const [records, setRecords] = useState<Record<WorkspaceCollection, WorkspaceRecord<any>[]>>(emptyRecords);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string>(new Date().toISOString());
  const seededRef = useRef(false);

  // Automatic initial workspace bootstrap (non-demo INHIRE UK baseline)
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !profile || seededRef.current) return;
    seededRef.current = true;
    setIsSeeding(true);
    seedInhireBaseline(firebaseUser.uid)
      .catch((err) => console.error('Initial baseline seed error:', err))
      .finally(() => setIsSeeding(false));
  }, [firebaseUser, profile]);

  // Real-time Firestore listeners (all queries explicitly enforce workspaceId or ownerId)
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !profile) {
      setRecords(emptyRecords());
      setCustomers([]);
      setApprovals([]);
      setNotifications([]);
      setUsersList([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const unsubs: Array<() => void> = [];

    for (const colName of WORKSPACE_COLLECTIONS) {
      const q = query(collection(db, colName), where('workspaceId', '==', 'inhire-uk'));
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as WorkspaceRecord<any>));
          setRecords((prev) => ({ ...prev, [colName]: items }));
          setLastSyncAt(new Date().toISOString());
          setIsLoading(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, colName)
      );
      unsubs.push(unsub);
    }

    // Approvals
    unsubs.push(
      onSnapshot(
        query(collection(db, 'approvals'), where('workspaceId', '==', 'inhire-uk')),
        (snap) => {
          setApprovals(snap.docs.map((d) => ({ id: d.id, ...d.data() } as ApprovalRecord)));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'approvals')
      )
    );

    // Notifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('workspaceId', '==', 'inhire-uk')),
        (snap) => {
          setNotifications(snap.docs.map((d) => ({ id: d.id, ...d.data() } as NotificationRecord)));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    // PII Customers: Super Admin sees all, others filter by ownerId per Firestore Rules
    const custQuery =
      profile.role === 'Super Admin' && isBootstrapAdminEmail(profile.email)
        ? query(collection(db, 'customers'), where('workspaceId', '==', 'inhire-uk'))
        : query(collection(db, 'customers'), where('ownerId', '==', firebaseUser.uid));

    unsubs.push(
      onSnapshot(
        custQuery,
        (snap) => {
          setCustomers(snap.docs.map((d) => ({ id: d.id, ...d.data() } as CustomerRecord)));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
      )
    );

    // Users list (bootstrap admin lists all; non-admin lists own profile)
    const usersQuery =
      isBootstrapAdminEmail(profile.email)
        ? query(collection(db, 'users'))
        : query(collection(db, 'users'), where('uid', '==', firebaseUser.uid));

    unsubs.push(
      onSnapshot(
        usersQuery,
        (snap) => {
          setUsersList(snap.docs.map((d) => d.data() as UserProfile));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, profile]);

  const createRecord = useCallback(
    async (
      col: WorkspaceCollection,
      title: string,
      module: string,
      status: string,
      payload: Record<string, unknown>,
      isDemoData = false
    ) => {
      if (!firebaseUser) throw new Error('Sign in required');
      try {
        const ref = await addDoc(collection(db, col), {
          workspaceId: 'inhire-uk',
          ownerId: firebaseUser.uid,
          title: title.slice(0, 240),
          module: module.slice(0, 64),
          status: status.slice(0, 64),
          isDemoData,
          payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return ref.id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, col);
      }
    },
    [firebaseUser]
  );

  const updateRecord = useCallback(
    async (
      col: WorkspaceCollection,
      id: string,
      updates: { title?: string; status?: string; payload?: Record<string, unknown> }
    ) => {
      if (!firebaseUser) throw new Error('Sign in required');
      try {
        const payloadToSave: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (updates.title !== undefined) payloadToSave.title = updates.title.slice(0, 240);
        if (updates.status !== undefined) payloadToSave.status = updates.status.slice(0, 64);
        if (updates.payload !== undefined) payloadToSave.payload = updates.payload;
        await updateDoc(doc(db, col, id), payloadToSave);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `${col}/${id}`);
      }
    },
    [firebaseUser]
  );

  const deleteRecord = useCallback(
    async (col: WorkspaceCollection, id: string) => {
      if (!firebaseUser) throw new Error('Sign in required');
      try {
        await deleteDoc(doc(db, col, id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `${col}/${id}`);
      }
    },
    [firebaseUser]
  );

  const createCustomer = useCallback(
    async (customer: Omit<CustomerRecord, 'id' | 'workspaceId' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      if (!firebaseUser) throw new Error('Sign in required');
      try {
        await addDoc(collection(db, 'customers'), {
          ...customer,
          workspaceId: 'inhire-uk',
          ownerId: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'customers');
      }
    },
    [firebaseUser]
  );

  const updateCustomer = useCallback(
    async (id: string, updates: Partial<CustomerRecord>) => {
      if (!firebaseUser) throw new Error('Sign in required');
      try {
        const clean: Record<string, unknown> = { ...updates, updatedAt: serverTimestamp() };
        delete clean.id;
        delete clean.ownerId;
        delete clean.createdAt;
        delete clean.workspaceId;
        await updateDoc(doc(db, 'customers', id), clean);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `customers/${id}`);
      }
    },
    [firebaseUser]
  );

  const deleteCustomer = useCallback(
    async (id: string) => {
      if (!firebaseUser) throw new Error('Sign in required');
      try {
        await deleteDoc(doc(db, 'customers', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `customers/${id}`);
      }
    },
    [firebaseUser]
  );

  const pushNotification = useCallback(
    async (input: { title: string; message: string; type: string; department: string; linkModule?: string }) => {
      if (!firebaseUser) return;
      try {
        await addDoc(collection(db, 'notifications'), {
          workspaceId: 'inhire-uk',
          ownerId: firebaseUser.uid,
          title: input.title.slice(0, 180),
          message: input.message.slice(0, 500),
          type: input.type.slice(0, 64),
          department: input.department.slice(0, 80),
          isRead: false,
          linkModule: input.linkModule || 'dashboard',
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'notifications');
      }
    },
    [firebaseUser]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { isRead: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
    }
  }, []);

  const submitApproval = useCallback(
    async (input: {
      title: string;
      entityType: string;
      entityId: string;
      department: string;
      previousStatus: string;
      requestedStatus: string;
    }) => {
      if (!firebaseUser || !profile) throw new Error('Sign in required');
      try {
        await addDoc(collection(db, 'approvals'), {
          workspaceId: 'inhire-uk',
          ownerId: firebaseUser.uid,
          title: input.title.slice(0, 200),
          entityType: input.entityType.slice(0, 64),
          entityId: input.entityId.slice(0, 128),
          department: input.department.slice(0, 80),
          requestedBy: profile.fullName || profile.email,
          previousStatus: input.previousStatus.slice(0, 64),
          requestedStatus: input.requestedStatus.slice(0, 64),
          currentStatus: 'Pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await pushNotification({
          title: `Approval Requested: ${input.title}`,
          message: `${profile.fullName} requested status change from ${input.previousStatus} to ${input.requestedStatus}.`,
          type: 'Approval',
          department: input.department,
          linkModule: 'approvals',
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'approvals');
      }
    },
    [firebaseUser, profile, pushNotification]
  );

  const decideApproval = useCallback(
    async (approvalId: string, decision: 'Approved' | 'Rejected', decisionNote: string) => {
      if (!firebaseUser || !profile) throw new Error('Sign in required');
      try {
        await updateDoc(doc(db, 'approvals', approvalId), {
          currentStatus: decision,
          decisionNote: decisionNote.slice(0, 500),
          decidedBy: `${profile.fullName} (${profile.email})`,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `approvals/${approvalId}`);
      }
    },
    [firebaseUser, profile]
  );

  const updateUserRole = useCallback(
    async (uid: string, role: UserRole, department?: string) => {
      if (!firebaseUser || !profile) throw new Error('Sign in required');
      try {
        const batch = writeBatch(db);
        const userUpdate: Record<string, unknown> = {
          role,
          updatedAt: serverTimestamp(),
        };
        if (department) userUpdate.department = department;
        batch.update(doc(db, 'users', uid), userUpdate);

        const targetUser = usersList.find((u) => u.uid === uid);
        if (role === 'Super Admin' || role === 'Business Manager') {
          batch.set(doc(db, 'admins', uid), {
            uid,
            email: targetUser?.email || '',
            grantedBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
        } else {
          batch.delete(doc(db, 'admins', uid));
        }

        const empDoc = records.employees.find(
          (e) =>
            e.id === `emp_${uid}` ||
            e.payload?.uid === uid ||
            (targetUser?.email && String(e.payload?.email || '').toLowerCase() === targetUser.email.toLowerCase())
        );
        const nextDept = department || targetUser?.department || 'Management';
        if (empDoc) {
          batch.update(doc(db, 'employees', empDoc.id), {
            payload: {
              ...empDoc.payload,
              uid,
              role,
              department: nextDept,
              position: targetUser?.position || role,
            },
            updatedAt: serverTimestamp(),
          });
        } else if (targetUser) {
          batch.set(doc(db, 'employees', `emp_${uid}`), {
            workspaceId: 'inhire-uk',
            ownerId: firebaseUser.uid,
            title: targetUser.fullName || targetUser.email,
            module: 'employees',
            status: targetUser.status || 'Active',
            isDemoData: false,
            payload: {
              uid,
              email: targetUser.email,
              fullName: targetUser.fullName || targetUser.email,
              position: targetUser.position || role,
              department: nextDept,
              role,
              reportingManager: profile.fullName || 'Super Admin',
              joiningDate: new Date().toISOString().slice(0, 10),
              assignedProjects: ['INHIRE PRODUCTS – UK E-commerce Launch 2026–2027'],
              performanceScore: 100,
            },
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [firebaseUser, profile, usersList, records.employees]
  );

  const updateUserStatus = useCallback(
    async (uid: string, status: 'Active' | 'Suspended') => {
      if (!firebaseUser || !profile) throw new Error('Sign in required');
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', uid), {
          status,
          updatedAt: serverTimestamp(),
        });
        const targetUser = usersList.find((u) => u.uid === uid);
        const empDoc = records.employees.find(
          (e) =>
            e.id === `emp_${uid}` ||
            e.payload?.uid === uid ||
            (targetUser?.email && String(e.payload?.email || '').toLowerCase() === targetUser.email.toLowerCase())
        );
        if (empDoc) {
          batch.update(doc(db, 'employees', empDoc.id), {
            status,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [firebaseUser, profile, usersList, records.employees]
  );

  const createTeamMemberAccount = useCallback(
    async (input: {
      fullName: string;
      email: string;
      password: string;
      role: UserRole;
      department: DepartmentName;
      position?: string;
      reportingManager?: string;
      addToEmployeeRoster?: boolean;
    }) => {
      if (!firebaseUser || !profile || profile.role !== 'Super Admin') {
        throw new Error('Only a Super Admin can create team member accounts.');
      }

      const cleanEmail = input.email.trim().toLowerCase();
      const cleanName = input.fullName.trim();
      const cleanPosition = (input.position || input.role).trim();
      const secondaryApp = initializeApp(firebaseConfig, `team-provisioner-${Date.now()}`);
      const secondaryAuth = getAuth(secondaryApp);

      let newUid = '';
      let verificationSent = false;

      try {
        await setPersistence(secondaryAuth, inMemoryPersistence);
        const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, input.password);
        newUid = cred.user.uid;
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        try {
          await sendEmailVerification(cred.user);
          verificationSent = true;
        } catch (verifyErr) {
          console.warn('Verification email could not be sent automatically:', verifyErr);
        }
      } catch (authErr) {
        const code =
          typeof authErr === 'object' && authErr !== null && 'code' in authErr
            ? String((authErr as { code: unknown }).code)
            : '';
        if (code === 'auth/operation-not-allowed') {
          throw new Error(
            'Email/Password authentication is not yet enabled in Firebase Console (Authentication > Sign-in method). Enable it first to create team accounts.'
          );
        }
        if (code === 'auth/email-already-in-use') {
          throw new Error(
            `An account for ${cleanEmail} already exists in Firebase Auth. If they already signed in, update their role in the table below.`
          );
        }
        if (code === 'auth/weak-password') {
          throw new Error('Temporary password must be at least 6 characters (8+ recommended).');
        }
        throw authErr;
      } finally {
        await firebaseSignOut(secondaryAuth).catch(() => {});
        await deleteApp(secondaryApp).catch(() => {});
      }

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', newUid), {
          uid: newUid,
          email: cleanEmail,
          fullName: cleanName,
          role: input.role,
          department: input.department,
          position: cleanPosition,
          status: 'Active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (input.role === 'Super Admin' || input.role === 'Business Manager') {
          batch.set(doc(db, 'admins', newUid), {
            uid: newUid,
            email: cleanEmail,
            grantedBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
        }

        if (input.addToEmployeeRoster !== false) {
          batch.set(doc(db, 'employees', `emp_${newUid}`), {
            workspaceId: 'inhire-uk',
            ownerId: firebaseUser.uid,
            title: cleanName,
            module: 'employees',
            status: 'Active',
            isDemoData: false,
            payload: {
              uid: newUid,
              email: cleanEmail,
              fullName: cleanName,
              position: cleanPosition,
              department: input.department,
              role: input.role,
              reportingManager: input.reportingManager || profile.fullName || 'Super Admin',
              joiningDate: new Date().toISOString().slice(0, 10),
              assignedProjects: ['INHIRE PRODUCTS – UK E-commerce Launch 2026–2027'],
              performanceScore: 100,
            },
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
        await pushNotification({
          title: `New Team Account Created: ${cleanName}`,
          message: `${profile.fullName || profile.email} provisioned ${cleanEmail} as ${input.role} (${input.department}).`,
          type: 'Team Access',
          department: input.department,
          linkModule: 'settings',
        });

        return { uid: newUid, email: cleanEmail, verificationSent };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${newUid}`);
      }
    },
    [firebaseUser, profile, pushNotification]
  );

  const handleLoadDemoData = useCallback(async () => {
    if (!firebaseUser) return;
    setIsSeeding(true);
    try {
      await seedDemoOperationalData(firebaseUser.uid);
    } finally {
      setIsSeeding(false);
    }
  }, [firebaseUser]);

  const handlePurgeDemoData = useCallback(async () => {
    setIsSeeding(true);
    try {
      return await purgeDemoData();
    } finally {
      setIsSeeding(false);
    }
  }, []);

  const hasDemoData =
    WORKSPACE_COLLECTIONS.some((col) => records[col].some((r) => r.isDemoData)) ||
    customers.some((c) => c.isDemoData);

  return (
    <WorkspaceContext.Provider
      value={{
        records,
        customers,
        approvals,
        notifications,
        usersList,
        isLoading,
        isSeeding,
        hasDemoData,
        lastSyncAt,
        createRecord,
        updateRecord,
        deleteRecord,
        createCustomer,
        updateCustomer,
        deleteCustomer,
        submitApproval,
        decideApproval,
        pushNotification,
        markNotificationRead,
        updateUserRole,
        updateUserStatus,
        createTeamMemberAccount,
        handleLoadDemoData,
        handlePurgeDemoData,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
