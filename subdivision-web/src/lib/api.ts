import type {
  AuthResponse,
  ComplaintDetail,
  ComplaintMediaItem,
  ComplaintSummary,
  DemoSubdivisionDirectory,
  EmergencyContact,
  EmergencyContactsResponse,
  LocalTeam,
  MediaStage,
  MediaUploadResponse,
  NotificationSummaryResponse,
  UserProfile,
  Ward,
} from '../types/api';

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'https://municipal-capstone-api.vercel.app'
).replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'mpmrs_subdivision_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.detail === 'string') return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail
        .map((err: { loc?: string[]; msg?: string }) =>
          err.loc ? `${err.loc.slice(1).join('.')}: ${err.msg}` : err.msg
        )
        .filter(Boolean)
        .join('; ');
    }
  } catch {
    // Fallback
  }
  return `Request failed (${response.status} ${response.statusText})`;
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  { auth = true }: { auth?: boolean } = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (auth) {
    const token = getStoredToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(
      0,
      `Unable to reach Multi-Portal Municipal Routing System API at ${API_BASE_URL}. Make sure the FastAPI backend is running.`
    );
  }

  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorMessage(response));
  }
  return (await response.json()) as T;
}

export const api = {
  // Auth
  login(email: string, password: string): Promise<AuthResponse> {
    return apiRequest<AuthResponse>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify({ email, password }) },
      { auth: false }
    );
  },

  me(): Promise<UserProfile> {
    return apiRequest<UserProfile>('/api/auth/me');
  },

  // Prototype Demo Office/Crew Directory (404 when DEMO_MODE=false)
  getDemoDirectory(): Promise<DemoSubdivisionDirectory> {
    return apiRequest<DemoSubdivisionDirectory>(
      '/api/auth/demo-directory?portal=subdivision',
      {},
      { auth: false }
    );
  },

  // Derived role-scoped notification feed + readable jurisdiction scope
  getNotificationSummary(limit = 25): Promise<NotificationSummaryResponse> {
    return apiRequest<NotificationSummaryResponse>(`/api/notifications/summary?limit=${limit}`);
  },

  // Master wards for map overlays
  getWards(municipalityId?: number | null): Promise<Ward[]> {
    const qs = municipalityId ? `?municipality_id=${municipalityId}` : '';
    return apiRequest<Ward[]>(`/api/master/wards${qs}`, {}, { auth: false });
  },

  // Live Two-Tier Emergency Control Room Duty Contacts
  getEmergencyContacts(params?: {
    municipalityId?: number | null;
    subdivisionId?: number | null;
    categoryCode?: string | null;
    includeInactive?: boolean;
    includePending?: boolean;
  }): Promise<EmergencyContactsResponse> {
    const sp = new URLSearchParams();
    if (params?.municipalityId) sp.set('municipality_id', String(params.municipalityId));
    if (params?.subdivisionId) sp.set('subdivision_id', String(params.subdivisionId));
    if (params?.categoryCode) sp.set('category_code', params.categoryCode);
    if (params?.includeInactive) sp.set('include_inactive', 'true');
    if (params?.includePending) sp.set('include_pending', 'true');
    const qs = sp.toString();
    return apiRequest<EmergencyContactsResponse>(
      `/api/master/emergency-contacts${qs ? `?${qs}` : ''}`,
      {},
      { auth: false }
    );
  },

  createEmergencyContact(payload: {
    municipality_id?: number | null;
    subdivision_id?: number | null;
    office_level?: 'MAIN_OFFICE' | 'SUBDIVISION';
    category_code?: string | null;
    wing_name: string;
    contact_person?: string | null;
    phone_number: string;
    notes?: string | null;
    is_active?: boolean;
  }): Promise<EmergencyContact> {
    return apiRequest<EmergencyContact>('/api/master/emergency-contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateEmergencyContact(
    contactId: number,
    payload: {
      subdivision_id?: number | null;
      office_level?: 'MAIN_OFFICE' | 'SUBDIVISION';
      category_code?: string | null;
      wing_name?: string;
      contact_person?: string | null;
      phone_number?: string;
      notes?: string | null;
      is_active?: boolean;
    }
  ): Promise<EmergencyContact> {
    return apiRequest<EmergencyContact>(`/api/master/emergency-contacts/${contactId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  // Work orders (automatically scoped by backend to subdivision_id or local_team_id)
  listTasks(params?: { status?: string; search?: string }): Promise<ComplaintSummary[]> {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.search) sp.set('search', params.search);
    const qs = sp.toString();
    return apiRequest<ComplaintSummary[]>(`/api/complaints${qs ? `?${qs}` : ''}`);
  },

  getTask(complaintId: string): Promise<ComplaintDetail> {
    return apiRequest<ComplaintDetail>(`/api/complaints/${complaintId}`);
  },

  // Active local field crews strictly scoped to the logged-in user's subdivision
  getLocalTeams(): Promise<LocalTeam[]> {
    return apiRequest<LocalTeam[]>('/api/master/local-teams');
  },

  // Subdivision Supervisor crew assignment / reassignment within own subdivision
  assignLocalTeam(
    complaintId: string,
    payload: {
      local_team_id: number;
      instructions?: string | null;
      expected_version?: number;
    }
  ): Promise<{
    complaint: { id: string; status: string; assigned_team_id: number; assigned_team_name: string; version: number };
    is_reassignment?: boolean;
  }> {
    return apiRequest(`/api/complaints/${complaintId}/assign-team`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  // Status updates (expected_version passed silently)
  transitionStatus(
    complaintId: string,
    payload: {
      to_status: string;
      expected_version: number;
      reason?: string | null;
      blocker_reason?: string | null;
    }
  ): Promise<{ id: string; ticket_no: string; status: string; blocker_reason?: string | null; version: number }> {
    return apiRequest(`/api/complaints/${complaintId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  // Step 1: upload raw file to secure municipal storage (with optional GPS geo-stamp)
  uploadMedia(
    file: File,
    mediaStage: MediaStage,
    complaintId?: string,
    geo?: { capture_lat: number; capture_lng: number; captured_at?: string } | null
  ): Promise<MediaUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('media_stage', mediaStage);
    if (complaintId) formData.append('complaint_id', complaintId);
    if (geo) {
      formData.append('capture_lat', String(geo.capture_lat));
      formData.append('capture_lng', String(geo.capture_lng));
      if (geo.captured_at) formData.append('captured_at', geo.captured_at);
    }
    return apiRequest<MediaUploadResponse>('/api/media/upload', {
      method: 'POST',
      body: formData,
    });
  },

  // Step 2: attach uploaded media record to complaint_media & log audit_trail
  attachComplaintMedia(
    complaintId: string,
    payload: {
      media_stage: MediaStage;
      storage_bucket: string;
      object_key: string;
      file_name: string;
      mime_type: string;
      file_size_bytes: number;
      is_restricted?: boolean;
      capture_lat?: number | null;
      capture_lng?: number | null;
      captured_at?: string | null;
    }
  ): Promise<ComplaintMediaItem> {
    return apiRequest<ComplaintMediaItem>(`/api/complaints/${complaintId}/media`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Submit verification report & transition to PENDING_VERIFICATION
  submitVerificationReport(
    complaintId: string,
    payload: {
      inspection_notes?: string | null;
      work_summary: string;
      transition_to_pending_verification: boolean;
      expected_version?: number;
    }
  ): Promise<{
    verification_report: unknown;
    complaint_status: string;
    complaint_version: number;
  }> {
    return apiRequest(`/api/complaints/${complaintId}/verification`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
