import {
  TaskAttachment,
  TaskAttachmentCategory,
  WorkspaceRecord,
} from '../types/erp';

export const MAX_TASK_FILE_BYTES = 5 * 1024 * 1024; // 5 MB per attachment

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

export function isPreviewableImage(mimeType?: string, fileName?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    mime === 'image/gif'
  ) {
    return true;
  }
  const lower = (fileName || '').toLowerCase();
  return (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.gif')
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

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read file from disk.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadTaskFile(params: {
  file: File;
  taskId?: string;
  category: TaskAttachmentCategory;
  notes?: string;
  uploadedBy: string;
  uploadedByUid?: string;
  getIdToken: () => Promise<string | null>;
}): Promise<TaskAttachment> {
  const validationError = validateTaskFile(params.file);
  if (validationError) {
    throw new Error(validationError);
  }

  const dataBase64 = await readFileAsBase64(params.file);
  const token = await params.getIdToken();
  if (!token) {
    throw new Error('Authentication required. Please sign in again.');
  }

  const resp = await fetch('/api/task-files/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      fileName: params.file.name,
      mimeType: params.file.type || 'application/octet-stream',
      dataBase64,
      taskId: params.taskId || '',
    }),
  });

  const json = (await resp.json().catch(() => ({}))) as {
    fileId?: string;
    name?: string;
    mimeType?: string;
    sizeBytes?: number;
    uploadedAt?: string;
    error?: string;
  };

  if (!resp.ok || !json.fileId) {
    throw new Error(json.error || 'Failed to upload task attachment.');
  }

  return {
    id: `att-${json.fileId}`,
    name: json.name || params.file.name,
    category: params.category,
    sourceType: 'upload',
    mimeType: json.mimeType || params.file.type || 'application/octet-stream',
    sizeBytes: json.sizeBytes ?? params.file.size,
    fileId: json.fileId,
    uploadedBy: params.uploadedBy,
    uploadedByUid: params.uploadedByUid,
    uploadedAt: json.uploadedAt || new Date().toISOString(),
    notes: params.notes?.trim() || undefined,
  };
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

  if (attachment.sourceType === 'upload' && attachment.fileId) {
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
  return {
    id: `att-repo-${docRecord.id}-${Date.now()}`,
    name: String(docRecord.payload?.fileName || docRecord.title),
    category: params.category,
    sourceType: 'repository',
    mimeType: String(docRecord.payload?.fileType || 'Document'),
    sizeBytes: sizeKb > 0 ? sizeKb * 1024 : 0,
    repositoryDocId: docRecord.id,
    uploadedBy: params.uploadedBy,
    uploadedByUid: params.uploadedByUid,
    uploadedAt: new Date().toISOString(),
    notes: params.notes?.trim() || (docRecord.payload?.category ? `Repo: ${docRecord.payload.category}` : undefined),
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
  return {
    id: `att-link-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: params.name.trim(),
    category: params.category,
    sourceType: 'link',
    mimeType: 'text/uri-list',
    sizeBytes: 0,
    externalUrl: params.url.trim(),
    uploadedBy: params.uploadedBy,
    uploadedByUid: params.uploadedByUid,
    uploadedAt: new Date().toISOString(),
    notes: params.notes?.trim() || undefined,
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
