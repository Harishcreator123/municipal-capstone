import type {
  AuthResponse,
  Category,
  ComplaintDetail,
  ComplaintMessage,
  ComplaintSummary,
  CreatableStaffRole,
  DashboardAnalytics,
  DemoMainOfficeDirectory,
  EmergencyContact,
  EmergencyContactsResponse,
  LocalTeam,
  Municipality,
  NearbyDuplicatesResponse,
  NotificationSummaryResponse,
  SlaEscalationResponse,
  StaffListResponse,
  StaffUser,
  Subdivision,
  UserProfile,
  Ward,
} from '../types/api';

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'https://municipal-capstone-api.vercel.app'
).replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'mpmrs_main_office_token';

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
      `Unable to reach Multi-Portal Municipal Routing System API at ${API_BASE_URL}. Ensure the FastAPI server is running.`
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

  getDemoDirectory(): Promise<DemoMainOfficeDirectory> {
    return apiRequest<DemoMainOfficeDirectory>(
      '/api/auth/demo-directory?portal=main_office',
      {},
      { auth: false }
    );
  },

  // Analytics & SLA
  getDashboardAnalytics(municipalityId?: number | null): Promise<DashboardAnalytics> {
    const qs = municipalityId ? `?municipality_id=${municipalityId}` : '';
    return apiRequest<DashboardAnalytics>(`/api/analytics/dashboard${qs}`);
  },

  checkSlaEscalations(municipalityId?: number | null): Promise<SlaEscalationResponse> {
    const qs = municipalityId ? `?municipality_id=${municipalityId}` : '';
    return apiRequest<SlaEscalationResponse>(`/api/sla/check-escalations${qs}`, {
      method: 'POST',
    });
  },

  // Master data
  getMunicipalities(): Promise<Municipality[]> {
    return apiRequest<Municipality[]>('/api/master/municipalities', {}, { auth: false });
  },

  getCategories(): Promise<Category[]> {
    return apiRequest<Category[]>('/api/master/categories', {}, { auth: false });
  },

  getWards(municipalityId?: number | null): Promise<Ward[]> {
    const qs = municipalityId ? `?municipality_id=${municipalityId}` : '';
    return apiRequest<Ward[]>(`/api/master/wards${qs}`, {}, { auth: false });
  },

  getSubdivisions(municipalityId?: number | null): Promise<Subdivision[]> {
    const qs = municipalityId ? `?municipality_id=${municipalityId}` : '';
    return apiRequest<Subdivision[]>(`/api/master/subdivisions${qs}`, {}, { auth: false });
  },

  getTeams(params?: {
    municipalityId?: number | null;
    subdivisionId?: number | null;
  }): Promise<LocalTeam[]> {
    const sp = new URLSearchParams();
    if (params?.municipalityId) sp.set('municipality_id', String(params.municipalityId));
    if (params?.subdivisionId) sp.set('subdivision_id', String(params.subdivisionId));
    const qs = sp.toString();
    return apiRequest<LocalTeam[]>(`/api/master/teams${qs ? `?${qs}` : ''}`, {}, { auth: false });
  },

  // Live Two-Tier Emergency Control Room Contacts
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

  approveEmergencyContact(
    contactId: number,
    payload?: { action?: 'APPROVED' | 'REJECTED'; notes?: string | null }
  ): Promise<EmergencyContact> {
    return apiRequest<EmergencyContact>(`/api/master/emergency-contacts/${contactId}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload || { action: 'APPROVED' }),
    });
  },

  // Complaints Triage & Governance
  listComplaints(params?: {
    status?: string;
    category_code?: string;
    priority_band?: string;
    municipality_id?: number | null;
    search?: string;
  }): Promise<ComplaintSummary[]> {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.category_code) sp.set('category_code', params.category_code);
    if (params?.priority_band) sp.set('priority_band', params.priority_band);
    if (params?.municipality_id) sp.set('municipality_id', String(params.municipality_id));
    if (params?.search) sp.set('search', params.search);
    const qs = sp.toString();
    return apiRequest<ComplaintSummary[]>(`/api/complaints${qs ? `?${qs}` : ''}`);
  },

  getComplaint(complaintId: string): Promise<ComplaintDetail> {
    return apiRequest<ComplaintDetail>(`/api/complaints/${complaintId}`);
  },

  assignComplaint(
    complaintId: string,
    payload: {
      subdivision_id: number;
      local_team_id?: number | null;
      approved_deadline_at?: string | null;
      reason?: string | null;
      expected_version?: number;
    }
  ): Promise<{
    complaint: { id: string; status: string; version: number };
    is_reassignment?: boolean;
  }> {
    return apiRequest(`/api/complaints/${complaintId}/assign`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  transitionStatus(
    complaintId: string,
    payload: {
      to_status: string;
      expected_version: number;
      reason?: string | null;
    }
  ): Promise<{ id: string; ticket_no: string; status: string; version: number }> {
    return apiRequest(`/api/complaints/${complaintId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  reviewVerificationReport(
    complaintId: string,
    reportId: string,
    payload: {
      verification_status: 'VERIFIED' | 'RETURNED_FOR_REWORK';
      review_remarks?: string | null;
      move_to_citizen_confirmation?: boolean;
    }
  ): Promise<{ verification_report: unknown; complaint: { id: string; status: string; version: number } }> {
    return apiRequest(`/api/complaints/${complaintId}/verification/${reportId}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  reviewDuplicateLink(
    complaintId: string,
    linkId: string,
    payload: { action: 'CONFIRMED' | 'DISMISSED'; reason?: string | null }
  ): Promise<{ link: unknown; linked_complaint: unknown }> {
    return apiRequest(`/api/complaints/${complaintId}/links/${linkId}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  findNearbyDuplicates(
    complaintId: string,
    params?: { radius_m?: number; window_days?: number }
  ): Promise<NearbyDuplicatesResponse> {
    const sp = new URLSearchParams();
    if (params?.radius_m) sp.set('radius_m', String(params.radius_m));
    if (params?.window_days) sp.set('window_days', String(params.window_days));
    const qs = sp.toString();
    return apiRequest<NearbyDuplicatesResponse>(
      `/api/complaints/${complaintId}/duplicates/nearby${qs ? `?${qs}` : ''}`
    );
  },

  mergeDuplicate(
    complaintId: string,
    payload: { child_complaint_id: string; confirm: boolean; reason?: string | null }
  ): Promise<{ link: unknown; linked_complaint: { id: string; ticket_no: string; status: string } }> {
    return apiRequest(`/api/complaints/${complaintId}/duplicates/merge`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  postComplaintMessage(
    complaintId: string,
    payload: {
      body: string;
      message_type: 'OFFICIAL_UPDATE' | 'INFO_REQUEST' | 'INTERNAL_NOTE';
      visible_to_citizen: boolean;
    }
  ): Promise<ComplaintMessage> {
    return apiRequest<ComplaintMessage>(`/api/complaints/${complaintId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getNotificationSummary(limit = 25): Promise<NotificationSummaryResponse> {
    return apiRequest<NotificationSummaryResponse>(`/api/notifications/summary?limit=${limit}`);
  },

  // Staff & Offices Management
  listStaffUsers(params?: {
    municipality_id?: number | null;
    role?: string | null;
    search?: string | null;
    include_inactive?: boolean;
  }): Promise<StaffListResponse> {
    const sp = new URLSearchParams();
    if (params?.municipality_id) sp.set('municipality_id', String(params.municipality_id));
    if (params?.role) sp.set('role', params.role);
    if (params?.search) sp.set('search', params.search);
    if (params?.include_inactive === false) sp.set('include_inactive', 'false');
    const qs = sp.toString();
    return apiRequest<StaffListResponse>(`/api/staff/users${qs ? `?${qs}` : ''}`);
  },

  createStaffUser(payload: {
    full_name: string;
    email: string;
    phone?: string | null;
    password: string;
    role: CreatableStaffRole;
    municipality_id?: number | null;
    subdivision_id?: number | null;
    local_team_id?: number | null;
  }): Promise<StaffUser> {
    return apiRequest<StaffUser>('/api/staff/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateStaffUser(
    userId: string,
    payload: {
      full_name?: string;
      phone?: string | null;
      is_active?: boolean;
      subdivision_id?: number | null;
      local_team_id?: number | null;
    }
  ): Promise<StaffUser> {
    return apiRequest<StaffUser>(`/api/staff/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
};
