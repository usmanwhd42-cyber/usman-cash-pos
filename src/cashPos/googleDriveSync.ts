import type { CashInvoice, ClothingProduct } from '../types/index.ts';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const CHUNK_SIZE = 1000; // Up to 20 chunks for 20,000 invoices

let gsiLoadPromise: Promise<void> | null = null;

/**
 * Dynamically loads Google Identity Services OAuth script on demand.
 */
export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In requires a browser environment.'));
  }
  if ((window as any).google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gsiLoadPromise) return gsiLoadPromise;

  gsiLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiLoadPromise = null;
      reject(new Error('Failed to load Google Sign-In SDK. Please check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

/**
 * Requests an OAuth 2.0 access token for Google Drive via Google Identity Services.
 */
export async function requestGoogleDriveToken(clientId: string): Promise<{
  accessToken: string;
  expiresIn: number;
  email?: string;
}> {
  const cleanId = clientId.trim();
  if (!cleanId) {
    throw new Error('Google OAuth Client ID is not configured. Enter your Client ID first.');
  }

  await loadGoogleIdentityScript();

  const tokenResult = await new Promise<{ accessToken: string; expiresIn: number }>((resolve, reject) => {
    const googleObj = (window as any).google;
    if (!googleObj?.accounts?.oauth2) {
      reject(new Error('Google Identity Services unavailable.'));
      return;
    }

    const tokenClient = googleObj.accounts.oauth2.initTokenClient({
      client_id: cleanId,
      scope: `${DRIVE_SCOPE} email`,
      callback: (resp: any) => {
        if (resp?.error) {
          reject(new Error(resp.error_description || resp.error || 'Google authentication failed.'));
          return;
        }
        if (!resp?.access_token) {
          reject(new Error('No access token returned by Google.'));
          return;
        }
        resolve({
          accessToken: resp.access_token,
          expiresIn: Number(resp.expires_in || 3600),
        });
      },
      error_callback: (err: any) => {
        reject(new Error(err?.message || 'Google Sign-In popup closed or blocked.'));
      },
    });

    tokenClient.requestAccessToken({ prompt: '' });
  });

  // Fetch signed-in user email if permitted
  let email: string | undefined;
  try {
    const userResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenResult.accessToken}` },
    });
    if (userResp.ok) {
      const info = await userResp.json();
      email = info.email;
    }
  } catch {
    // Non-fatal
  }

  return { ...tokenResult, email };
}

export class GoogleDriveAuthError extends Error {
  constructor(message = 'Google Drive session expired. Please sign in again.') {
    super(message);
    this.name = 'GoogleDriveAuthError';
  }
}

/**
 * Builds standard Google OAuth 2.0 implicit redirect URL as fallback for Android WebViews where popups are blocked.
 */
export function buildGoogleOAuthRedirectUrl(clientId: string, redirectUri: string): string {
  const cleanId = clientId.trim();
  if (!cleanId) {
    throw new Error('Google OAuth Client ID is required before signing in.');
  }
  const params = new URLSearchParams({
    client_id: cleanId,
    redirect_uri: redirectUri,
    response_type: 'token',
    scope: `${DRIVE_SCOPE} email`,
    include_granted_scopes: 'true',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

/**
 * Extracts access_token and expires_in from window.location.hash after an OAuth redirect.
 */
export function parseOAuthTokenFromHash(hash: string): {
  accessToken: string;
  expiresIn: number;
} | null {
  if (!hash || !hash.includes('access_token=')) return null;
  const cleanHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(cleanHash);
  const accessToken = params.get('access_token');
  if (!accessToken) return null;
  const expiresIn = Number(params.get('expires_in') || 3600);
  return { accessToken, expiresIn };
}

/**
 * Finds or creates the target folder in Google Drive.
 */
export async function ensureDriveFolder(
  accessToken: string,
  folderName: string
): Promise<string> {
  const safeName = folderName.replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `name='${safeName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const searchRes = await fetch(`${DRIVE_API_BASE}?q=${q}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (searchRes.status === 401) {
    throw new GoogleDriveAuthError();
  }
  if (!searchRes.ok) {
    throw new Error(`Google Drive search failed (${searchRes.status}).`);
  }

  const searchJson = await searchRes.json();
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  // Create folder
  const createRes = await fetch(DRIVE_API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (!createRes.ok) {
    throw new Error(`Failed to create Google Drive folder (${createRes.status}).`);
  }

  const created = await createRes.json();
  return created.id;
}

async function listFilesInDriveFolder(
  accessToken: string,
  folderId: string
): Promise<Array<{ id: string; name: string; modifiedTime?: string }>> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const res = await fetch(
    `${DRIVE_API_BASE}?q=${q}&pageSize=100&fields=files(id,name,modifiedTime)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Failed to list Google Drive files (${res.status}).`);
  }
  const json = await res.json();
  return json.files || [];
}

