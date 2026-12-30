import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Languages } from 'lucide-react';

export type Language = 'en' | 'ta';

const LANG_STORAGE_KEY = 'mpmrs_lang';

const EN = {
  // Brand & Global
  brandPrefix: 'Multi-Portal Municipal',
  brandHighlight: 'Routing System',
  brandFull: 'Multi-Portal Municipal Routing System',
  citizenPortalSubtitle: 'Citizen Grievance Portal',
  footerText:
    'Multi-Portal Municipal Routing System • Statewide Portal for All 21 Tamil Nadu Municipal Corporations',
  restoringSession: 'Restoring citizen session...',

  // Navbar
  navReportIssue: 'Report Issue',
  navMyComplaints: 'My Complaints',
  navSignIn: 'Citizen Sign In',
  navSignOut: 'Sign Out',
  navProfileSettings: 'Profile Settings',

  // HomePage
  homeBadge: 'Multi-Portal Municipal Routing System — Statewide Citizen Web Portal',
  homeHeroTitle: 'Report civic issues in seconds. Track verified resolution live.',
  homeHeroSubtitle:
    'Automatic ward & office routing with live GPS, clear priority scoring, nearby duplicate checks, and citizen-verified closure across all 21 Tamil Nadu Municipal Corporations.',
  homeCtaReport: 'Report a Civic Issue',
  homeCtaMyTickets: 'View My Tickets',
  homeCtaSignIn: 'Citizen Sign In / Google Login',
  homeCard1Title: 'Automatic Ward & Office Routing',
  homeCard1Body:
    'Drop a pin or tap live GPS to automatically match your municipal corporation, ward, and local office—plus check for nearby duplicate reports.',
  homeCard2Title: 'Clear Priority & Time Limit (SLA)',
  homeCard2Body:
    'Every complaint gets a clear 0–100 priority score, instant URGENT fast-track for emergencies or fire hazards, and a live countdown timer.',
  homeCard3Title: 'Citizen-Verified Closure',
  homeCard3Body:
    'Field teams upload photo proof and Main Office checks it before asking you to confirm with a 1–5 star rating—or reopen right away if still not fixed.',

  // AuthPage
  authTitle: 'Citizen Grievance Access',
  authSubtitle:
    'Sign in with Google or your citizen account to report civic issues with GPS location, upload photos or documents, track live updates, and confirm when fixed.',
  authDemoHeading: 'Instant Demo Access',
  authDemoSub: 'Test immediately with the ready demo citizen account:',
  authDemoButton: '1-Click Demo Citizen Login',
  authSigningIn: 'Signing in...',
  authGoogleHeading: '1. Continue with Google (1-Click Gmail Sign-In)',
  authGoogleSub: 'Fastest option — sign in directly with your Google / Gmail account. No portal password needed.',
  authGoogleVerifying: 'Verifying Google account...',
  authGoogleLoading: 'Loading Google Sign-In...',
  authGoogleUnavailable:
    'Google Sign-In is unavailable offline. Use email login or Demo Citizen Login below.',
  authOrEmail: '2. Or Sign In with Email & Portal Password',
  authPortalPassNote:
    'Use your Municipal Portal password—not your Gmail account password. Signed in with Google before? Log in with Google above and set a portal password in Profile Settings.',
  authTabSignIn: 'Sign In',
  authTabRegister: 'Create Citizen Account',
  authEmailLabel: 'Email Address',
  authPasswordLabel: 'Municipal Portal Password',
  authPasswordMinLabel: 'Portal Password (min 8 chars)',
  authPasswordPlaceholder: 'Enter your Municipal Portal password',
  authPasswordCreatePlaceholder: 'Create a strong password',
  authFullNameLabel: 'Full Name',
  authFullNamePlaceholder: 'e.g. Kavya Krishnan',
  authPhoneLabel: 'Phone Number',
  authHomeMuniLabel: 'Home Municipal Corporation',
  authHomeMuniOptional: 'Select Corporation (optional)',
  authSignInSubmit: 'Sign In to Citizen Portal',
  authAuthenticating: 'Signing in...',
  authRegisterSubmit: 'Register & Continue',
  authCreatingAccount: 'Creating Account...',
  authChooseLang: 'Choose Language',
  staySignedInLabel: 'Stay signed in until I log out',
  staySignedInHint: 'Applies to both Continue with Google and Sign In with Email. Uncheck for Login Once (this tab only).',
  sessionBannerMessage:
    "You're signed in. Stay signed in on this device until logout, or keep this login for this tab only?",
  sessionBtnStay: 'Stay Signed In',
  sessionBtnOnce: 'Login Once (This Tab Only)',

  // Email OTP Registration & Post-OTP Password Setup
  authOtpStepAHint:
    'We will send a 1-time 6-digit verification code to confirm your email. Right after verifying, you can set a portal password for all future logins.',
  authSendOtpBtn: 'Send Verification OTP',
  authSendingOtpBtn: 'Sending OTP...',
  authOtpStepBTitle: 'Verify Your Email (6-Digit OTP)',
  authOtpSentTo: 'Verification code sent to',
  authOtpInputLabel: 'Enter 6-Digit Verification Code *',
  authOtpExpiresHint: 'Valid for 10 minutes • Up to 5 attempts',
  authVerifyOtpLoginBtn: 'Verify OTP & Login',
  authVerifyingOtpBtn: 'Verifying OTP...',
  authResendOtpBtn: 'Resend OTP',
  authResendInPrefix: 'Resend OTP in',
  authChangeEmailBtn: 'Change Email',
  authOtpLengthErr: 'Please enter all 6 numeric digits of the verification code.',
  authOtpVerifiedBadge: 'Email Verified • Signed In',
  authSetPassTitle: 'Set Your Portal Password for Future Logins',
  authSetPassDesc:
    'Your account is now verified and signed in! Set a portal password below so all future logins use Email + Portal Password without needing an OTP.',
  authSavePassContinueBtn: 'Save Password & Continue',
  authSkipForNowBtn: 'Skip for Now (Set Later in Profile)',
  authLiveSecurityHeading: 'Verified Citizen Access',
  authLiveSecurityBody:
    'Sign in instantly with Google or verify your email once with a 6-digit OTP to file grievances across all 21 Tamil Nadu Municipal Corporations.',

  // Status & Priority Badges
  status_SUBMITTED: 'Submitted',
  status_UNDER_REVIEW: 'Under Review',
  status_ASSIGNED: 'Assigned',
  status_ACCEPTED: 'Accepted',
  status_IN_PROGRESS: 'In Progress',
  status_BLOCKED: 'On Hold / Blocked',
  status_PENDING_VERIFICATION: 'Checking Completed Work',
  status_RETURNED_FOR_REWORK: 'Sent Back to Redo',
  status_VERIFIED: 'Verified by Office',
  status_AWAITING_CITIZEN_CONFIRMATION: 'Waiting for Your Confirmation',
  status_CLOSED: 'Closed',
  status_REOPENED: 'Reopened',
  status_CANCELLED: 'Cancelled',
  status_DUPLICATE_LINKED: 'Linked to Existing Report',
  priority_URGENT: 'URGENT',
  priority_CRITICAL: 'URGENT',
  priority_HIGH: 'HIGH',
  priority_MEDIUM: 'MEDIUM',
  priority_LOW: 'LOW',
  slaResolvedClosed: 'Resolved & Closed',
  slaStopped: 'Timer Stopped',
  slaNone: 'No Time Limit Set',
  slaOverduePrefix: 'Late by',
  slaLeftPrefix: 'Time Left:',

  // Map Picker
  mapUseLiveGps: 'Use Live Location',
  mapDetectingGps: 'Finding Live Location...',
  mapQuickPin: 'Quick pin:',
  mapClearPin: 'Clear pin',
  mapClickHint: 'Tap any blue ward area on the map, drop a pin, or tap Use Live Location.',
  mapGpsUnsupported: 'GPS location is not supported on this browser.',
  mapGpsAcquiring: 'Finding your live GPS location...',
  mapGpsLockedPrefix: 'Live GPS locked',
  mapGpsUnavailable: 'Could not read GPS. Tap anywhere on the map to drop a pin.',

  // SubmitComplaintPage — Top & SOS Mode
  submitPageTitle: 'Report a Municipal Issue',
  submitPageSubtitle:
    'Report problems across all 21 Tamil Nadu Municipal Corporations with simple questions, automatic live-GPS corporation detection, and 1-Tap Emergency SOS.',
  submitLoadingMaster: 'Loading 21 Tamil Nadu corporations, categories, and ward maps...',
  submitMasterErrTitle: 'Could not load categories and ward maps',

  sosBannerTitle: 'Emergency SOS — 1-Tap Call & Instant GPS Dispatch',
  sosBannerTitleActive: 'Emergency SOS — 1-Tap Call & Instant GPS Dispatch (ACTIVE)',
  sosBannerDesc:
    'Active fire, sparking live wire, gas leak, trapped person, or open manhole collapse? Switch to 1-Tap SOS Mode to call your local control room or send an instant GPS alert.',
  sosBannerDescActive:
    'Standard form hidden. Call your Municipal Main Office, Local Subdivision Office, 101, or 112 in 1 tap—or send an instant GPS SOS alert below without filling long questions.',
  sosBtnActivate: 'Open 1-Tap Emergency SOS',
  sosBtnExit: 'Exit SOS Mode — Use Standard Form',

  sosCallSectionTitle: '1-Tap Direct Emergency Call',
  sosCallSectionDesc: 'Call immediately in 1 tap — even before or without typing anything.',
  sosCall101: 'Call 101 (Fire)',
  sosCall112: 'Call 112 (Emergency)',
  sosLoadingContacts: 'Loading live Main Office & Local Office emergency numbers...',
  sosMainOfficeTitle: 'Municipal Main Office Emergency Number',
  sosSubdivisionTitle: 'Local / Subdivision Office Emergency Number',
  sosTapToCall: 'Tap to Call',
  sosNoLocalYet: 'Tap "Re-Lock Live GPS" below to load your local city and subdivision office numbers, or call 101 / 112 right now.',
  sosDetectedCorpPrefix: 'Showing live numbers for',
  sosDetectedSubPrefix: 'Local Office:',

  sosGpsTitle: 'Auto-Locked Live GPS Location',
  sosGpsLockingHint: 'Finding your exact live GPS coordinates automatically...',
  sosGpsLockedHintPrefix: 'Live GPS locked at',
  sosGpsAdjustHint: '— adjust pin on map if needed.',
  sosGpsFallbackHint: 'Allow GPS permission or tap the map below to mark the emergency spot.',
  sosGpsRelockBtn: 'Re-Lock Live GPS',
  sosGpsLockingBtn: 'Locking GPS...',
  sosLandmarkLabel: 'Optional 1-Line Landmark / Building / Floor',
  sosLandmarkPlaceholder: 'e.g. Opposite Apollo Clinic, 2nd Floor (optional if GPS locked)',

  sosTypeTitle: 'Tap Emergency Type & Confirm Callback Number',
  sosTypeSubtitle: 'Tap one pill below — no checklist questions or photo uploads required.',
  sosCallbackLabel: 'Citizen Callback Phone Number *',
  sosCallbackHelp:
    'Auto-filled from your profile when available. The duty officer will call this number right away.',
  sosSubmitBtn: 'Send 1-Tap SOS Alert Now',
  sosSubmittingBtn: 'Sending SOS Alert...',
  sosErrNoPhone: 'Please enter your callback phone number so the control room can call you back.',
  sosErrNoLoc: 'Please lock your Live GPS location, tap the map, or enter a 1-line landmark.',

  // Category H & Emergency Banners (Standard Form)
  catHBannerTitle: 'Category H Fire & Rescue — Immediate Emergency Dispatch',
  catHBannerDesc:
    'For life-threatening emergencies, call 101 (Fire) or 112 (Emergency) immediately before or after submitting.',
  catHUseSosBtn: 'Switch to 1-Tap SOS Mode',
  emergencyFastTrackTitle: 'CRITICAL FAST-TRACK Active — Immediate URGENT Priority',
  emergencyFastTrackDesc:
    'This report skips regular queues and flags at the top of the Main Office triage screen. For immediate danger, also call 112 or 101.',

  // Standard Form Steps
  step1Title: '1. Choose Issue Category (A–H)',
  step1Hint: 'Sets time limit (SLA), simple questions & proof needed',
  slaShortPrefix: 'SLA',
  slaTargetLabel: 'Target Time:',
  subcatLabel: 'Specific Problem Type',
  subcatPlaceholder: 'Select specific problem type...',
  severityWord: 'Severity',
  civicEmergencyTitle: 'Mark as Civic Emergency',
  civicEmergencyLockedH: 'Locked ON for Category H Fire & Emergency Rescue',
  civicEmergencyManual: 'Manually changed for this problem type',
  civicEmergencyAutoReset: 'Automatically resets when you change problem type',
  otherInputLabel: 'Type Your Unlisted Problem *',
  otherInputHelp:
    'Write the exact problem not shown in the list—it will be added to your report and checked for nearby duplicates.',
  otherInputPlaceholder: 'e.g. Broken roadside drain cover blocking rainwater at 3rd Cross Street',

  checklistTitleSuffix: 'Quick Questions',
  checklistHint: 'Emergency answers add +25 priority • Optional numbers can be left blank',
  checklistEmergencyBadge: 'Urgent (+25)',
  yesLabel: 'Yes',
  noLabel: 'No',
  chooseOption: 'Choose an option...',
  enterNumber: 'Enter number',
  enterDetails: 'Enter details',
  optionalLeaveBlank: 'Optional — leave blank if you do not know',

  step2Title: '2. Short Summary & Details',
  headlineLabel: 'Short Headline *',
  detailsLabel: 'More Details *',
  detailsPlaceholder:
    'Explain what is happening, how many days it has been like this, or if it is near a school or hospital...',

  step3TitlePrefix: '3. Add Proof',
  step3DocSuffix: 'Optional Official Document',
  step3PhotoSuffix: 'Photo or Video Proof',
  step3DescCatG:
    'Office Service (Category G): optionally attach a PDF or photo of your slip, receipt, or application copy.',
  step3DescCatH:
    'Fire & Rescue (Category H): only if safe from a distance, attach a photo or short video.',
  step3DescField:
    'Attach clear photos or short videos of the spot to help field crews fix it faster.',
  step3UploadDocBtn: 'Tap to attach optional document (PDF / Image)',
  step3UploadPhotoBtn: 'Tap to attach site photo or video',
  step3SupportsDoc: 'Supports PDF, JPG, PNG (up to 15 MB) — optional',
  step3SupportsMedia: 'Supports JPG, PNG, WebP, MP4, PDF (up to 15 MB)',

  step4Title: '4. Pin Spot on Municipal Map',
  allCorporationsPrefix: 'All Tamil Nadu Municipal Corporations',
  detectingCorpMsg: 'Finding your Tamil Nadu municipal corporation from GPS...',
  corpAutoCorrected: 'Corporation auto-updated from live GPS: ',
  corpAutoSelected: 'Corporation detected from live GPS: ',
  corpDetectedPin: 'Corporation detected from map pin: ',
  corpOutsideTitle: 'Outside Tamil Nadu Corporation Area',
  corpOutsideDesc:
    'This point is more than 35 km from all 21 Tamil Nadu Municipal Corporations. Pick a corporation manually or pin inside your city.',
  matchedWardPrefix: 'Matched Ward',
  routedCentralDesk: 'Routed to corporation central office',
  nearestCorpPrefix: 'Nearest corporation',
  exactWardMatch: 'Exact ward map match',

  checkingNearbyMsg: 'Checking for similar open reports within 50m...',
  similarNearbyTitle: 'Similar Open Issue Nearby',
  within50m: 'within 50m',
  supportInsteadHint: 'Tap +1 to support an existing ticket and raise its priority instead of filing twice!',
  awaySuffix: 'm away',
  supportsWord: 'support(s)',
  supportedBtn: 'Supported (+1)',
  supportExistingBtn: '+1 Me Too / Support Existing Ticket',

  manualLandmarkLabel: 'Landmark / Street Address',
  manualLandmarkPlaceholder: 'e.g. Opposite Panagal Park Bus Stop, North Usman Road',
  manualWardLabel: 'Manual Ward Choice (Optional if GPS pinned)',
  manualWardAutoOption: 'Auto-detect from GPS pin',

  submitFooterNote:
    'Automatically routes your report to the right corporation, ward, and local office with priority scoring.',
  submitBtnStandard: 'Submit Complaint',
  submitBtnEmergency: 'Submit Emergency Complaint',
  submitBtnFire: 'Submit Fire Emergency (Category H)',
  submitBtnBusy: 'Submitting...',

  // Result Card
  resultSosHeader: 'SOS FAST-TRACK ALERT SENT TO CONTROL ROOM',
  resultStdHeader: 'Complaint Registered & Routed Automatically',
  copyTicketNo: 'Copy Ticket No',
  copiedText: 'Copied!',
  resultSosNoticeTitle: 'Control Room Alerted • Keep Your Phone Ready for Immediate Callback',
  resultCallbackLabel: 'Callback Phone:',
  resultPriorityLabel: 'Priority Score',
  resultDeadlineLabel: 'Target Resolution Time',
  resultStatusLabel: 'Current Status',
  resultMethodLabel: 'Routing:',
  resultRoutingTitle: 'Automatic Office & Ward Routing',
  resultMuniZoneLabel: 'Corporation & Zone',
  resultWardLabel: 'Matched Ward',
  resultDeptSubLabel: 'Department & Subdivision Office',
  resultTeamLabel: 'Assigned Field Team',
  resultDupTitle: 'Possible Duplicate Reports Found Nearby',
  resultSubmitAnother: 'Report Another Issue',
  resultTrackLive: 'Track This Ticket Live',

  // MyComplaintsPage
  myTitle: 'My Civic Complaints',
  mySubtitle: 'Check live status updates, target deadlines, and confirm once your problem is fixed.',
  refreshBtn: 'Refresh',
  newGrievanceBtn: 'New Report',
  filterAll: 'All Tickets',
  filterConfirm: 'Needs Confirmation',
  filterActive: 'Active / Open',
  filterClosed: 'Closed',
  searchPlaceholder: 'Search ticket no or title...',
  searchBtn: 'Search',
  loadingComplaints: 'Loading your complaints...',
  noComplaintsTitle: 'No complaints found',
  noComplaintsSub: 'File a new municipal report or clear your filter to see all tickets.',
  categoryWord: 'Category',
  wardWord: 'Ward',
  filedWord: 'Filed',
  actionConfirmBadge: 'Action Needed: Confirm Resolution',
  viewDetailsBtn: 'View Details',

  // ComplaintDetailPage
  backToMyComplaints: 'Back to My Complaints',
  loadingTicketDetail: 'Loading ticket timeline & proof...',
  channelWord: 'Channel:',
  deadlineWord: 'Deadline:',
  submittedWord: 'Submitted:',
  confirmResTitle: 'Confirm Resolution & Rate Service',
  confirmResDesc:
    'Municipal officers have verified the completed work. Please check the proof photos below, rate the service (1–5 stars), and confirm if the issue is truly fixed.',
  ratingLabel: 'Service Quality Rating',
  remarksLabel: 'Your Comments (Optional to close, helpful if reopening)',
  remarksPlaceholder: 'Share feedback on the repair or explain what is still not fixed...',
  confirmClosedBtn: 'Confirm Fixed (Close Ticket)',
  reopenBtn: 'Not Fixed — Reopen Ticket',
  savingBtn: 'Saving...',
  feedbackClosedMsg: 'Thank you! Resolution confirmed and ticket marked CLOSED.',
  feedbackReopenedMsg: 'Ticket has been REOPENED and sent back to the Main Office.',
  timelineTitle: 'Live Status Timeline',
  eventsWord: 'updates',
  updatedByWord: 'Updated by',
  evidenceTitle: 'Uploaded Photos & Completion Proof',
  noMediaYet: 'No photos or files attached yet.',
  openLink: 'Open',
  verificationReportsTitle: 'Field Verification Reports',
  workSummaryLabel: 'Work Done:',
  inspectionNotesLabel: 'Inspection Notes:',
  mainOfficeRemarksLabel: 'Main Office Remarks:',
  yourFeedbackTitle: 'Your Feedback',
  confirmedResolvedLabel: 'Confirmed Fixed',
  reportedUnresolvedLabel: 'Marked Not Fixed (Reopened)',
  assignedOfficeTitle: 'Assigned Office & Field Team',
  muniWardLabel: 'Corporation & Ward',
  deptSubLabel: 'Department & Subdivision',
  localTeamLabel: 'Assigned Field Team',
  notDispatchedYet: 'Not assigned to a crew yet',
  incidentLocationTitle: 'Issue Location',
  noGpsRecorded: 'No GPS pin saved for this report.',
  linkedReportsTitle: 'Related / Duplicate Reports',
  officialUpdatesTitle: 'Official Updates from Municipal Office',
  officialUpdateBadge: 'Official Update',
  infoRequestBadge: 'Information Requested',
  webPortalChannel: 'Web Portal',
  mediaPreviewUnavailable: 'Image preview unavailable',

  // VoiceEvidenceUploadPage
  evidenceBanner:
    'Secure Helpline Proof Upload — No login needed to add photos, videos, or GPS location.',
  evidenceStep1: '1. Attach Photo or Video',
  evidenceStep2: '2. Pin GPS Location (Optional)',
  evidenceUploadBtn: 'Upload Photo & Location Proof',
  evidenceUploading: 'Uploading...',
  evidenceExisting: 'Attached Proof on Ticket',
  evidenceNotFound: 'Ticket Link Not Found',

  // Profile Settings Page
  profilePageTitle: 'Citizen Profile Settings',
  profilePageSubtitle:
    'Manage your contact details, emergency SOS callback phone, home municipal corporation, portal password, and language preferences.',
  profileBadgeGoogle: 'Google Linked',
  profileBadgeEmail: 'Email Account',
  profileBadgeHasPass: 'Portal Password Active',
  profileBadgeNoPass: 'No Portal Password Yet',

  profileSec1Title: '1. Personal & Civic Profile',
  profileSec1Desc:
    'Your mobile phone and default street address auto-fill when filing complaints or sending 1-Tap SOS emergency alerts.',
  profileReadOnlyEmail: 'Registered Email (Read-Only)',
  profileCallbackLabel: 'Mobile / Emergency Callback Phone Number',
  profileCallbackHint: 'Auto-filled automatically for 1-Tap Emergency SOS alerts so duty officers can call you right away.',
  profileHomeCorpLabel: 'Home Municipal Corporation (21 Tamil Nadu Cities)',
  profileHomeCorpNone: 'Select your home corporation...',
  profileLandmarkLabel: 'Default Street Address / Landmark (Optional)',
  profileLandmarkPlaceholder: 'e.g. 14, 2nd Cross Street, Near Panagal Park, T. Nagar',
  profileLandmarkHint: 'Saved to pre-fill your address faster when submitting new complaints.',
  profileSaveBtn: 'Save Profile Changes',
  profileSavingBtn: 'Saving Profile...',
  profileSavedSuccess: 'Profile settings updated successfully!',

  profileSec2Title: '2. Portal Password (This Website Only)',
  profileSec2Warning:
    'This password is only for logging into the Multi-Portal Municipal Routing System. Changing it here will NOT change your Gmail or Google password.',
  profileCreatePassTitle: 'Create Portal Password',
  profileCreatePassDesc:
    'Your account uses Google Sign-In and has no portal password yet. Set one below if you also want to sign in using your email and a portal password.',
  profileSetResetPassTitle: 'Set / Reset Portal Password',
  profileSetResetPassDesc:
    'You can set or reset your website-only portal password below without entering an old password. This only sets the login password for this municipal website and does not affect Gmail.',
  profileChangePassTitle: 'Change Portal Password',
  profileChangePassDesc:
    'Update your Municipal Portal password below. Your Google/Gmail password remains completely separate.',
  profileCurrentPassLabel: 'Current Portal Password *',
  profileNewPassLabel: 'New Portal Password (min 8 chars) *',
  profileConfirmPassLabel: 'Confirm New Portal Password *',
  profilePassPlaceholder: 'At least 8 characters',
  profilePassMismatch: 'New password and confirm password do not match.',
  profilePassTooShort: 'Portal password must be at least 8 characters.',
  profileCreatePassBtn: 'Create Portal Password',
  profileSetResetPassBtn: 'Save Portal Password',
  profileChangePassBtn: 'Update Portal Password',
  profilePassUpdating: 'Updating Password...',

  profileSec3Title: '3. Language & Alert Preferences',
  profileLangLabel: 'Portal Language',
  profileLangHint: 'Switches the entire Citizen Portal between simple English and natural Tamil (தமிழ்).',
  profileSmsToggleTitle: 'SMS Status & SLA Alerts',
  profileSmsToggleDesc: 'Receive SMS updates when your complaint is assigned, verified, or near SLA deadline.',
  profileEmailToggleTitle: 'Email Resolution Updates',
  profileEmailToggleDesc: 'Receive email summaries when field teams attach completion proof for your confirmation.',
  profilePrefsSaved: 'Notification preferences saved locally.',
  profileQuickActionsTitle: 'Quick Actions',

  // Notifications & Live Sync
  notifTitle: 'Updates & Alerts',
  notifMarkAllRead: 'Mark all as read',
  notifEmpty: 'You are all caught up — no new updates yet.',
  notifLoading: 'Checking for updates...',
  notifActionNeeded: 'Action Needed • New Message',
  notifNewUpdate: 'New Update',
  notifUpdatedJustNow: 'Updated just now',
  notifLiveSyncLabel: 'Auto-syncs every 25s',
  notifInfoBannerTitle: 'Municipal Office Requested Information',
  notifInfoBannerSub:
    'An officer posted a request for additional details on this ticket. Review the message below.',
  notifInfoBannerJump: 'View Official Message',
} as const;

