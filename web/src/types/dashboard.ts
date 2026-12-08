export interface WaStatus {
  sessionId?: string;
  status: 'INITIALIZING' | 'WAITING_QR' | 'CONNECTED' | 'DISCONNECTED' | 'WORKER_OFFLINE';
  connected: boolean;
  qrDataUrl: string | null;
  pairingCode?: string | null;
  pairingPhone?: string | null;
  user: {
    id: string;
    phone: string;
    name: string;
    avatarUrl?: string | null;
    avatarDataUrl?: string | null;
  } | null;
  storageMode?: string;
  lastError?: string | null;
  queueLength?: number;
}

export interface AdminWaSession extends WaStatus {
  sessionId: string;
  ownerName: string;
  ownerEmail: string | null;
  ownerRole: UserRole | null;
}

export interface ProjectKey {
  id: string;
  ownerId?: string | null;
  ownerName?: string | null;
  ownerEmail?: string | null;
  name: string;
  brandName: string;
  keyPrefix: string;
  active: boolean;
  otpLength: number;
  expiryMinutes: number;
  messageTemplate: string;
  allowedOrigins: string[];
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export type LogFilter = 'ALL' | 'AUTH' | 'OTP' | 'API_KEY' | 'WHATSAPP';

export interface ActivityLog {
  id: string;
  category: 'AUTH' | 'OTP' | 'API_KEY' | 'WHATSAPP';
  actor: string;
  target: string;
  action: string;
  status: 'SUCCESS' | 'FAILED';
  code: string;
  detail?: string;
  ip?: string;
  device?: string;
  createdAt: string;
}

export interface LogPagination {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export type UserRole = 'admin' | 'user';

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt?: string;
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export type ThemeMode = 'light' | 'dark';
export type SdkLang = 'node' | 'php' | 'python' | 'flutter' | 'curl';
