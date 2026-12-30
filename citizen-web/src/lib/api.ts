import type {
  AuthResponse,
  Category,
  ComplaintDetail,
  ComplaintSummary,
  CreateComplaintResponse,
  EmergencyContactsResponse,
  MediaAttachmentPayload,
  MediaStage,
  MediaUploadResponse,
  Municipality,
  NearbyComplaint,
  NotificationSummaryResponse,
  RequestOtpResponse,
  ResolveLocationResponse,
  Subcategory,
  UpvoteResponse,
  UserProfile,
  VoiceEvidenceUploadResponse,
  VoiceIntakePayload,
  VoiceIntakeResponse,
  VoiceTicketLookup,
  Ward,
} from '../types/api';

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "https://municipal-capstone-api.vercel.app"
).replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'mpmrs_citizen_token';

export type SessionMode = 'persistent' | 'session';

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function getStoredSessionMode(): SessionMode {
  if (sessionStorage.getItem(TOKEN_STORAGE_KEY) && !localStorage.getItem(TOKEN_STORAGE_KEY)) {
    return 'session';
  }
  return 'persistent';
}

export function setStoredToken(token: string | null, mode: SessionMode = 'persistent'): void {
  if (!token) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    return;
  }
  if (mode === 'session') {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } else {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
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
    if (typeof data?.detail === 'string') {
      return data.detail;
    }
    if (Array.isArray(data?.detail)) {
      return data.detail
        .map((err: { loc?: string[]; msg?: string }) =>
          err.loc ? `${err.loc.slice(1).join('.')}: ${err.msg}` : err.msg
        )
        .filter(Boolean)
        .join('; ');
    }
  } catch {
    // Fallback to HTTP status text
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
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      0,
      `Unable to reach Multi-Portal Municipal Routing System API at ${API_BASE_URL}. Make sure the FastAPI backend is running.`
    );
  }

  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new ApiError(response.status, message);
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

  register(payload: {
    full_name: string;
    email: string;
    phone?: string;
    password: string;
    municipality_id?: number | null;
  }): Promise<AuthResponse> {
    return apiRequest<AuthResponse>(
      '/api/auth/register',
      { method: 'POST', body: JSON.stringify(payload) },
      { auth: false }
    );
  },

  requestRegisterOtp(payload: {
    full_name: string;
    email: string;
    phone?: string;
    municipality_id?: number | null;
  }): Promise<RequestOtpResponse> {
    return apiRequest<RequestOtpResponse>(
      '/api/auth/register/request-otp',
      { method: 'POST', body: JSON.stringify(payload) },
      { auth: false }
    );
  },

  verifyRegisterOtp(payload: { email: string; otp: string }): Promise<AuthResponse> {
    return apiRequest<AuthResponse>(
      '/api/auth/register/verify-otp',
      { method: 'POST', body: JSON.stringify(payload) },
      { auth: false }
    );
  },

  googleLogin(credential: string): Promise<AuthResponse> {
    return apiRequest<AuthResponse>(
      '/api/auth/google',
      { method: 'POST', body: JSON.stringify({ credential }) },
      { auth: false }
    );
  },

  me(): Promise<UserProfile> {
    return apiRequest<UserProfile>('/api/auth/me');
  },

  updateProfile(payload: {
    full_name?: string;
    phone?: string | null;
    municipality_id?: number | null;
    default_landmark?: string | null;
  }): Promise<UserProfile> {
    return apiRequest<UserProfile>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  updatePortalPassword(payload: {
    current_password?: string;
    new_password: string;
  }): Promise<{ message: string; user: UserProfile }> {
    return apiRequest<{ message: string; user: UserProfile }>('/api/auth/portal-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Master reference data
  getMunicipalities(): Promise<Municipality[]> {
    return apiRequest<Municipality[]>('/api/master/municipalities', {}, { auth: false });
  },

  getCategories(): Promise<Category[]> {
    return apiRequest<Category[]>('/api/master/categories', {}, { auth: false });
  },

  getCategorySubcategories(code: string): Promise<Subcategory[]> {
    return apiRequest<Subcategory[]>(
      `/api/master/categories/${encodeURIComponent(code)}/subcategories`,
      {},
      { auth: false }
    );
  },

  getEmergencyContacts(params?: {
    municipalityId?: number | null;
    subdivisionId?: number | null;
    lat?: number | null;
    lng?: number | null;
    categoryCode?: string | null;
    includePending?: boolean;
  }): Promise<EmergencyContactsResponse> {
    const sp = new URLSearchParams();
    if (params?.municipalityId) sp.set('municipality_id', String(params.municipalityId));
    if (params?.subdivisionId) sp.set('subdivision_id', String(params.subdivisionId));
    if (params?.lat != null && params?.lng != null) {
      sp.set('lat', String(params.lat));
      sp.set('lng', String(params.lng));
    }
    if (params?.categoryCode) sp.set('category_code', params.categoryCode);
    if (params?.includePending) sp.set('include_pending', 'true');
    const qs = sp.toString();
    return apiRequest<EmergencyContactsResponse>(
      `/api/master/emergency-contacts${qs ? `?${qs}` : ''}`,
      {},
      { auth: false }
    );
  },

  getWards(municipalityId?: number | null): Promise<Ward[]> {
    const qs = municipalityId ? `?municipality_id=${municipalityId}` : '';
    return apiRequest<Ward[]>(`/api/master/wards${qs}`, {}, { auth: false });
  },

  resolveLocation(lat: number, lng: number): Promise<ResolveLocationResponse> {
    return apiRequest<ResolveLocationResponse>(
      `/api/master/resolve-location?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
      {},
      { auth: false }
    );
  },

  // Media upload (authenticated)
  uploadMedia(file: File, mediaStage: MediaStage = 'INTAKE'): Promise<MediaUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('media_stage', mediaStage);
    return apiRequest<MediaUploadResponse>('/api/media/upload', {
      method: 'POST',
      body: formData,
    });
  },

  // Complaints
  createComplaint(payload: {
    category_code: string;
    subcategory_id?: number | null;
    custom_issue_title?: string | null;
    title: string;
    description: string;
    latitude?: number | null;
    longitude?: number | null;
    landmark?: string | null;
    municipality_id?: number | null;
    ward_id?: number | null;
    is_emergency: boolean;
    is_sos_mode?: boolean;
    citizen_callback_phone?: string | null;
    checklist_responses: Record<string, unknown>;
    media_items: MediaAttachmentPayload[];
  }): Promise<CreateComplaintResponse> {
    return apiRequest<CreateComplaintResponse>('/api/complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getNearbyComplaints(params: {
    lat: number;
    lng: number;
    category_code?: string;
    radius_m?: number;
  }): Promise<NearbyComplaint[]> {
    const sp = new URLSearchParams();
    sp.set('lat', String(params.lat));
    sp.set('lng', String(params.lng));
    if (params.category_code) sp.set('category_code', params.category_code);
    sp.set('radius_m', String(params.radius_m ?? 50));
    return apiRequest<NearbyComplaint[]>(`/api/complaints/nearby?${sp.toString()}`, {}, { auth: false });
  },

  upvoteComplaint(ticketNo: string): Promise<UpvoteResponse> {
    return apiRequest<UpvoteResponse>(
      `/api/complaints/${encodeURIComponent(ticketNo)}/upvote`,
      { method: 'POST' }
    );
  },

  listComplaints(params?: {
    status?: string;
    category_code?: string;
    priority_band?: string;
    search?: string;
  }): Promise<ComplaintSummary[]> {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.set('status', params.status);
    if (params?.category_code) searchParams.set('category_code', params.category_code);
    if (params?.priority_band) searchParams.set('priority_band', params.priority_band);
    if (params?.search) searchParams.set('search', params.search);
    const qs = searchParams.toString();
    return apiRequest<ComplaintSummary[]>(`/api/complaints${qs ? `?${qs}` : ''}`);
  },

  getComplaint(complaintId: string): Promise<ComplaintDetail> {
    return apiRequest<ComplaintDetail>(`/api/complaints/${complaintId}`);
  },

  submitFeedback(
    complaintId: string,
    payload: { is_resolved: boolean; rating: number; comments?: string }
  ): Promise<{ feedback: unknown; complaint: { id: string; status: string; version: number } }> {
    return apiRequest(`/api/complaints/${complaintId}/feedback`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getNotificationSummary(limit = 25): Promise<NotificationSummaryResponse> {
    return apiRequest<NotificationSummaryResponse>(`/api/notifications/summary?limit=${limit}`);
  },

  // Voice Helpline & Token-Free Evidence Upload
  submitVoiceIntake(payload: VoiceIntakePayload): Promise<VoiceIntakeResponse> {
    return apiRequest<VoiceIntakeResponse>(
      '/api/voice/intake',
      { method: 'POST', body: JSON.stringify(payload) },
      { auth: false }
    );
  },

  lookupVoiceTicket(ticketNo: string): Promise<VoiceTicketLookup> {
    return apiRequest<VoiceTicketLookup>(
      `/api/voice/ticket/${encodeURIComponent(ticketNo)}`,
      {},
      { auth: false }
    );
  },

  uploadVoiceTicketEvidence(
    ticketNo: string,
    file: File,
    location?: { latitude?: number | null; longitude?: number | null; landmark?: string | null }
  ): Promise<VoiceEvidenceUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    if (location?.latitude != null && location?.longitude != null) {
      formData.append('latitude', String(location.latitude));
      formData.append('longitude', String(location.longitude));
    }
    if (location?.landmark && location.landmark.trim()) {
      formData.append('landmark', location.landmark.trim());
    }
    return apiRequest<VoiceEvidenceUploadResponse>(
      `/api/voice/ticket/${encodeURIComponent(ticketNo)}/evidence`,
      { method: 'POST', body: formData },
      { auth: false }
    );
  },
};