export type TranslationKey = keyof typeof EN;

const TA: Record<TranslationKey, string> = {
  // Brand & Global
  brandPrefix: 'தமிழ்நாடு மாநகராட்சி',
  brandHighlight: 'புகார் வழித்தட தளம்',
  brandFull: 'தமிழ்நாடு மாநகராட்சி புகார் வழித்தட தளம்',
  citizenPortalSubtitle: 'பொதுமக்கள் புகார் தளம்',
  footerText:
    'தமிழ்நாடு மாநகராட்சி புகார் வழித்தட தளம் • தமிழ்நாட்டின் 21 மாநகராட்சிகளுக்கான ஒருங்கிணைந்த தளம்',
  restoringSession: 'உங்கள் கணக்கு இணைக்கப்படுகிறது...',

  // Navbar
  navReportIssue: 'புகார் அளிக்க',
  navMyComplaints: 'என் புகார்கள்',
  navSignIn: 'உள்நுழைக',
  navSignOut: 'வெளியேறு',
  navProfileSettings: 'சுயவிவர அமைப்புகள்',

  // HomePage
  homeBadge: 'தமிழ்நாடு மாநகராட்சி புகார் வழித்தட தளம் — பொதுமக்கள் இணையதளம்',
  homeHeroTitle: 'குடிமைப் பிரச்சனைகளை நொடிகளில் புகார் அளியுங்கள். தீர்வை நேரடியாக கண்காணியுங்கள்.',
  homeHeroSubtitle:
    'நேரடி GPS மூலம் தானியங்கி வார்டு & அலுவலகப் பிரிவு இணைப்பு, தெளிவான முன்னுரிமை மதிப்பெண், அருகிலுள்ள புகார் சரிபார்ப்பு மற்றும் தமிழ்நாட்டின் 21 மாநகராட்சிகளிலும் சரிபார்க்கப்பட்ட தீர்வு.',
  homeCtaReport: 'புதிய புகார் அளிக்க',
  homeCtaMyTickets: 'என் புகார்களைப் பார்க்க',
  homeCtaSignIn: 'உள்நுழைக / Google உள்நுழைவு',
  homeCard1Title: 'தானியங்கி வார்டு & அலுவலக இணைப்பு',
  homeCard1Body:
    'வரைபடத்தில் குறிக்கவும் அல்லது நேரடி GPS-ஐ அழுத்தவும் — உங்கள் மாநகராட்சி, வார்டு மற்றும் உள்ளூர் அலுவலகத்திற்கு புகார் தானாகச் செல்லும்.',
  homeCard2Title: 'தெளிவான முன்னுரிமை & கால அளவு (SLA)',
  homeCard2Body:
    'ஒவ்வொரு புகாருக்கும் 0–100 முன்னுரிமை மதிப்பெண், அவசர & தீ விபத்துகளுக்கு உடனடி முன்னுரிமை, மற்றும் நேரடி கால அளவு கண்காணிப்பு.',
  homeCard3Title: 'மக்கள் உறுதிப்படுத்தும் தீர்வு',
  homeCard3Body:
    'பணி முடிந்த புகைப்பட ஆதாரத்தை அலுவலகம் சரிபார்த்த பிறகு, 1–5 நட்சத்திர மதிப்பீடு அளித்து உறுதிப்படுத்தலாம் — தீர்க்கப்படாவிட்டால் உடனே மீண்டும் திறக்கலாம்.',

  // AuthPage
  authTitle: 'பொதுமக்கள் புகார் உள்நுழைவு',
  authSubtitle:
    'Google அல்லது உங்கள் கணக்கின் மூலம் உள்நுழைந்து, GPS இடத்துடன் புகார் அளிக்கவும், புகைப்படம்/ஆவணம் இணைக்கவும், நேரடி நிலையைப் பார்க்கவும்.',
  authDemoHeading: 'உடனடி டெமோ உள்நுழைவு',
  authDemoSub: 'தயார் நிலையில் உள்ள டெமோ கணக்கு மூலம் உடனே சோதிக்கலாம்:',
  authDemoButton: '1-கிளிக் டெமோ பொதுமக்கள் உள்நுழைவு',
  authSigningIn: 'உள்நுழைகிறது...',
  authGoogleHeading: '1. Google மூலம் தொடரவும் (1-கிளிக் Gmail உள்நுழைவு)',
  authGoogleSub: 'மிக எளிய வழி — உங்கள் Google / Gmail கணக்கு மூலம் நேரடியாக உள்நுழையலாம். தனிக் கடவுச்சொல் தேவையில்லை.',
  authGoogleVerifying: 'Google கணக்கு சரிபார்க்கப்படுகிறது...',
  authGoogleLoading: 'Google உள்நுழைவு ஏற்றப்படுகிறது...',
  authGoogleUnavailable:
    'இணையம் இல்லாததால் Google உள்நுழைவு கிடைக்கவில்லை. கீழே உள்ள மின்னஞ்சல் அல்லது டெமோ உள்நுழைவைப் பயன்படுத்தவும்.',
  authOrEmail: '2. அல்லது மின்னஞ்சல் & தள கடவுச்சொல் மூலம் உள்நுழைக',
  authPortalPassNote:
    'இந்த மாநகராட்சி தளத்திற்கான கடவுச்சொல்லைப் பயன்படுத்தவும் — உங்கள் Gmail கடவுச்சொல்லை அல்ல. முன்பு Google மூலம் உள்நுழைந்திருந்தால், மேலே Google மூலம் உள்நுழைந்து "சுயவிவர அமைப்புகள்" பக்கத்தில் தள கடவுச்சொல்லை உருவாக்கவும்.',
  authTabSignIn: 'உள்நுழைக',
  authTabRegister: 'புதிய கணக்கு உருவாக்கு',
  authEmailLabel: 'மின்னஞ்சல் முகவரி',
  authPasswordLabel: 'தள கடவுச்சொல் (Portal Password)',
  authPasswordMinLabel: 'தள கடவுச்சொல் (குறைந்தது 8 எழுத்துகள்)',
  authPasswordPlaceholder: 'உங்கள் மாநகராட்சி தள கடவுச்சொல்லை உள்ளிடவும்',
  authPasswordCreatePlaceholder: 'வலுவான கடவுச்சொல்லை உருவாக்கவும்',
  authFullNameLabel: 'முழு பெயர்',
  authFullNamePlaceholder: 'எ.கா. காவ்யா கிருஷ்ணன்',
  authPhoneLabel: 'தொலைபேசி எண்',
  authHomeMuniLabel: 'உங்கள் மாநகராட்சி',
  authHomeMuniOptional: 'மாநகராட்சியைத் தேர்ந்தெடுக்கவும் (விருப்பமானால்)',
  authSignInSubmit: 'பொதுமக்கள் தளத்தில் உள்நுழைக',
  authAuthenticating: 'சரிபார்க்கப்படுகிறது...',
  authRegisterSubmit: 'பதிவு செய்து தொடரவும்',
  authCreatingAccount: 'கணக்கு உருவாக்கப்படுகிறது...',
  authChooseLang: 'மொழியைத் தேர்ந்தெடுக்கவும்',
  staySignedInLabel: 'நான் வெளியேறும் வரை உள்நுழைந்திருக்கவும்',
  staySignedInHint: 'Google மற்றும் மின்னஞ்சல் உள்நுழைவு இரண்டிற்கும் பொருந்தும். இந்த டேபிற்கு மட்டும் என்றால் இதை நீக்கவும்.',
  sessionBannerMessage:
    'நீங்கள் உள்நுழைந்துவிட்டீர்கள். வெளியேறும் வரை இந்த சாதனத்தில் உள்நுழைந்திருக்க வேண்டுமா, அல்லது இந்த டேபிற்கு மட்டும் வைத்திருக்கவா?',
  sessionBtnStay: 'உள்நுழைந்திரு',
  sessionBtnOnce: 'இந்த டேபிற்கு மட்டும்',

  // Email OTP Registration & Post-OTP Password Setup
  authOtpStepAHint:
    'உங்கள் மின்னஞ்சலை உறுதிப்படுத்த 1-முறை 6-இலக்க OTP அனுப்பப்படும். சரிபார்த்த உடனே எதிர்கால உள்நுழைவுக்கான தள கடவுச்சொல்லை அமைக்கலாம்.',
  authSendOtpBtn: 'சரிபார்ப்பு OTP அனுப்பு',
  authSendingOtpBtn: 'OTP அனுப்பப்படுகிறது...',
  authOtpStepBTitle: 'மின்னஞ்சலை சரிபார்க்கவும் (6-இலக்க OTP)',
  authOtpSentTo: 'சரிபார்ப்பு குறியீடு அனுப்பப்பட்டது:',
  authOtpInputLabel: '6-இலக்க OTP குறியீட்டை உள்ளிடவும் *',
  authOtpExpiresHint: '10 நிமிடங்கள் செல்லுபடியாகும் • அதிகபட்சம் 5 முயற்சிகள்',
  authVerifyOtpLoginBtn: 'OTP சரிபார்த்து உள்நுழைக',
  authVerifyingOtpBtn: 'OTP சரிபார்க்கப்படுகிறது...',
  authResendOtpBtn: 'OTP மீண்டும் அனுப்பு',
  authResendInPrefix: 'மீண்டும் அனுப்ப:',
  authChangeEmailBtn: 'மின்னஞ்சலை மாற்று',
  authOtpLengthErr: '6 இலக்க சரிபார்ப்பு குறியீட்டை முழுமையாக உள்ளிடவும்.',
  authOtpVerifiedBadge: 'மின்னஞ்சல் சரிபார்க்கப்பட்டது • உள்நுழைந்தது',
  authSetPassTitle: 'எதிர்கால உள்நுழைவுக்கான தள கடவுச்சொல்லை அமைக்கவும்',
  authSetPassDesc:
    'உங்கள் மின்னஞ்சல் சரிபார்க்கப்பட்டு உள்நுழைந்துவிட்டீர்கள்! இனி OTP இல்லாமல் மின்னஞ்சல் + கடவுச்சொல் மூலம் உள்நுழைய கீழே தள கடவுச்சொல்லை அமைக்கவும்.',
  authSavePassContinueBtn: 'கடவுச்சொல்லை சேமித்து தொடரவும்',
  authSkipForNowBtn: 'இப்போது தவிர் (பின்னர் சுயவிவரத்தில் அமைக்கலாம்)',
  authLiveSecurityHeading: 'பாதுகாப்பான பொதுமக்கள் உள்நுழைவு',
  authLiveSecurityBody:
    'தமிழ்நாட்டின் 21 மாநகராட்சிகளிலும் புகார் அளிக்க Google மூலம் உடனே உள்நுழையலாம் அல்லது 6-இலக்க மின்னஞ்சல் OTP மூலம் கணக்கு தொடங்கலாம்.',

  // Status & Priority Badges
  status_SUBMITTED: 'பதிவு செய்யப்பட்டது',
  status_UNDER_REVIEW: 'ஆய்வில் உள்ளது',
  status_ASSIGNED: 'அலுவலகத்திற்கு ஒதுக்கப்பட்டது',
  status_ACCEPTED: 'ஏற்றுக்கொள்ளப்பட்டது',
  status_IN_PROGRESS: 'பணி நடைபெறுகிறது',
  status_BLOCKED: 'தற்காலிகமாக நிறுத்தப்பட்டது',
  status_PENDING_VERIFICATION: 'முடிந்த பணி சரிபார்க்கப்படுகிறது',
  status_RETURNED_FOR_REWORK: 'மீண்டும் செய்ய திருப்பி அனுப்பப்பட்டது',
  status_VERIFIED: 'அலுவலகம் சரிபார்த்தது',
  status_AWAITING_CITIZEN_CONFIRMATION: 'உங்கள் உறுதிப்படுத்தலுக்காக காத்திருக்கிறது',
  status_CLOSED: 'தீர்க்கப்பட்டு மூடப்பட்டது',
  status_REOPENED: 'மீண்டும் திறக்கப்பட்டது',
  status_CANCELLED: 'ரத்து செய்யப்பட்டது',
  status_DUPLICATE_LINKED: 'ஏற்கனவே உள்ள புகாருடன் இணைக்கப்பட்டது',
  priority_URGENT: 'அவசரம்',
  priority_CRITICAL: 'மிக அவசரம்',
  priority_HIGH: 'அதிகம்',
  priority_MEDIUM: 'நடுத்தரம்',
  priority_LOW: 'சாதாரணம்',
  slaResolvedClosed: 'தீர்க்கப்பட்டு மூடப்பட்டது',
  slaStopped: 'நேரக் கணக்கு நிறுத்தப்பட்டது',
  slaNone: 'கால அளவு இல்லை',
  slaOverduePrefix: 'தாமதம்:',
  slaLeftPrefix: 'மீதமுள்ள நேரம்:',

  // Map Picker
  mapUseLiveGps: 'நேரடி GPS இடத்தைப் பயன்படுத்து',
  mapDetectingGps: 'உங்கள் இடத்தைக் கண்டறிகிறது...',
  mapQuickPin: 'விரைவு குறிப்பு:',
  mapClearPin: 'குறிப்பை நீக்கு',
  mapClickHint: 'வரைபடத்தில் நீல வார்டு பகுதியைத் தொடவும் அல்லது நேரடி GPS-ஐ அழுத்தவும்.',
  mapGpsUnsupported: 'இந்த உலாவியில் GPS வசதி இல்லை.',
  mapGpsAcquiring: 'உங்கள் நேரடி GPS இடம் கண்டறியப்படுகிறது...',
  mapGpsLockedPrefix: 'நேரடி GPS இணைக்கப்பட்டது',
  mapGpsUnavailable: 'GPS எடுக்க முடியவில்லை. வரைபடத்தில் தொட்டு இடத்தைக் குறிக்கவும்.',

  // SubmitComplaintPage — Top & SOS Mode
  submitPageTitle: 'மாநகராட்சி புகார் பதிவு',
  submitPageSubtitle:
    'தமிழ்நாட்டின் 21 மாநகராட்சிகளிலும் எளிய கேள்விகள், நேரடி GPS மாநகராட்சி கண்டறிதல் மற்றும் 1-தொடுதல் அவசர SOS வசதியுடன் புகார் அளியுங்கள்.',
  submitLoadingMaster: '21 தமிழ்நாடு மாநகராட்சிகள், பிரிவுகள் மற்றும் வார்டு வரைபடங்கள் ஏற்றப்படுகின்றன...',
  submitMasterErrTitle: 'பிரிவுகள் மற்றும் வரைபடங்களை ஏற்ற முடியவில்லை',

  sosBannerTitle: 'அவசர SOS — 1-தொடுதல் அழைப்பு & உடனடி GPS எச்சரிக்கை',
  sosBannerTitleActive: 'அவசர SOS — 1-தொடுதல் அழைப்பு & உடனடி GPS எச்சரிக்கை (செயலில்)',
  sosBannerDesc:
    'தீ விபத்து, தீப்பொறி மின் கம்பி, கேஸ் கசிவு, சிக்கிய மனிதர்/விலங்கு அல்லது திறந்த மேன்ஹோல் ஆபத்தா? உடனே அழைக்கவும் அல்லது GPS SOS அனுப்பவும்.',
  sosBannerDescActive:
    'சாதாரண படிவம் மறைக்கப்பட்டது. கீழே உள்ள மாநகராட்சி தலைமை அலுவலகம், உள்ளூர் கோட்ட அலுவலகம், 101 அல்லது 112-ஐ 1-தொடுதலில் அழைக்கவும் — அல்லது உடனடி GPS SOS அனுப்பவும்.',
  sosBtnActivate: '1-தொடுதல் அவசர SOS திறக்க',
  sosBtnExit: 'SOS மூடு — சாதாரண புகார் படிவம்',

  sosCallSectionTitle: '1-தொடுதல் நேரடி அவசர அழைப்பு',
  sosCallSectionDesc: 'எதுவும் தட்டச்சு செய்யாமலேயே 1-தொடுதலில் உடனே அழைக்கலாம்.',
  sosCall101: '101 அழைக்க (தீயணைப்பு)',
  sosCall112: '112 அழைக்க (அவசர உதவி)',
  sosLoadingContacts: 'உங்கள் மாநகராட்சி தலைமை & உள்ளூர் அலுவலக அவசர எண்கள் ஏற்றப்படுகின்றன...',
  sosMainOfficeTitle: 'மாநகராட்சி தலைமை அலுவலக அவசர எண்',
  sosSubdivisionTitle: 'உள்ளூர் / கோட்ட அலுவலக அவசர எண்',
  sosTapToCall: 'உடனே அழைக்க',
  sosNoLocalYet:
    'உங்கள் உள்ளூர் மாநகராட்சி & கோட்ட அலுவலக எண்களைப் பெற கீழே உள்ள GPS-ஐ இணைக்கவும், அல்லது உடனே 101 / 112 அழைக்கவும்.',
  sosDetectedCorpPrefix: 'தற்போதைய மாநகராட்சி:',
  sosDetectedSubPrefix: 'உள்ளூர் அலுவலகம்:',

  sosGpsTitle: 'தானாக இணைக்கப்பட்ட நேரடி GPS இடம்',
  sosGpsLockingHint: 'உங்கள் துல்லியமான நேரடி GPS இடம் தானாக எடுக்கப்படுகிறது...',
  sosGpsLockedHintPrefix: 'நேரடி GPS இணைக்கப்பட்டது:',
  sosGpsAdjustHint: '— தேவைப்பட்டால் வரைபடத்தில் குறிப்பை நகர்த்தவும்.',
  sosGpsFallbackHint: 'GPS அனுமதி அளிக்கவும் அல்லது வரைபடத்தில் அவசர இடத்தைத் தொடவும்.',
  sosGpsRelockBtn: 'GPS மீண்டும் எடு',
  sosGpsLockingBtn: 'GPS எடுக்கிறது...',
  sosLandmarkLabel: 'அடையாள இடம் / கட்டிடம் / தளம் (விருப்பமானால்)',
  sosLandmarkPlaceholder: 'எ.கா. அப்போலோ கிளினிக் எதிரே, 2-வது தளம் (GPS இருந்தால் கட்டாயமில்லை)',

  sosTypeTitle: 'அவசர வகையைத் தொட்டு உங்கள் தொலைபேசி எண்ணை உறுதிப்படுத்தவும்',
  sosTypeSubtitle: 'கீழே ஒரு வகையை மட்டும் தேர்ந்தெடுக்கவும் — கேள்விகள் அல்லது புகைப்படம் தேவையில்லை.',
  sosCallbackLabel: 'அதிகாரி திரும்ப அழைக்க உங்கள் தொலைபேசி எண் *',
  sosCallbackHelp:
    'உங்கள் கணக்கிலிருந்து தானாக நிரப்பப்பட்டது. புகார் சென்றவுடன் கட்டுப்பாட்டு அறை அதிகாரி உடனே அழைப்பார்.',
  sosSubmitBtn: '1-தொடுதல் அவசர SOS எச்சரிக்கை அனுப்பு',
  sosSubmittingBtn: 'அவசர SOS அனுப்பப்படுகிறது...',
  sosErrNoPhone: 'அதிகாரி உங்களை உடனே தொடர்புகொள்ள உங்கள் தொலைபேசி எண்ணை உள்ளிடவும்.',
  sosErrNoLoc: 'நேரடி GPS-ஐ இயக்கவும், வரைபடத்தில் தொடவும் அல்லது அடையாள இடத்தை எழுதவும்.',

  // Category H & Emergency Banners (Standard Form)
  catHBannerTitle: 'பிரிவு H தீயணைப்பு & மீட்பு — உடனடி அவசர உதவி',
  catHBannerDesc:
    'உயிருக்கு ஆபத்தான அவசர நிலையில், புகார் அனுப்பும் முன்பு அல்லது பிறகு உடனே 101 (தீயணைப்பு) அல்லது 112 (அவசர உதவி) அழைக்கவும்.',
  catHUseSosBtn: '1-தொடுதல் SOS முறைக்கு மாற',
  emergencyFastTrackTitle: 'அவசர முன்னுரிமை செயலில் — உடனடி நடவடிக்கை',
  emergencyFastTrackDesc:
    'இந்தப் புகார் சாதாரண வரிசையைத் தாண்டி தலைமை அலுவலகத்தின் மேல்பகுதியில் உடனே காட்டப்படும். மிக அவசரத்திற்கு 112 அல்லது 101 அழைக்கவும்.',

  // Standard Form Steps
  step1Title: '1. புகார் பிரிவைத் தேர்ந்தெடுக்கவும் (A–H)',
  step1Hint: 'கால அளவு (SLA), எளிய கேள்விகள் & ஆதார விதிகளைத் தீர்மானிக்கும்',
  slaShortPrefix: 'காலம்',
  slaTargetLabel: 'தீர்வு கால அளவு:',
  subcatLabel: 'குறிப்பிட்ட பிரச்சனை வகை',
  subcatPlaceholder: 'குறிப்பிட்ட பிரச்சனை வகையைத் தேர்ந்தெடுக்கவும்...',
  severityWord: 'தீவிரம்',
  civicEmergencyTitle: 'அவசர புகாராக குறிக்கவும்',
  civicEmergencyLockedH: 'பிரிவு H தீயணைப்பு & மீட்புப் புகார்களுக்கு தானாகவே செயலில்',
  civicEmergencyManual: 'இந்தப் பிரச்சனைக்காக நீங்களே மாற்றினீர்கள்',
  civicEmergencyAutoReset: 'பிரச்சனை வகையை மாற்றும்போது தானாகச் சரிசெய்யப்படும்',
  otherInputLabel: 'பட்டியலில் இல்லாத உங்கள் பிரச்சனையை எழுதவும் *',
  otherInputHelp:
    'பட்டியலில் இல்லாத உங்கள் பிரச்சனையைத் தெளிவாக எழுதவும் — இது உங்கள் புகாரில் இணைக்கப்படும்.',
  otherInputPlaceholder: 'எ.கா. 3-வது குறுக்குத் தெருவில் மழைநீர் வடிகால் மூடி உடைந்துள்ளது',

  checklistTitleSuffix: 'விரைவு கேள்விகள்',
  checklistHint: 'அவசர பதில்கள் +25 முன்னுரிமை சேர்க்கும் • தெரியாத எண்களை காலியாக விடலாம்',
  checklistEmergencyBadge: 'அவசரம் (+25)',
  yesLabel: 'ஆம்',
  noLabel: 'இல்லை',
  chooseOption: 'ஒன்றைத் தேர்ந்தெடுக்கவும்...',
  enterNumber: 'எண்ணை உள்ளிடவும்',
  enterDetails: 'விவரங்களை உள்ளிடவும்',
  optionalLeaveBlank: 'விருப்பமானால் — தெரியாவிட்டால் காலியாக விடலாம்',

  step2Title: '2. சுருக்கமான தலைப்பு & விவரம்',
  headlineLabel: 'சுருக்கமான தலைப்பு *',
  detailsLabel: 'முழு விவரம் *',
  detailsPlaceholder:
    'என்ன பிரச்சனை, எத்தனை நாட்களாக உள்ளது, அருகே பள்ளி/மருத்துவமனை உள்ளதா என்பதை எழுதவும்...',

  step3TitlePrefix: '3. ஆதாரம் இணைக்கவும்',
  step3DocSuffix: 'விருப்பமான அலுவலக ஆவணம்',
  step3PhotoSuffix: 'புகைப்படம் அல்லது வீடியோ ஆதாரம்',
  step3DescCatG:
    'அலுவலக சேவை (பிரிவு G): விண்ணப்ப ரசீது, மருத்துவமனை சீட்டு அல்லது வரி ரசீதை (PDF/புகைப்படம்) விருப்பமானால் இணைக்கலாம்.',
  step3DescCatH:
    'தீயணைப்பு & மீட்பு (பிரிவு H): பாதுகாப்பான தூரத்தில் இருந்தால் மட்டுமே புகைப்படம் அல்லது சிறிய வீடியோ இணைக்கவும்.',
  step3DescField:
    'களப் பணியாளர்கள் விரைவாகச் சரிசெய்ய தெளிவான புகைப்படம் அல்லது சிறிய வீடியோவை இணைக்கவும்.',
  step3UploadDocBtn: 'ஆவணம் இணைக்க இங்கே தொடவும் (PDF / புகைப்படம்)',
  step3UploadPhotoBtn: 'புகைப்படம் அல்லது வீடியோ இணைக்க இங்கே தொடவும்',
  step3SupportsDoc: 'PDF, JPG, PNG (15 MB வரை) — விருப்பமானால்',
  step3SupportsMedia: 'JPG, PNG, WebP, MP4, PDF (15 MB வரை)',

  step4Title: '4. மாநகராட்சி வரைபடத்தில் இடத்தைக் குறிக்கவும்',
  allCorporationsPrefix: 'தமிழ்நாட்டின் அனைத்து மாநகராட்சிகள்',
  detectingCorpMsg: 'GPS மூலம் உங்கள் தமிழ்நாடு மாநகராட்சி கண்டறியப்படுகிறது...',
  corpAutoCorrected: 'நேரடி GPS மூலம் மாநகராட்சி தானாக மாற்றப்பட்டது: ',
  corpAutoSelected: 'நேரடி GPS மூலம் மாநகராட்சி கண்டறியப்பட்டது: ',
  corpDetectedPin: 'வரைபடக் குறிப்பிலிருந்து கண்டறியப்பட்ட மாநகராட்சி: ',
  corpOutsideTitle: 'தமிழ்நாடு மாநகராட்சி எல்லைக்கு வெளியே',
  corpOutsideDesc:
    'இந்த இடம் 21 தமிழ்நாடு மாநகராட்சிகளில் இருந்து 35 km-க்கு மேல் உள்ளது. உங்கள் மாநகராட்சியைக் கையால் தேர்வு செய்யவும்.',
  matchedWardPrefix: 'பொருந்திய வார்டு',
  routedCentralDesk: 'மாநகராட்சி தலைமை அலுவலகத்திற்கு அனுப்பப்பட்டது',
  nearestCorpPrefix: 'அருகிலுள்ள மாநகராட்சி',
  exactWardMatch: 'துல்லியமான வார்டு வரைபடப் பொருத்தம்',

  checkingNearbyMsg: '50m சுற்றளவில் இதே போன்ற புகார்கள் உள்ளதா எனப் பார்க்கிறது...',
  similarNearbyTitle: 'அருகில் இதே போன்ற புகார் ஏற்கனவே உள்ளது',
  within50m: '50m சுற்றளவில்',
  supportInsteadHint:
    'மீண்டும் புகார் போடுவதற்குப் பதிலாக +1 ஆதரவு அழுத்தினால் அந்தப் புகாரின் முன்னுரிமை உயரும்!',
  awaySuffix: 'm தூரத்தில்',
  supportsWord: 'ஆதரவு',
  supportedBtn: 'ஆதரவு அளிக்கப்பட்டது (+1)',
  supportExistingBtn: '+1 நானும் ஆதரிக்கிறேன்',

  manualLandmarkLabel: 'அடையாள இடம் / தெரு முகவரி',
  manualLandmarkPlaceholder: 'எ.கா. பனகல் பார்க் பஸ் நிறுத்தம் எதிரே, வடக்கு உஸ்மான் சாலை',
  manualWardLabel: 'வார்டு தேர்வு (GPS குறித்தால் விருப்பமானால்)',
  manualWardAutoOption: 'GPS மூலம் தானாகக் கண்டறியவும்',

  submitFooterNote:
    'உங்கள் புகார் சரியான மாநகராட்சி, வார்டு மற்றும் உள்ளூர் அலுவலகத்திற்கு முன்னுரிமை மதிப்பெண்ணுடன் தானாக அனுப்பப்படும்.',
  submitBtnStandard: 'புகார் சமர்ப்பிக்கவும்',
  submitBtnEmergency: 'அவசர புகார் சமர்ப்பிக்கவும்',
  submitBtnFire: 'தீயணைப்பு அவசர புகார் (பிரிவு H)',
  submitBtnBusy: 'அனுப்பப்படுகிறது...',

  // Result Card
  resultSosHeader: 'அவசர SOS எச்சரிக்கை கட்டுப்பாட்டு அறைக்கு அனுப்பப்பட்டது',
  resultStdHeader: 'புகார் பதிவு செய்யப்பட்டு தானாக அலுவலகத்திற்கு அனுப்பப்பட்டது',
  copyTicketNo: 'புகார் எண்ணை நகலெடு',
  copiedText: 'நகலெடுக்கப்பட்டது!',
  resultSosNoticeTitle: 'கட்டுப்பாட்டு அறைக்குத் தகவல் சென்றது • அதிகாரி அழைப்புக்காக தொலைபேசியை அருகில் வைக்கவும்',
  resultCallbackLabel: 'திரும்ப அழைக்க எண்:',
  resultPriorityLabel: 'முன்னுரிமை மதிப்பெண்',
  resultDeadlineLabel: 'தீர்வு இலக்கு நேரம்',
  resultStatusLabel: 'தற்போதைய நிலை',
  resultMethodLabel: 'வழித்தட முறை:',
  resultRoutingTitle: 'தானியங்கி அலுவலகம் & வார்டு இணைப்பு',
  resultMuniZoneLabel: 'மாநகராட்சி & மண்டலம்',
  resultWardLabel: 'வார்டு எண் & பெயர்',
  resultDeptSubLabel: 'துறை & உள்ளூர் கோட்ட அலுவலகம்',
  resultTeamLabel: 'களப் பணியாளர் குழு',
  resultDupTitle: 'அருகில் இதே போன்ற புகார்கள் கண்டறியப்பட்டன',
  resultSubmitAnother: 'மற்றொரு புகார் அளிக்க',
  resultTrackLive: 'இந்தப் புகாரை நேரடியாகக் கண்காணிக்க',

  // MyComplaintsPage
  myTitle: 'என் புகார்கள்',
  mySubtitle: 'நேரடி நிலை மாற்றங்கள், தீர்வு கால அளவுகளைப் பார்த்து பணி முடிந்ததும் உறுதிப்படுத்தவும்.',
  refreshBtn: 'புதுப்பி',
  newGrievanceBtn: 'புதிய புகார்',
  filterAll: 'அனைத்து புகார்கள்',
  filterConfirm: 'உறுதிப்படுத்த வேண்டியவை',
  filterActive: 'செயலில் உள்ளவை',
  filterClosed: 'முடிந்தவை',
  searchPlaceholder: 'புகார் எண் அல்லது தலைப்பைத் தேடவும்...',
  searchBtn: 'தேடு',
  loadingComplaints: 'உங்கள் புகார்கள் ஏற்றப்படுகின்றன...',
  noComplaintsTitle: 'புகார்கள் எதுவும் இல்லை',
  noComplaintsSub: 'புதிய புகார் அளிக்கவும் அல்லது வடிகட்டியை மாற்றி அனைத்தையும் பார்க்கவும்.',
  categoryWord: 'பிரிவு',
  wardWord: 'வார்டு',
  filedWord: 'பதிவு',
  actionConfirmBadge: 'உங்கள் உறுதிப்படுத்தல் தேவை',
  viewDetailsBtn: 'விவரம் பார்க்க',

  // ComplaintDetailPage
  backToMyComplaints: 'என் புகார்களுக்குத் திரும்பு',
  loadingTicketDetail: 'புகார் விவரம் & ஆதாரங்கள் ஏற்றப்படுகின்றன...',
  channelWord: 'வழிமுறை:',
  deadlineWord: 'கால அளவு:',
  submittedWord: 'பதிவு நேரம்:',
  confirmResTitle: 'தீர்வை உறுதிப்படுத்தி மதிப்பீடு அளிக்கவும்',
  confirmResDesc:
    'பணி முடிந்ததை மாநகராட்சி அதிகாரிகள் சரிபார்த்துவிட்டனர். கீழே உள்ள புகைப்பட ஆதாரங்களைப் பார்த்து 1–5 நட்சத்திர மதிப்பீடு அளித்து, பிரச்சனை தீர்ந்ததா என உறுதிப்படுத்தவும்.',
  ratingLabel: 'சேவைத் தர மதிப்பீடு',
  remarksLabel: 'உங்கள் கருத்து (முடிக்க விருப்பமானால், மீண்டும் திறக்க உதவும்)',
  remarksPlaceholder: 'பணியின் தரம் அல்லது இன்னும் தீர்க்கப்படாத விவரத்தை எழுதவும்...',
  confirmClosedBtn: 'தீர்ந்துவிட்டது — புகாரை மூடு',
  reopenBtn: 'தீர்க்கப்படவில்லை — மீண்டும் திற',
  savingBtn: 'சேமிக்கிறது...',
  feedbackClosedMsg: 'நன்றி! தீர்வு உறுதிப்படுத்தப்பட்டு புகார் மூடப்பட்டது.',
  feedbackReopenedMsg: 'புகார் மீண்டும் திறக்கப்பட்டு தலைமை அலுவலகத்திற்கு அனுப்பப்பட்டது.',
  timelineTitle: 'நேரடி நிலை வரலாறு',
  eventsWord: 'நிகழ்வுகள்',
  updatedByWord: 'புதுப்பித்தவர்',
  evidenceTitle: 'இணைக்கப்பட்ட புகைப்படங்கள் & பணி ஆதாரம்',
  noMediaYet: 'இன்னும் புகைப்படங்கள் எதுவும் இணைக்கப்படவில்லை.',
  openLink: 'திற',
  verificationReportsTitle: 'கள சரிபார்ப்பு அறிக்கைகள்',
  workSummaryLabel: 'செய்த பணி:',
  inspectionNotesLabel: 'ஆய்வு குறிப்பு:',
  mainOfficeRemarksLabel: 'தலைமை அலுவலக குறிப்பு:',
  yourFeedbackTitle: 'உங்கள் கருத்து & மதிப்பீடு',
  confirmedResolvedLabel: 'தீர்வு உறுதிப்படுத்தப்பட்டது',
  reportedUnresolvedLabel: 'தீர்க்கப்படவில்லை என மீண்டும் திறக்கப்பட்டது',
  assignedOfficeTitle: 'ஒதுக்கப்பட்ட அலுவலகம் & களக் குழு',
  muniWardLabel: 'மாநகராட்சி & வார்டு',
  deptSubLabel: 'துறை & கோட்ட அலுவலகம்',
  localTeamLabel: 'களப் பணியாளர் குழு',
  notDispatchedYet: 'இன்னும் குழு ஒதுக்கப்படவில்லை',
  incidentLocationTitle: 'பிரச்சனை இடம்',
  noGpsRecorded: 'இந்தப் புகாருக்கு GPS குறிப்பு இல்லை.',
  linkedReportsTitle: 'தொடர்புடைய / நகல் புகார்கள்',
  officialUpdatesTitle: 'மாநகராட்சி அலுவலகத்தின் அதிகாரப்பூர்வ தகவல்கள்',
  officialUpdateBadge: 'அலுவலக தகவல்',
  infoRequestBadge: 'கூடுதல் விவரம் கேட்கப்பட்டது',
  webPortalChannel: 'இணைய தளம்',
  mediaPreviewUnavailable: 'புகைப்பட முன்னோட்டம் கிடைக்கவில்லை',

  // VoiceEvidenceUploadPage
  evidenceBanner:
    'பாதுகாப்பான ஆதாரப் பதிவேற்றம் — உள்நுழையாமலேயே புகைப்படம், வீடியோ & GPS இடம் இணைக்கலாம்.',
  evidenceStep1: '1. புகைப்படம் அல்லது வீடியோ இணைக்கவும்',
  evidenceStep2: '2. GPS இடத்தைக் குறிக்கவும் (விருப்பமானால்)',
  evidenceUploadBtn: 'புகைப்படம் & இட ஆதாரம் பதிவேற்று',
  evidenceUploading: 'பதிவேற்றப்படுகிறது...',
  evidenceExisting: 'புகாரில் இணைக்கப்பட்டுள்ள ஆதாரங்கள்',
  evidenceNotFound: 'புகார் இணைப்பு கிடைக்கவில்லை',

  // Profile Settings Page
  profilePageTitle: 'பொதுமக்கள் சுயவிவர அமைப்புகள்',
  profilePageSubtitle:
    'உங்கள் பெயர், அவசர SOS தொலைபேசி எண், மாநகராட்சி, தள கடவுச்சொல் மற்றும் மொழி விருப்பங்களை இங்கே மாற்றலாம்.',
  profileBadgeGoogle: 'Google இணைக்கப்பட்டது',
  profileBadgeEmail: 'மின்னஞ்சல் கணக்கு',
  profileBadgeHasPass: 'தள கடவுச்சொல் உள்ளது',
  profileBadgeNoPass: 'தள கடவுச்சொல் இல்லை',

  profileSec1Title: '1. தனிப்பட்ட & மாநகராட்சி விவரம்',
  profileSec1Desc:
    'புகார் அளிக்கும்போதும் 1-தொடுதல் அவசர SOS அனுப்பும்போதும் உங்கள் தொலைபேசி எண் மற்றும் முகவரி தானாக நிரப்பப்படும்.',
  profileReadOnlyEmail: 'பதிவு செய்யப்பட்ட மின்னஞ்சல் (மாற்ற முடியாது)',
  profileCallbackLabel: 'மொபைல் / அவசர SOS திரும்ப அழைப்பு எண்',
  profileCallbackHint:
    '1-தொடுதல் அவசர SOS அனுப்பும்போது கட்டுப்பாட்டு அறை அதிகாரி உங்களை உடனே அழைக்க இந்த எண் தானாக நிரப்பப்படும்.',
  profileHomeCorpLabel: 'உங்கள் மாநகராட்சி (தமிழ்நாட்டின் 21 மாநகராட்சிகள்)',
  profileHomeCorpNone: 'உங்கள் மாநகராட்சியைத் தேர்ந்தெடுக்கவும்...',
  profileLandmarkLabel: 'வழக்கமான தெரு முகவரி / அடையாள இடம் (விருப்பமானால்)',
  profileLandmarkPlaceholder: 'எ.கா. 14, 2-வது குறுக்குத் தெரு, பனகல் பார்க் அருகே, தி. நகர்',
  profileLandmarkHint: 'புதிய புகார் அளிக்கும்போது முகவரியை விரைவாக நிரப்ப உதவும்.',
  profileSaveBtn: 'சுயவிவரத்தை சேமிக்கவும்',
  profileSavingBtn: 'சேமிக்கப்படுகிறது...',
  profileSavedSuccess: 'உங்கள் சுயவிவர விவரங்கள் வெற்றிகரமாக புதுப்பிக்கப்பட்டன!',

  profileSec2Title: '2. தள கடவுச்சொல் (இந்த இணையதளத்திற்கு மட்டும்)',
  profileSec2Warning:
    'இந்தக் கடவுச்சொல் தமிழ்நாடு மாநகராட்சி புகார் தளத்தில் உள்நுழைய மட்டுமே பயன்படும். இதை மாற்றுவது உங்கள் Gmail அல்லது Google கடவுச்சொல்லை ஒருபோதும் மாற்றாது.',
  profileCreatePassTitle: 'புதிய தள கடவுச்சொல் உருவாக்கு',
  profileCreatePassDesc:
    'உங்கள் கணக்கு Google உள்நுழைவு மூலம் உருவாக்கப்பட்டது. மின்னஞ்சல் + கடவுச்சொல் மூலமும் உள்நுழைய விரும்பினால் இங்கே புதிய தள கடவுச்சொல்லை உருவாக்கலாம்.',
  profileSetResetPassTitle: 'தள கடவுச்சொல் அமை / மாற்று',
  profileSetResetPassDesc:
    'பழைய கடவுச்சொல் இல்லாமலேயே இந்த மாநகராட்சி இணையதளத்திற்கான கடவுச்சொல்லை கீழே அமைக்கலாம் அல்லது மாற்றலாம். இது உங்கள் Gmail கடவுச்சொல்லை ஒருபோதும் மாற்றாது.',
  profileChangePassTitle: 'தள கடவுச்சொல்லை மாற்று',
  profileChangePassDesc:
    'இந்த மாநகராட்சி தளத்தின் கடவுச்சொல்லை கீழே மாற்றவும். உங்கள் Google/Gmail கடவுச்சொல் முற்றிலும் தனிப்பட்டது.',
  profileCurrentPassLabel: 'தற்போதைய தள கடவுச்சொல் *',
  profileNewPassLabel: 'புதிய தள கடவுச்சொல் (குறைந்தது 8 எழுத்துகள்) *',
  profileConfirmPassLabel: 'புதிய தள கடவுச்சொல்லை உறுதிப்படுத்தவும் *',
  profilePassPlaceholder: 'குறைந்தது 8 எழுத்துகள்',
  profilePassMismatch: 'புதிய கடவுச்சொல்லும் உறுதிப்படுத்தல் கடவுச்சொல்லும் பொருந்தவில்லை.',
  profilePassTooShort: 'தள கடவுச்சொல் குறைந்தது 8 எழுத்துகள் இருக்க வேண்டும்.',
  profileCreatePassBtn: 'தள கடவுச்சொல் உருவாக்கு',
  profileSetResetPassBtn: 'தள கடவுச்சொல்லை சேமி',
  profileChangePassBtn: 'தள கடவுச்சொல்லை மாற்று',
  profilePassUpdating: 'கடவுச்சொல் புதுப்பிக்கப்படுகிறது...',

  profileSec3Title: '3. மொழி & அறிவிப்பு விருப்பங்கள்',
  profileLangLabel: 'தளத்தின் மொழி',
  profileLangHint: 'முழு பொதுமக்கள் தளத்தையும் எளிய ஆங்கிலம் அல்லது இயல்பான தமிழ் மொழிக்கு மாற்றும்.',
  profileSmsToggleTitle: 'SMS நிலை & கால அளவு (SLA) அறிவிப்புகள்',
  profileSmsToggleDesc:
    'உங்கள் புகார் ஒதுக்கப்படும்போது, சரிபார்க்கப்படும்போது அல்லது கால அளவு நெருங்கும்போது SMS தகவல் பெறவும்.',
  profileEmailToggleTitle: 'மின்னஞ்சல் தீர்வு தகவல்கள்',
  profileEmailToggleDesc:
    'களப் பணியாளர்கள் முடிந்த பணி ஆதாரத்தை பதிவேற்றியதும் மின்னஞ்சல் தகவல் பெறவும்.',
  profilePrefsSaved: 'அறிவிப்பு விருப்பங்கள் சேமிக்கப்பட்டன.',
  profileQuickActionsTitle: 'விரைவு இணைப்புகள்',

  // Notifications & Live Sync
  notifTitle: 'அறிவிப்புகள் & புதுப்பிப்புகள்',
  notifMarkAllRead: 'அனைத்தையும் படித்ததாக குறி',
  notifEmpty: 'புதிய அறிவிப்புகள் எதுவும் இல்லை.',
  notifLoading: 'புதுப்பிப்புகள் சரிபார்க்கப்படுகின்றன...',
  notifActionNeeded: 'கவனம் தேவை • புதிய செய்தி',
  notifNewUpdate: 'புதிய புதுப்பிப்பு',
  notifUpdatedJustNow: 'இப்போது புதுப்பிக்கப்பட்டது',
  notifLiveSyncLabel: '25 வினாடிகளுக்கு ஒருமுறை புதுப்பிப்பு',
  notifInfoBannerTitle: 'மாநகராட்சி அலுவலகம் கூடுதல் விவரம் கேட்டுள்ளது',
  notifInfoBannerSub:
    'இந்தப் புகார் குறித்து அதிகாரி கூடுதல் தகவல் கேட்டுள்ளார். கீழே உள்ள செய்தியைப் பார்க்கவும்.',
  notifInfoBannerJump: 'அலுவலகச் செய்தியைப் பார்க்க',
};

