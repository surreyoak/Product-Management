import {
  deleteObject,
  getBlob,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, storage } from './firebase';
import {
  TaskAttachment,
  TaskAttachmentCategory,
  WorkspaceRecord,
} from '../types/erp';

export const MAX_TASK_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per attachment in Firebase Storage

export const ACCEPTED_TASK_FILE_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.csv',
  '.txt',
  '.md',
  '.json',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.svg',
  '.fig',
  '.psd',
  '.ai',
  '.zip',
] as const;

export const ACCEPTED_FILE_INPUT_ATTR = ACCEPTED_TASK_FILE_EXTENSIONS.join(',');

const EXTENSION_MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.fig': 'application/octet-stream',
  '.psd': 'application/octet-stream',
  '.ai': 'application/postscript',
  '.zip': 'application/zip',
};

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function guessMimeType(fileName: string, fallbackType?: string): string {
  if (fallbackType && fallbackType.trim()) return fallbackType;
  const dotIdx = fileName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '';
  return EXTENSION_MIME_MAP[ext] || 'application/octet-stream';
}

export function isPreviewableImage(mimeType?: string, fileName?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    mime === 'image/gif' ||
    mime === 'image/svg+xml'
  ) {
    return true;
  }
  const lower = (fileName || '').toLowerCase();
  return (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.gif') ||
    lower.endsWith('.svg')
  );
}

export function isTextPreviewable(mimeType?: string, fileName?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('text/') || mime === 'application/json') return true;
  const lower = (fileName || '').toLowerCase();
  return (
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.json')
  );
}

export function guessAttachmentCategory(fileName: string): TaskAttachmentCategory {
  const lower = fileName.toLowerCase();
  if (
    /\.(png|jpe?g|webp|gif|svg|fig|psd|ai)$/.test(lower) ||
    lower.includes('artwork') ||
    lower.includes('label') ||
    lower.includes('mockup') ||
    lower.includes('banner') ||
    lower.includes('design')
  ) {
    return 'Design Asset';
  }
  if (
    lower.includes('brief') ||
    lower.includes('scope') ||
    lower.includes('spec') ||
    lower.includes('proposal') ||
    /\.(md|txt|doc|docx)$/.test(lower)
  ) {
    return 'Project Brief';
  }
  return 'Document';
}

export function validateTaskFile(file: File): string | null {
  if (!file || !file.name) return 'No file selected.';
  const dotIdx = file.name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
  if (!(ACCEPTED_TASK_FILE_EXTENSIONS as readonly string[]).includes(ext)) {
    return `Unsupported file format (${ext || 'unknown'}). Allowed: PDF, Office docs, CSV/TXT/MD, images, Figma/PSD/AI, or ZIP.`;
  }
  if (file.size <= 0) {
    return 'Selected file is empty.';
  }
  if (file.size > MAX_TASK_FILE_BYTES) {
    return `File exceeds the ${formatFileSize(MAX_TASK_FILE_BYTES)} per-attachment limit.`;
  }
  return null;
}

function sanitizeStorageFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() || 'attachment';
  return base.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 140) || 'attachment';
}

function formatStorageError(err: unknown): Error {
  const code = (err as { code?: string } | undefined)?.code || '';
  if (code === 'storage/unauthorized') {
    return new Error(
      `Firebase Storage permission denied for bucket ${firebaseConfig.storageBucket}. Ensure authenticated writes are enabled in Firebase Storage rules.`
    );
  }
  if (code === 'storage/unauthenticated') {
    return new Error('Please sign in with a verified account to upload files to Firebase Storage.');
  }
  if (code === 'storage/quota-exceeded') {
    return new Error('Firebase Storage bucket quota exceeded.');
  }
  if (code === 'storage/canceled') {
    return new Error('File upload was cancelled.');
  }
  if (code === 'storage/retry-limit-exceeded') {
    return new Error('Upload timed out while connecting to Firebase Storage. Please try again.');
  }
  if (err instanceof Error) return err;
  return new Error('Failed to upload file to Firebase Storage.');
}

