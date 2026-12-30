export type RoleName =
  | 'CITIZEN'
  | 'MAIN_OFFICE'
  | 'SUBDIVISION'
  | 'LOCAL_TEAM'
  | 'SYSTEM_ADMIN';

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

export interface Municipality {
  id: number;
  code: string;
  name: string;
  district: string;
  is_active: boolean;
}

export interface Category {
  code: string;
  name: string;
  description: string | null;
  default_sla_hours: number;
  requires_completion_photo: boolean;
  requires_inspection_report: boolean;
  requires_official_doc: boolean;
  is_emergency_eligible: boolean;
  is_emergency_default?: boolean;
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

export interface Subdivision {
  id: number;
  municipality_id: number;
  municipality_code: string;
  municipality_name: string;
  zone_id: number;
  zone_code: string;
  zone_name: string;
  department_id: number;
  department_code: string;
  department_name: string;
  code: string;
  name: string;
  contact_phone: string | null;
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
  is_active: boolean;
}

export interface PriorityReason {
  category_code?: string;
  category_base_score?: number;
  base_severity?: number;
  subcategory_severity?: number;
  severity_used?: number;
  sla_urgency_bonus?: number;
  emergency_trigger_score?: number;
  emergency_triggers_matched?: string[];
  emergency_trigger_hits?: string[];
  proximity_exposure_bonus?: number;
  keyword_score?: number;
  matched_keywords?: string[];
  checklist_score?: number;
  checklist_factors?: string[];
  duplicate_count?: number;
  duplicate_boost?: number;
  duplicate_boost_capped?: boolean;
  emergency_floor_boost?: number;
  emergency_boost?: number;
  emergency_override?: boolean;
  is_sos_mode?: boolean;
  emergency_reason?: string | null;
  fast_track_tier?: string;
  pre_cap_total?: number;
  capped_at_100?: boolean;
  final_score?: number;
  priority_band?: PriorityBand;
  factors?: string[];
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

export interface ChecklistQuestion {
  id?: string;
  key?: string;
  label: string;
  label_ta?: string | null;
  type?: 'boolean' | 'select' | 'number' | 'text';
  required?: boolean;
  options?: string[];
  isEmergencyTrigger?: boolean;
  emergency_trigger?: boolean;
}

export interface ComplaintMessage {
  id: string;
  complaint_id: string;
  sender_id: string | null;
  sender_name: string | null;
  sender_role: RoleName;
  message_type: 'OFFICIAL_UPDATE' | 'INFO_REQUEST' | 'INTERNAL_NOTE';
  body: string;
  visible_to_citizen: boolean;
  created_at: string;
}

export interface NearbyDuplicateCandidate {
  complaint_id: string;
  ticket_no: string;
  title: string;
  status: string;
  priority_band: PriorityBand;
  priority_score: number;
  subcategory_id: number | null;
  subcategory_name: string | null;
  subcategory_match: boolean;
  landmark: string | null;
  created_at: string | null;
  distance_meters: number | null;
  similarity_score: number;
  score_breakdown: {
    distance_meters?: number | null;
    radius_meters?: number;
    spatial_score?: number | null;
    text_score?: number;
    token_jaccard?: number;
    sequence_ratio?: number;
    subcategory_match?: boolean;
    combined_score?: number;
  };
  existing_link_id: string | null;
  existing_link_status: string | null;
}

export interface NearbyDuplicatesResponse {
  complaint_id: string;
  ticket_no: string;
  radius_meters: number;
  window_days: number;
  has_gps: boolean;
  candidates: NearbyDuplicateCandidate[];
}

export interface ComplaintSummary {
  id: string;
  ticket_no: string;
  citizen_id: string | null;
  channel: 'WEB' | 'VOICE_BOT';
  category_code: string;
  category_name?: string;
  subcategory_id: number | null;
  subcategory_code?: string | null;
  subcategory_name?: string | null;
  title: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  landmark: string | null;
  municipality_id: number | null;
  municipality_code?: string | null;
  municipality_name?: string | null;
  zone_id: number | null;
  zone_code?: string | null;
  zone_name?: string | null;
  ward_id: number | null;
  ward_number?: number | null;
  ward_name?: string | null;
  department_id: number | null;
  department_name?: string | null;
  subdivision_id: number | null;
  subdivision_code?: string | null;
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
  priority_reason: PriorityReason;
  checklist_responses: Record<string, unknown>;
  deadline_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  is_overdue?: boolean;
}

export interface ComplaintMediaItem {
  id: string;
  uploaded_by_name?: string | null;
  media_stage: 'INTAKE' | 'INSPECTION' | 'COMPLETION' | 'OFFICIAL_DOC';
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

export interface StatusHistoryItem {
  id: string;
  from_status: string | null;
  to_status: string;
  changed_by_name: string | null;
  changed_role: string | null;
  reason: string | null;
  created_at: string;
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

export interface ComplaintLinkDetail {
  id: string;
  primary_complaint_id: string;
  primary_ticket_no: string;
  primary_title: string;
  primary_status: string;
  linked_complaint_id: string;
  linked_ticket_no: string;
  linked_title: string;
  linked_status: string;
  link_type: string;
  similarity_score: number | null;
  score_breakdown: {
    distance_meters?: number | null;
    radius_meters?: number;
    spatial_score?: number | null;
    text_score?: number;
    token_jaccard?: number;
    sequence_ratio?: number;
    combined_score?: number;
  } | null;
  status: 'SUGGESTED' | 'CONFIRMED' | 'DISMISSED';
  reviewed_by_name: string | null;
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

export interface CitizenFeedbackItem {
  id: string;
  citizen_name: string | null;
  is_resolved: boolean;
  rating: number;
  comments: string | null;
  created_at: string;
}

export interface AllowedTransition {
  to_status: string;
  requires_reason: boolean;
  requires_proof_check: boolean;
}

export interface ComplaintDetail extends ComplaintSummary {
  default_sla_hours?: number;
  requires_completion_photo?: boolean;
  requires_inspection_report?: boolean;
  requires_official_doc?: boolean;
  department_code?: string | null;
  citizen_email?: string | null;
  citizen_phone?: string | null;
  checklist_schema?: ChecklistQuestion[];
  media: ComplaintMediaItem[];
  status_history: StatusHistoryItem[];
  assignment_history: AssignmentHistoryItem[];
  complaint_links: ComplaintLinkDetail[];
  verification_reports: VerificationReportItem[];
  citizen_feedback: CitizenFeedbackItem[];
  messages?: ComplaintMessage[];
  allowed_transitions: AllowedTransition[];
}

export interface DashboardAnalytics {
  total: number;
  open: number;
  urgent: number;
  overdue: number;
  closed: number;
  blocked?: number;
  pending_verification: number;
  duplicate_linked: number;
  pending_emergency_approvals?: number;
  sla_compliance_pct: number;
  avg_citizen_rating: number | null;
  feedback_count: number;
  blocked_holds?: Array<{
    id: string;
    ticket_no: string;
    title: string;
    priority_band: PriorityBand;
    priority_score: number;
    is_emergency: boolean;
    blocker_reason: string;
    subdivision_name: string | null;
    ward_number: number | null;
    ward_name: string | null;
    updated_at: string | null;
  }>;
  by_category: Array<{
    category_code: string;
    category_name: string;
    total: number;
    open: number;
    urgent: number;
    overdue: number;
  }>;
  by_status: Array<{
    status: string;
    count: number;
  }>;
  subdivision_workload: Array<{
    subdivision_id: number;
    subdivision_code: string;
    subdivision_name: string;
    zone_name?: string | null;
    department_name: string;
    total_count: number;
    open_count: number;
    urgent_count: number;
    overdue_count: number;
    closed_count?: number;
    avg_resolution_hours?: number | null;
    sla_compliance_pct?: number;
  }>;
}

export interface SlaEscalationResponse {
  checked_at: string;
  overdue_count: number;
  alerts_logged: number;
  overdue_complaints: Array<{
    id: string;
    ticket_no: string;
    title: string;
    category_code: string;
    category_name: string;
    status: string;
    is_emergency: boolean;
    priority_score: number;
    priority_band: PriorityBand;
    municipality_name: string | null;
    ward_number: number | null;
    ward_name: string | null;
    subdivision_name: string | null;
    assigned_team_name: string | null;
    deadline_at: string | null;
    hours_overdue: number;
  }>;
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
  severity: 'urgent' | 'action' | 'info';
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

export interface DemoMainOfficeAccount {
  email: string;
  full_name: string;
  role: 'SYSTEM_ADMIN' | 'MAIN_OFFICE';
  municipality_id: number | null;
  municipality_code: string;
  municipality_name: string;
  district: string;
}

export interface DemoMainOfficeDirectory {
  portal: 'main_office';
  demo_mode: boolean;
  system_admin: DemoMainOfficeAccount | null;
  accounts: DemoMainOfficeAccount[];
}

export type StaffRoleName = 'SYSTEM_ADMIN' | 'MAIN_OFFICE' | 'SUBDIVISION' | 'LOCAL_TEAM';
export type CreatableStaffRole = 'MAIN_OFFICE' | 'SUBDIVISION' | 'LOCAL_TEAM';

export interface StaffUser {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: StaffRoleName;
  municipality_id: number | null;
  municipality_code: string | null;
  municipality_name: string | null;
  subdivision_id: number | null;
  subdivision_code: string | null;
  subdivision_name: string | null;
  local_team_id: number | null;
  local_team_name: string | null;
  is_active: boolean;
  created_at: string;
}

export interface StaffListResponse {
  items: StaffUser[];
  total: number;
  demo_mode: boolean;
  scope_municipality_id: number | null;
  counts_by_role: Record<string, number>;
}