interface LanguageContextValue {
  lang: Language;
  isTamil: boolean;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

function readInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'ta' || saved === 'en') return saved;
  } catch {
    // Ignore storage access failures
  }
  return 'en';
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(readInitialLanguage);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage failures
    }
    document.documentElement.lang = lang === 'ta' ? 'ta' : 'en';
  }, [lang]);

  const setLang = (next: Language) => setLangState(next);
  const toggleLang = () => setLangState((prev) => (prev === 'en' ? 'ta' : 'en'));

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      isTamil: lang === 'ta',
      setLang,
      toggleLang,
      t: (key: TranslationKey) => (lang === 'ta' ? TA[key] : EN[key]),
    }),
    [lang]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}

export function LanguageToggle({
  compact = false,
  variant = 'light',
}: {
  compact?: boolean;
  variant?: 'light' | 'dark';
}) {
  const { lang, setLang } = useLanguage();
  const isDark = variant === 'dark';

  return (
    <div
      className={`inline-flex items-center rounded-xl border p-0.5 shadow-sm transition-colors ${
        isDark
          ? 'border-white/15 bg-white/10 backdrop-blur-md'
          : 'border-[#DCE6E9] bg-[#F2F6F7]'
      }`}
      role="group"
      aria-label="Language Switcher"
    >
      {!compact && (
        <Languages
          className={`ml-2 mr-1 h-3.5 w-3.5 ${isDark ? 'text-teal-200' : 'text-civic-600'}`}
        />
      )}
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
          lang === 'en'
            ? isDark
              ? 'bg-white text-[#0E222B] shadow-sm'
              : 'bg-white text-civic-900 shadow-sm'
            : isDark
              ? 'text-teal-100/80 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        English
      </button>
      <button
        type="button"
        onClick={() => setLang('ta')}
        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
          lang === 'ta'
            ? 'bg-civic-600 text-white shadow-sm'
            : isDark
              ? 'text-teal-100/80 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        தமிழ்
      </button>
    </div>
  );
}
