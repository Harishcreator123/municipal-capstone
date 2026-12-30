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
  default_landmark?: string | null;
  role: RoleName;
  municipality_id: number | null;
  subdivision_id: number | null;
  local_team_id: number | null;
  has_password?: boolean;
  auth_provider?: 'GOOGLE' | 'EMAIL';
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in_minutes: number;
  user: UserProfile;
}

export interface RequestOtpResponse {
  message: string;
  email: string;
  expires_in_seconds: number;
  delivery_mode: 'SMTP';
}

export interface Municipality {
  id: number;
  code: string;
  name: string;
  district: string;
  is_active: boolean;
  center_lat?: number | null;
  center_lng?: number | null;
  created_at: string;
}

export interface ResolveLocationResponse {
  matched: boolean;
  source: 'WARD_POLYGON' | 'NEAREST_CITY' | 'OUTSIDE_SERVICE_AREA';
  distance_meters: number | null;
  municipality: {
    id: number;
    code: string;
    name: string;
    district: string;
    center_lat: number | null;
    center_lng: number | null;
  } | null;
  ward: {
    id: number;
    ward_number: number;
    name: string;
    zone_id: number;
    zone_code: string;
    zone_name: string;
  } | null;
}

export interface ChecklistQuestion {
  id?: string;
  key?: string;
  label: string;
  label_ta?: string | null;
  type: 'boolean' | 'select' | 'number' | 'text';
  required?: boolean;
  options?: string[];
  options_ta?: string[];
  isEmergencyTrigger?: boolean;
  emergency_trigger?: boolean;
  priorityWeight?: number;
  priority_weight?: number;
}