async function upsertJsonFileInDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  data: unknown,
  existingFileId?: string
): Promise<string> {
  const metadata: Record<string, unknown> = {
    name: fileName,
    mimeType: 'application/json',
  };
  if (!existingFileId) {
    metadata.parents = [folderId];
  }

  const boundary = '-------usmanClothCashPosDriveBoundary';
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(data)}\r\n` +
    `--${boundary}--`;

  const url = existingFileId
    ? `${DRIVE_UPLOAD_BASE}/${existingFileId}?uploadType=multipart`
    : `${DRIVE_UPLOAD_BASE}?uploadType=multipart`;

  const res = await fetch(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Drive upload failed for ${fileName} (${res.status}): ${errText}`);
  }

  const json = await res.json();
  return json.id;
}

/**
 * Computes deterministic batch chunk index (1-based, 1000 invoices per chunk -> up to 20 chunks for 20,000 invoices).
 */
export function getInvoiceChunkFileName(sequenceNumber: number): string {
  const chunkIndex = Math.max(1, Math.ceil(sequenceNumber / CHUNK_SIZE));
  return `invoices_batch_${chunkIndex.toString().padStart(2, '0')}.json`;
}

/**
 * Syncs pending invoices and live inventory catalog to Google Drive.
 * Only uploads affected 1,000-invoice chunks + inventory catalog to stay fast up to 20,000 invoices.
 */
export async function syncPendingToGoogleDrive(
  accessToken: string,
  folderName: string,
  invoices: CashInvoice[],
  products: ClothingProduct[],
  forceFullSync = false
): Promise<{
  folderId: string;
  syncedInvoiceIds: string[];
  syncedAt: string;
  uploadedFilesCount: number;
}> {
  const folderId = await ensureDriveFolder(accessToken, folderName);
  const existingFiles = await listFilesInDriveFolder(accessToken, folderId);
  const fileMap = new Map(existingFiles.map((f) => [f.name, f.id]));

  const pendingInvoices = forceFullSync
    ? invoices
    : invoices.filter((inv) => inv.driveSyncStatus !== 'synced');

  const syncedAt = new Date().toISOString();

  // Group all invoices by chunk filename so chunk snapshots are complete
  const affectedChunkNames = new Set<string>();
  for (const inv of pendingInvoices) {
    affectedChunkNames.add(getInvoiceChunkFileName(inv.sequenceNumber));
  }

  const allByChunk = new Map<string, CashInvoice[]>();
  for (const inv of invoices) {
    const fileName = getInvoiceChunkFileName(inv.sequenceNumber);
    if (!affectedChunkNames.has(fileName)) continue;
    const list = allByChunk.get(fileName) || [];
    list.push({
      ...inv,
      driveSyncStatus: 'synced',
      syncedAt: inv.syncedAt || syncedAt,
    });
    allByChunk.set(fileName, list);
  }

  let uploadedFilesCount = 0;

  for (const [chunkName, chunkInvoices] of allByChunk.entries()) {
    await upsertJsonFileInDrive(
      accessToken,
      folderId,
      chunkName,
      {
        updatedAt: syncedAt,
        count: chunkInvoices.length,
        invoices: chunkInvoices,
      },
      fileMap.get(chunkName)
    );
    uploadedFilesCount++;
  }

  // Always sync live inventory catalog so product codes & stock match
  await upsertJsonFileInDrive(
    accessToken,
    folderId,
    'inventory_catalog.json',
    {
      updatedAt: syncedAt,
      totalProducts: products.length,
      products,
    },
    fileMap.get('inventory_catalog.json')
  );
  uploadedFilesCount++;

  return {
    folderId,
    syncedInvoiceIds: pendingInvoices.map((i) => i.id),
    syncedAt,
    uploadedFilesCount,
  };
}

/**
 * Restores all stored invoices (up to 20,000) and inventory products from Google Drive.
 */
export async function restoreFromGoogleDrive(
  accessToken: string,
  folderName: string
): Promise<{
  folderId: string;
  invoices: CashInvoice[];
  products: ClothingProduct[];
  filesRestored: number;
}> {
  const folderId = await ensureDriveFolder(accessToken, folderName);
  const files = await listFilesInDriveFolder(accessToken, folderId);

  const restoredInvoices: CashInvoice[] = [];
  let restoredProducts: ClothingProduct[] = [];
  let filesRestored = 0;

  for (const file of files) {
    if (!file.name.startsWith('invoices_batch_') && file.name !== 'inventory_catalog.json') {
      continue;
    }

    const res = await fetch(`${DRIVE_API_BASE}/${file.id}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) continue;

    const payload = await res.json();
    if (file.name.startsWith('invoices_batch_') && Array.isArray(payload?.invoices)) {
      for (const inv of payload.invoices as CashInvoice[]) {
        restoredInvoices.push({
          ...inv,
          driveSyncStatus: 'synced',
          driveFileId: file.id,
        });
      }
      filesRestored++;
    } else if (file.name === 'inventory_catalog.json' && Array.isArray(payload?.products)) {
      restoredProducts = payload.products;
      filesRestored++;
    }
  }

  const uniqueById = new Map<string, CashInvoice>();
  for (const inv of restoredInvoices) {
    uniqueById.set(inv.id, inv);
  }

  const sorted = Array.from(uniqueById.values()).sort(
    (a, b) => b.sequenceNumber - a.sequenceNumber
  );

  return {
    folderId,
    invoices: sorted,
    products: restoredProducts,
    filesRestored,
  };
}