export async function uploadTaskFile(params: {
  file: File;
  taskId?: string;
  category: TaskAttachmentCategory;
  notes?: string;
  uploadedBy: string;
  uploadedByUid?: string;
  getIdToken?: () => Promise<string | null>;
  onProgress?: (percent: number) => void;
}): Promise<TaskAttachment> {
  const validationError = validateTaskFile(params.file);
  if (validationError) {
    throw new Error(validationError);
  }

  const activeUser = auth.currentUser;
  if (!activeUser) {
    throw new Error('Authentication required. Please sign in to upload files to Firebase Storage.');
  }

  const contentType = guessMimeType(params.file.name, params.file.type);
  const cleanName = sanitizeStorageFileName(params.file.name);
  const scopeFolder = params.taskId
    ? params.taskId.replace(/[^a-zA-Z0-9_-]/g, '_')
    : `unassigned/${activeUser.uid}`;
  const uniqueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `task-attachments/${scopeFolder}/${uniqueId}-${cleanName}`;
  const storageRef = ref(storage, storagePath);

  await new Promise<void>((resolve, reject) => {
    const uploadTask = uploadBytesResumable(storageRef, params.file, {
      contentType,
      customMetadata: {
        originalName: params.file.name.slice(0, 180),
        category: params.category,
        taskId: params.taskId || 'draft',
        uploadedByUid: params.uploadedByUid || activeUser.uid,
      },
    });

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          const pct = Math.min(
            100,
            Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
          );
          params.onProgress?.(pct);
        }
      },
      (error) => reject(formatStorageError(error)),
      () => {
        params.onProgress?.(100);
        resolve();
      }
    );
  });

  let downloadUrl: string;
  try {
    downloadUrl = await getDownloadURL(storageRef);
  } catch (err) {
    throw formatStorageError(err);
  }

  const trimmedNotes = params.notes?.trim();

  return {
    id: `att-${uniqueId}`,
    name: params.file.name,
    category: params.category,
    sourceType: 'upload',
    mimeType: contentType,
    sizeBytes: params.file.size,
    storagePath,
    downloadUrl,
    ...(firebaseConfig.storageBucket ? { storageBucket: firebaseConfig.storageBucket } : {}),
    uploadedBy: params.uploadedBy,
    ...(params.uploadedByUid || activeUser.uid
      ? { uploadedByUid: params.uploadedByUid || activeUser.uid }
      : {}),
    uploadedAt: new Date().toISOString(),
    ...(trimmedNotes ? { notes: trimmedNotes } : {}),
  };
}

export async function fetchTaskAttachmentBlob(params: {
  attachment: TaskAttachment;
  getIdToken: () => Promise<string | null>;
}): Promise<{ blob: Blob; blobUrl: string; mimeType: string }> {
  const { attachment, getIdToken } = params;

  if (attachment.storagePath) {
    try {
      const blob = await getBlob(ref(storage, attachment.storagePath));
      const blobUrl = URL.createObjectURL(blob);
      return {
        blob,
        blobUrl,
        mimeType: blob.type || attachment.mimeType || 'application/octet-stream',
      };
    } catch {
      if (attachment.downloadUrl && isSafeHttpUrl(attachment.downloadUrl)) {
        const resp = await fetch(attachment.downloadUrl);
        if (resp.ok) {
          const blob = await resp.blob();
          const blobUrl = URL.createObjectURL(blob);
          return {
            blob,
            blobUrl,
            mimeType: blob.type || attachment.mimeType || 'application/octet-stream',
          };
        }
      }
    }
  }

  if (attachment.downloadUrl && isSafeHttpUrl(attachment.downloadUrl)) {
    const resp = await fetch(attachment.downloadUrl);
    if (resp.ok) {
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      return {
        blob,
        blobUrl,
        mimeType: blob.type || attachment.mimeType || 'application/octet-stream',
      };
    }
  }

  if (attachment.fileId) {
    const { blobUrl, mimeType } = await fetchTaskFileBlobUrl({
      fileId: attachment.fileId,
      getIdToken,
    });
    const resp = await fetch(blobUrl);
    const blob = await resp.blob();
    return { blob, blobUrl, mimeType };
  }

  throw new Error('Attachment file could not be retrieved from storage.');
}

