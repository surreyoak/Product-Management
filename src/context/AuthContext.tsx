import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, googleAuthProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  UserProfile,
  UserRole,
  ROLE_ALLOWED_MODULES,
  ModuleKey,
  isBootstrapAdminEmail,
} from '../types/erp';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  effectiveRole: UserRole;
  previewRole: UserRole | null;
  setPreviewRole: (role: UserRole | null) => void;
  canAccessModule: (moduleKey: ModuleKey) => boolean;
  isLoading: boolean;
  authError: string | null;
  authNotice: string | null;
  clearAuthMessages: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapFirebaseAuthError(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Authentication Console. Enable the Email/Password provider in Authentication > Sign-in method.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. If this is your first login with this email, switch to Create Account first.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Email Sign In or reset your password.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters (8+ recommended).';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completion.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const loadUserProfile = useCallback(async (user: User | null) => {
    setFirebaseUser(user);
    if (!user) {
      setProfile(null);
      setPreviewRole(null);
      setIsLoading(false);
      return;
    }

    // Hold off loading Firestore data until emailVerified is true (enforced by firestore.rules)
    if (!user.emailVerified) {
      setProfile(null);
      setIsLoading(false);
      return;
    }

    try {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);
      const isBootstrapAdmin = isBootstrapAdminEmail(user.email);

      if (!snap.exists()) {
        const initialRole: UserRole = isBootstrapAdmin ? 'Super Admin' : 'Employee';
        const newProfile: UserProfile = {
          uid: user.uid,
          email: user.email || '',
          fullName: user.displayName || user.email?.split('@')[0] || 'Team Member',
          role: initialRole,
          department: isBootstrapAdmin ? 'Management' : 'Product Research',
          position: isBootstrapAdmin ? 'Super Admin' : 'Operations Associate',
          status: 'Active',
        };
        await setDoc(userRef, {
          ...newProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`));

        setProfile(newProfile);
      } else {
        const existing = snap.data() as UserProfile;
        if (isBootstrapAdmin && existing.role !== 'Super Admin') {
          await updateDoc(userRef, {
            role: 'Super Admin',
            department: existing.department || 'Management',
            position: 'Super Admin',
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`));
          setProfile({ ...existing, role: 'Super Admin', position: 'Super Admin' });
        } else {
          setProfile(existing);
        }
      }
    } catch (err) {
      console.error('Failed loading user profile:', err);
      setAuthError(err instanceof Error ? err.message : 'Unable to load user profile.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      void loadUserProfile(user);
    });
    return () => unsubscribe();
  }, [loadUserProfile]);

  const clearAuthMessages = () => {
    setAuthError(null);
    setAuthNotice(null);
  };

  const signInWithGoogle = async () => {
    clearAuthMessages();
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      console.error('Google sign-in failed:', err);
      setAuthError(mapFirebaseAuthError(err));
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    clearAuthMessages();
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!cred.user.emailVerified) {
        setAuthNotice('Your email is not yet verified. Use the verification link sent to your inbox or resend it below.');
      }
    } catch (err) {
      console.error('Email sign-in failed:', err);
      setAuthError(mapFirebaseAuthError(err));
    }
  };

  const registerWithEmail = async (fullName: string, email: string, password: string) => {
    clearAuthMessages();
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (fullName.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim() });
      }
      await sendEmailVerification(cred.user);
      setAuthNotice(`Verification email sent to ${email.trim()}. Click the link in your inbox, then press "I've Verified — Continue".`);
    } catch (err) {
      console.error('Email registration failed:', err);
      setAuthError(mapFirebaseAuthError(err));
    }
  };

  const resendVerificationEmail = async () => {
    clearAuthMessages();
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthNotice(`Verification email re-sent to ${auth.currentUser.email}. Check your inbox or spam folder.`);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    }
  };

  const refreshEmailVerification = async (): Promise<boolean> => {
    clearAuthMessages();
    if (!auth.currentUser) return false;
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      if (auth.currentUser.emailVerified) {
        setIsLoading(true);
        await loadUserProfile(auth.currentUser);
        return true;
      }
      setAuthError('Email is still unverified. Please click the verification link in your inbox first.');
      return false;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      return false;
    }
  };

  const sendPasswordReset = async (email: string) => {
    clearAuthMessages();
    const target = email.trim();
    if (!target) {
      setAuthError('Enter your email address first to receive a password reset link.');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, target);
      setAuthNotice(`Password reset link sent to ${target}.`);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    }
  };

  const signOut = async () => {
    setPreviewRole(null);
    clearAuthMessages();
    await firebaseSignOut(auth);
  };

  const getIdToken = async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  };

  const actualRole: UserRole = profile?.role || 'Employee';
  const effectiveRole: UserRole =
    actualRole === 'Super Admin' && previewRole ? previewRole : actualRole;

  const canAccessModule = (moduleKey: ModuleKey) => {
    const allowed = ROLE_ALLOWED_MODULES[effectiveRole] || ROLE_ALLOWED_MODULES.Employee;
    return allowed.includes(moduleKey);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        effectiveRole,
        previewRole,
        setPreviewRole,
        canAccessModule,
        isLoading,
        authError,
        authNotice,
        clearAuthMessages,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        resendVerificationEmail,
        refreshEmailVerification,
        sendPasswordReset,
        signOut,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