export interface Subcategory {
  id: number;
  category_code: string;
  subcategory_code?: string | null;
  name: string;
  name_ta?: string | null;
  description_ta?: string | null;
  default_severity: number;
  sla_hours?: number;
  is_active: boolean;
  checklist_questions?: ChecklistQuestion[];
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

export interface ChecklistTemplate {
  id: number;
  category_code: string;
  subcategory_id: number | null;
  schema_version: number;
  questions_json: ChecklistQuestion[];
  is_active: boolean;
}

export interface Category {
  code: string;
  name: string;
  description: string | null;
  name_ta?: string | null;
  description_ta?: string | null;
  duplicate_radius_meters: number;
  duplicate_window_days: number;
  similarity_threshold: number;
  default_sla_hours: number;
  requires_completion_photo: boolean;
  requires_inspection_report: boolean;
  requires_official_doc: boolean;
  is_emergency_eligible: boolean;
  is_emergency_default?: boolean;
  subcategories: Subcategory[];
  checklist_templates: ChecklistTemplate[];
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

export interface MediaUploadResponse {
  storage_bucket: string;
  object_key: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  media_stage: MediaStage;
  storage_provider: 'supabase' | 'local';
  preview_url: string;
}

export interface MediaAttachmentPayload {
  media_stage: MediaStage;
  storage_bucket: string;
  object_key: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  is_restricted?: boolean;
}

export interface ComplaintMediaItem {
  id: string;
  complaint_id?: string;
  uploaded_by?: string | null;
  uploaded_by_name?: string | null;
  media_stage: MediaStage;
  storage_bucket: string;
  object_key: string;
  file_name: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  is_restricted?: boolean;
  created_at: string;
  preview_url: string;
}

export interface PriorityReason {
  category_code?: string;
  category_base_score?: number;
  sla_urgency_bonus?: number;
  keyword_score?: number;
  matched_keywords?: string[];
  checklist_score?: number;
  checklist_factors?: string[];
  duplicate_count?: number;
  duplicate_boost?: number;
  emergency_override?: boolean;
  emergency_reason?: string | null;
  final_score?: number;
  priority_band?: PriorityBand;
  factors?: string[];
}

export interface DaaRoutingSummary {
  routing_method: string;
  distance_meters: number | null;
  municipality_id: number | null;
  municipality_code: string | null;
  municipality_name: string | null;
  zone_id: number | null;
  zone_code: string | null;
  zone_name: string | null;
  ward_id: number | null;
  ward_number: number | null;
  ward_name: string | null;
  department_id: number | null;
  department_code: string | null;
  department_name: string | null;
  subdivision_id: number | null;
  subdivision_code: string | null;
  subdivision_name: string | null;
  recommended_team_id: number | null;
  recommended_team_name: string | null;
  recommended_team_open_load: number | null;
}

export interface DuplicateCandidate {
  link_id: string | null;
  primary_complaint_id: string;
  primary_ticket_no: string;
  primary_title: string;
  linked_complaint_id: string;
  similarity_score: number;
  score_breakdown: {
    distance_meters?: number | null;
    spatial_score?: number | null;
    text_score?: number;
    combined_score?: number;
  };
  status: string;
}

export interface ComplaintSummary {
  id: string;
  ticket_no: string;
  citizen_id: string | null;
  channel: 'WEB' | 'VOICE_BOT';
  category_code: string;
  category_name?: string;
  subcategory_id: number | null;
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
  is_emergency: boolean;
  is_fire_service?: boolean;
  is_sos_mode?: boolean;
  citizen_callback_phone?: string | null;
  upvote_count?: number;
  priority_score: number;
  priority_band: PriorityBand;
  priority_reason: PriorityReason;
  recomplaint_parent_id: string | null;
  checklist_responses: Record<string, unknown>;
  deadline_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  is_overdue?: boolean;
}

export interface CreateComplaintResponse {
  complaint: ComplaintSummary;
  daa_routing: DaaRoutingSummary;
  duplicate_candidates: DuplicateCandidate[];
  media: ComplaintMediaItem[];
}

export interface StatusHistoryItem {
  id: string;
  complaint_id: string;
  from_status: string | null;
  to_status: string;
  changed_by: string | null;
  changed_by_name: string | null;
  changed_role: string | null;
  reason: string | null;
  created_at: string;
}

export interface AssignmentHistoryItem {
  id: string;
  complaint_id: string;
  assigned_by: string | null;
  assigned_by_name: string | null;
  subdivision_id: number | null;
  subdivision_name: string | null;
  local_team_id: number | null;
  local_team_name: string | null;
  approved_deadline_at: string | null;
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
  score_breakdown: Record<string, unknown> | null;
  status: string;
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
  complaint_id: string;
  citizen_id: string | null;
  citizen_name: string | null;
  is_resolved: boolean;
  rating: number;
  comments: string | null;
  created_at: string;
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

export interface ComplaintDetail extends ComplaintSummary {
  default_sla_hours?: number;
  requires_completion_photo?: boolean;
  requires_inspection_report?: boolean;
  requires_official_doc?: boolean;
  department_code?: string | null;
  citizen_email?: string | null;
  citizen_phone?: string | null;
  media: ComplaintMediaItem[];
  status_history: StatusHistoryItem[];
  assignment_history: AssignmentHistoryItem[];
  complaint_links: ComplaintLinkDetail[];
  verification_reports: VerificationReportItem[];
  citizen_feedback: CitizenFeedbackItem[];
  messages?: ComplaintMessage[];
  allowed_transitions: Array<{
    to_status: string;
    requires_reason: boolean;
    requires_proof_check: boolean;
  }>;
}

export interface VoiceIntakePayload {
  caller_name: string;
  caller_phone: string;
  category_code: string;
  subcategory_id?: number | null;
  title: string;
  description: string;
  latitude?: number | null;
  longitude?: number | null;
  landmark?: string | null;
  municipality_id?: number | null;
  ward_id?: number | null;
  is_emergency?: boolean;
  checklist_responses?: Record<string, unknown>;
  needs_evidence_link?: boolean;
}

export interface VoiceIntakeResponse {
  complaint_id: string;
  ticket_no: string;
  channel: 'VOICE_BOT';
  status: string;
  priority_score: number;
  priority_band: PriorityBand;
  priority_reason: PriorityReason;
  routed_ward: {
    ward_id: number | null;
    ward_number: number | null;
    ward_name: string | null;
    zone_name: string | null;
    municipality_code: string | null;
    municipality_name: string | null;
    department_name: string | null;
    subdivision_name: string | null;
    routing_method: string;
  };
  evidence_upload_link: string | null;
  sms_preview: string;
  duplicate_candidates: DuplicateCandidate[];
  complaint: ComplaintSummary;
}

export interface VoiceTicketLookup {
  complaint_id: string;
  ticket_no: string;
  channel: 'WEB' | 'VOICE_BOT';
  category_code: string;
  category_name: string;
  subcategory_name: string | null;
  title: string;
  description: string;
  landmark: string | null;
  status: string;
  is_emergency: boolean;
  is_fire_service?: boolean;
  is_sos_mode?: boolean;
  citizen_callback_phone?: string | null;
  upvote_count?: number;
  priority_score: number;
  priority_band: PriorityBand;
  municipality_name: string | null;
  zone_name: string | null;
  ward_number: number | null;
  ward_name: string | null;
  subdivision_name: string | null;
  caller_name: string | null;
  caller_phone_masked: string | null;
  deadline_at: string | null;
  created_at: string | null;
  can_upload_evidence: boolean;
  existing_media: ComplaintMediaItem[];
}

export interface VoiceEvidenceUploadResponse {
  ticket_no: string;
  media: ComplaintMediaItem;
  location_updated: boolean;
  routed_ward: {
    ward_number: number | null;
    ward_name: string | null;
    subdivision_name: string | null;
    routing_method: string;
  } | null;
}

export interface NearbyComplaint {
  id: string;
  ticket_no: string;
  category_code: string;
  category_name: string;
  subcategory_name: string | null;
  title: string;
  description: string;
  status: string;
  priority_band: PriorityBand;
  is_emergency: boolean;
  distance_m: number;
  upvote_count: number;
  created_at: string;
}

export interface UpvoteResponse {
  id: string;
  ticket_no: string;
  status: string;
  upvote_count: number;
  priority_score: number;
  priority_band: PriorityBand;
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

export interface CitizenComplaintHint {
  has_info_request: boolean;
  latest_info_request_at: string | null;
  latest_info_request_preview: string | null;
  latest_update_at: string | null;
  latest_event_type: string | null;
}

export interface NotificationSummaryResponse {
  generated_at: string;
  role: RoleName;
  scope: NotificationScope;
  scope_label: string;
  items: NotificationItem[];
  complaint_hints?: Record<string, CitizenComplaintHint>;
}