export async function fetchTaskFileBlobUrl(params: {
  fileId: string;
  getIdToken: () => Promise<string | null>;
}): Promise<{ blobUrl: string; mimeType: string }> {
  const token = await params.getIdToken();
  if (!token) {
    throw new Error('Authentication required. Please sign in again.');
  }
  const resp = await fetch(`/api/task-files/${encodeURIComponent(params.fileId)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!resp.ok) {
    const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || 'Attachment file could not be retrieved from storage.');
  }
  const blob = await resp.blob();
  const blobUrl = URL.createObjectURL(blob);
  return { blobUrl, mimeType: blob.type || 'application/octet-stream' };
}

export async function downloadTaskAttachment(params: {
  attachment: TaskAttachment;
  getIdToken: () => Promise<string | null>;
  documents: WorkspaceRecord<any>[];
}): Promise<void> {
  const { attachment, getIdToken, documents } = params;

  if (attachment.sourceType === 'upload') {
    if (attachment.storagePath || attachment.downloadUrl) {
      try {
        const { blobUrl } = await fetchTaskAttachmentBlob({ attachment, getIdToken });
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = attachment.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
        return;
      } catch {
        if (attachment.downloadUrl && isSafeHttpUrl(attachment.downloadUrl)) {
          const a = document.createElement('a');
          a.href = attachment.downloadUrl;
          a.download = attachment.name;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          document.body.appendChild(a);
          a.click();
          a.remove();
          return;
        }
        throw new Error('Could not download file from Firebase Storage.');
      }
    }

    if (attachment.fileId) {
      const { blobUrl } = await fetchTaskFileBlobUrl({
        fileId: attachment.fileId,
        getIdToken,
      });
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = attachment.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
      return;
    }
  }

  if (attachment.sourceType === 'repository' && attachment.repositoryDocId) {
    const docRec = documents.find((d) => d.id === attachment.repositoryDocId);
    const content = String(
      docRec?.payload?.contentPreview || docRec?.payload?.notes || docRec?.title || attachment.name
    );
    if (content.startsWith('data:image/')) {
      const a = document.createElement('a');
      a.href = content;
      a.download = docRec?.payload?.fileName || attachment.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docRec?.payload?.fileName || `${attachment.name}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return;
  }

  if (attachment.sourceType === 'link' && attachment.externalUrl) {
    if (!isSafeHttpUrl(attachment.externalUrl)) {
      throw new Error('Blocked unsafe attachment URL.');
    }
    const a = document.createElement('a');
    a.href = attachment.externalUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

export async function deleteTaskAttachmentStorage(params: {
  attachment: TaskAttachment;
  getIdToken: () => Promise<string | null>;
}): Promise<void> {
  const { attachment, getIdToken } = params;
  if (attachment.storagePath) {
    try {
      await deleteObject(ref(storage, attachment.storagePath));
    } catch {
      // Ignore if object was already deleted or inaccessible
    }
    return;
  }
  if (attachment.fileId) {
    await deleteTaskFileOnServer({ fileId: attachment.fileId, getIdToken });
  }
}

export async function deleteTaskFileOnServer(params: {
  fileId: string;
  getIdToken: () => Promise<string | null>;
}): Promise<void> {
  const token = await params.getIdToken();
  if (!token) return;
  await fetch(`/api/task-files/${encodeURIComponent(params.fileId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  }).catch(() => undefined);
}

export function createRepositoryAttachment(params: {
  docRecord: WorkspaceRecord<any>;
  category: TaskAttachmentCategory;
  uploadedBy: string;
  uploadedByUid?: string;
  notes?: string;
}): TaskAttachment {
  const { docRecord } = params;
  const sizeKb = Number(docRecord.payload?.fileSizeKb || 0);
  const trimmedNotes =
    params.notes?.trim() ||
    (docRecord.payload?.category ? `Repo: ${docRecord.payload.category}` : undefined);
  return {
    id: `att-repo-${docRecord.id}-${Date.now()}`,
    name: String(docRecord.payload?.fileName || docRecord.title),
    category: params.category,
    sourceType: 'repository',
    mimeType: String(docRecord.payload?.fileType || 'Document'),
    sizeBytes: sizeKb > 0 ? sizeKb * 1024 : 0,
    repositoryDocId: docRecord.id,
    uploadedBy: params.uploadedBy,
    ...(params.uploadedByUid ? { uploadedByUid: params.uploadedByUid } : {}),
    uploadedAt: new Date().toISOString(),
    ...(trimmedNotes ? { notes: trimmedNotes } : {}),
  };
}

export function createLinkAttachment(params: {
  name: string;
  url: string;
  category: TaskAttachmentCategory;
  uploadedBy: string;
  uploadedByUid?: string;
  notes?: string;
}): TaskAttachment {
  if (!isSafeHttpUrl(params.url)) {
    throw new Error('Please enter a valid http:// or https:// URL.');
  }
  const trimmedNotes = params.notes?.trim();
  return {
    id: `att-link-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: params.name.trim(),
    category: params.category,
    sourceType: 'link',
    mimeType: 'text/uri-list',
    sizeBytes: 0,
    externalUrl: params.url.trim(),
    uploadedBy: params.uploadedBy,
    ...(params.uploadedByUid ? { uploadedByUid: params.uploadedByUid } : {}),
    uploadedAt: new Date().toISOString(),
    ...(trimmedNotes ? { notes: trimmedNotes } : {}),
  };
}

export async function readSmallImageDataUrl(file: File): Promise<string | undefined> {
  if (!isPreviewableImage(file.type, file.name) || file.size > 350_000) return undefined;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}
