export type RoleName =
  | 'CITIZEN'
  | 'MAIN_OFFICE'
  | 'SUBDIVISION'
  | 'LOCAL_TEAM'
  | 'SYSTEM_ADMIN';

export type MediaStage = 'INTAKE' | 'INSPECTION' | 'COMPLETION' | 'OFFICIAL_DOC';

export type PriorityBand = 'URGENT' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: RoleName;
  municipality_id: number | null;
  subdivision_id: number | null;
  local_team_id: number | null;
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in_minutes: number;
  user: UserProfile;
}

export interface GeoJsonPolygon {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: number[][][];
}

export interface Ward {
  id: number;
  municipality_id: number;
  municipality_code: string;
  municipality_name: string;
  zone_id: number;
  zone_code: string;
  zone_name: string;
  ward_number: number;
  name: string;
  gps_buffer_meters: number;
  boundary_geojson: GeoJsonPolygon;
  center_lat: number | null;
  center_lng: number | null;
}

export interface LocalTeam {
  id: number;
  subdivision_id: number;
  subdivision_code: string;
  subdivision_name: string;
  municipality_id: number;
  name: string;
  specialty: string | null;
  max_daily_tasks: number;
  open_tasks_count?: number;
  is_active: boolean;
}

export interface MediaUploadResponse {
  storage_bucket: string;
  object_key: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  media_stage: MediaStage;
  storage_provider: 'supabase' | 'local';
  preview_url: string;
  capture_lat?: number | null;
  capture_lng?: number | null;
  captured_at?: string | null;
}

export interface ComplaintMediaItem {
  id: string;
  complaint_id?: string;
  uploaded_by_name?: string | null;
  media_stage: MediaStage;
  storage_bucket: string;
  object_key: string;
  file_name: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  is_restricted?: boolean;
  capture_lat?: number | null;
  capture_lng?: number | null;
  captured_at?: string | null;
  created_at: string;
  preview_url: string;
}

export interface EmergencyContact {
  id: number;
  municipality_id: number | null;
  municipality_code: string | null;
  municipality_name: string | null;
  subdivision_id: number | null;
  subdivision_code: string | null;
  subdivision_name: string | null;
  office_level: 'MAIN_OFFICE' | 'SUBDIVISION';
  category_code: string | null;
  wing_name: string;
  contact_person: string | null;
  phone_number: string;
  notes: string | null;
  is_active: boolean;
  approval_status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  submitted_by: string | null;
  approved_by: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface EmergencyContactsResponse {
  main_office_contacts: EmergencyContact[];
  subdivision_contacts: EmergencyContact[];
  contacts: EmergencyContact[];
  resolved_municipality_id: number | null;
  resolved_municipality_name: string | null;
  resolved_subdivision_id: number | null;
  resolved_subdivision_name: string | null;
}

export interface ComplaintSummary {
  id: string;
  ticket_no: string;
  channel: 'WEB' | 'VOICE_BOT';
  category_code: string;
  category_name?: string;
  subcategory_name?: string | null;
  title: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  landmark: string | null;
  municipality_id: number | null;
  municipality_code?: string | null;
  municipality_name?: string | null;
  zone_name?: string | null;
  ward_number?: number | null;
  ward_name?: string | null;
  department_name?: string | null;
  subdivision_id: number | null;
  subdivision_name?: string | null;
  assigned_team_id: number | null;
  assigned_team_name?: string | null;
  citizen_name?: string | null;
  status: string;
  blocker_reason?: string | null;
  is_emergency: boolean;
  is_fire_service?: boolean;
  is_sos_mode?: boolean;
  citizen_callback_phone?: string | null;
  upvote_count?: number;
  priority_score: number;
  priority_band: PriorityBand;
  priority_reason?: {
    fast_track_tier?: string;
    emergency_reason?: string | null;
    is_sos_mode?: boolean;
  };
  checklist_responses: Record<string, unknown>;
  deadline_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  is_overdue?: boolean;
}

export interface StatusHistoryItem {
  id: string;
  from_status: string | null;
  to_status: string;
  changed_by_name: string | null;
  changed_role: string | null;
  reason: string | null;
  created_at: string;
}

export interface VerificationReportItem {
  id: string;
  complaint_id: string;
  submitted_by_name: string | null;
  subdivision_name: string | null;
  inspection_notes: string | null;
  work_summary: string;
  verified_by_name: string | null;
  verification_status: 'PENDING' | 'VERIFIED' | 'RETURNED_FOR_REWORK';
  review_remarks: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface AllowedTransition {
  to_status: string;
  requires_reason: boolean;
  requires_proof_check: boolean;
}

export interface AssignmentHistoryItem {
  id: string;
  assigned_by_name: string | null;
  subdivision_id: number | null;
  subdivision_name: string | null;
  local_team_id: number | null;
  local_team_name: string | null;
  approved_deadline_at: string | null;
  action_type?: 'ASSIGNED' | 'REASSIGNED';
  reason: string | null;
  created_at: string;
}

export interface ComplaintDetail extends ComplaintSummary {
  requires_completion_photo?: boolean;
  requires_inspection_report?: boolean;
  requires_official_doc?: boolean;
  citizen_phone?: string | null;
  citizen_email?: string | null;
  media: ComplaintMediaItem[];
  status_history: StatusHistoryItem[];
  assignment_history?: AssignmentHistoryItem[];
  verification_reports: VerificationReportItem[];
  allowed_transitions: AllowedTransition[];
}

export interface NotificationScope {
  role: RoleName;
  is_statewide: boolean;
  municipality_id: number | null;
  municipality_code: string | null;
  municipality_name: string | null;
  subdivision_id: number | null;
  subdivision_code: string | null;
  subdivision_name: string | null;
  local_team_id: number | null;
  local_team_name: string | null;
  scope_label: string;
}

export interface NotificationItem {
  event_id: string;
  complaint_id: string | null;
  ticket_no: string;
  event_type: string;
  severity: 'info' | 'action' | 'urgent';
  title: string;
  preview: string;
  actor_name: string;
  action_path: string;
  created_at: string;
}

export interface NotificationSummaryResponse {
  generated_at: string;
  role: RoleName;
  scope: NotificationScope;
  scope_label: string;
  items: NotificationItem[];
}

export interface DemoSubdivisionAccount {
  email: string;
  full_name: string;
  role: 'SUBDIVISION' | 'LOCAL_TEAM';
  municipality_id: number;
  municipality_code: string;
  municipality_name: string;
  subdivision_id: number;
  subdivision_name: string;
  local_team_id: number | null;
  local_team_name: string | null;
}

export interface DemoSubdivisionEntry {
  subdivision_id: number;
  subdivision_code: string;
  subdivision_name: string;
  zone_name: string;
  department_code: string;
  department_name: string;
  supervisor: DemoSubdivisionAccount | null;
  teams: DemoSubdivisionAccount[];
}

export interface DemoSubdivisionMunicipality {
  municipality_id: number;
  municipality_code: string;
  municipality_name: string;
  district: string;
  subdivisions: DemoSubdivisionEntry[];
}

export interface DemoSubdivisionDirectory {
  portal: 'subdivision';
  demo_mode: boolean;
  municipality_count: number;
  subdivision_count: number;
  team_count: number;
  municipalities: DemoSubdivisionMunicipality[];
}
