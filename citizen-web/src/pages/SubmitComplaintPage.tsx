import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Crosshair,
  FileText,
  Flame,
  Layers,
  Loader2,
  MapPin,
  Paperclip,
  Phone,
  PhoneCall,
  ShieldAlert,
  Siren,
  ThumbsUp,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { PriorityBadge, SlaCountdown, StatusBadge, formatDateTime } from '../components/Badges';
import { WardMapPicker, type MapLocationChange } from '../components/WardMapPicker';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../lib/api';
import type {
  Category,
  ChecklistQuestion,
  CreateComplaintResponse,
  EmergencyContact,
  EmergencyContactsResponse,
  MediaAttachmentPayload,
  MediaStage,
  Municipality,
  NearbyComplaint,
  ResolveLocationResponse,
  Subcategory,
  Ward,
} from '../types/api';

interface StagedFile {
  id: string;
  file: File;
  stage: MediaStage;
  previewUrl: string | null;
}

interface SosPreset {
  key: string;
  label: string;
  labelTa: string;
  categoryCode: string;
  subcategoryCode: string;
  hint: string;
  hintTa: string;
}

const SOS_EMERGENCY_PRESETS: SosPreset[] = [
  {
    key: 'fire',
    label: 'Active Fire / Smoke',
    labelTa: 'தீ விபத்து / கடும் புகை',
    categoryCode: 'H',
    subcategoryCode: 'H1',
    hint: 'Immediate 1h Fire & Rescue dispatch',
    hintTa: 'உடனடி 1 மணி நேர தீயணைப்பு & மீட்பு உதவி',
  },
  {
    key: 'spark',
    label: 'Live Electric Wire / Spark',
    labelTa: 'தொங்கும் மின் கம்பி / தீப்பொறி',
    categoryCode: 'H',
    subcategoryCode: 'H3',
    hint: 'Transformer spark or fallen live cable',
    hintTa: 'டிரான்ஸ்பார்மர் தீப்பொறி அல்லது அறுந்த மின் கம்பி',
  },
  {
    key: 'gas',
    label: 'Gas Leak / Chemical Spill',
    labelTa: 'கேஸ் கசிவு / ரசாயன வாடை',
    categoryCode: 'H',
    subcategoryCode: 'H5',
    hint: 'Immediate LPG / chemical leak response',
    hintTa: 'உடனடி LPG எரிவாயு / ரசாயன மீட்பு குழு',
  },
  {
    key: 'trapped',
    label: 'Person / Animal Trapped',
    labelTa: 'மனிதர் / விலங்கு சிக்கியுள்ளனர்',
    categoryCode: 'H',
    subcategoryCode: 'H6',
    hint: 'Lift, well, pit, or floodwater rescue',
    hintTa: 'லிஃப்ட், கிணறு, குழி அல்லது வெள்ள மீட்பு',
  },
  {
    key: 'manhole',
    label: 'Open Manhole / Collapse',
    labelTa: 'திறந்த மேன்ஹோல் / சாலை இடிதல்',
    categoryCode: 'A',
    subcategoryCode: 'A5',
    hint: 'Dangerous open pit or sinking road',
    hintTa: 'ஆபத்தான திறந்த குழி அல்லது உள்வாங்கிய சாலை',
  },
  {
    key: 'other',
    label: 'Other Emergency',
    labelTa: 'மற்ற அவசர நிலை',
    categoryCode: 'H',
    subcategoryCode: 'H4',
    hint: 'Immediate municipal emergency help',
    hintTa: 'உடனடி மாநகராட்சி அவசர உதவி',
  },
];

function getDynamicHeadlinePlaceholder(
  categoryCode: string,
  subcat: Subcategory | null,
  isTamil: boolean
): string {
  const code = (subcat?.subcategory_code || '').toUpperCase();
  if (isTamil) {
    const bySubTa: Record<string, string> = {
      A1: 'எ.கா. வடக்கு உஸ்மான் சாலையில் குடிநீர் குழாய் உடைந்து தண்ணீர் வேகமாக வெளியேறுகிறது...',
      A2: 'எ.கா. 2-வது குறுக்குத் தெருவில் 3 நாட்களாக குடிநீர் வரவில்லை...',
      A3: 'எ.கா. பள்ளி வாசல் அருகே சாக்கடை வழிந்து தெரு முழுவதும் துர்நாற்றம்...',
      A4: 'எ.கா. காலை குழாய் தண்ணீர் சேறாகவும் துர்நாற்றத்துடனும் வருகிறது...',
      A5: 'எ.கா. முக்கிய பஸ் சாலையில் மேன்ஹோல் மூடி இல்லாமல் ஆபத்தான குழி...',
      B1: 'எ.கா. 4 நாட்களாக தெரு குப்பைத் தொட்டி நிரம்பி அள்ளப்படவில்லை...',
      B4: 'எ.கா. பிளாஸ்டிக் குப்பை எரித்து வீடுகளுக்குள் கடும் புகை வருகிறது...',
      C1: 'எ.கா. முக்கிய சாலையில் ஆழமான பள்ளத்தால் இருசக்கர வாகனங்கள் வழுக்குகின்றன...',
      C2: 'எ.கா. எங்கள் தெருவில் 6 தெருவிளக்குகள் எரியாமல் முழுவதும் இருட்டாக உள்ளது...',
      C3: 'எ.கா. சாய்ந்த மின்கம்பத்திலிருந்து மின் கம்பி தாழ்வாகத் தொங்குகிறது...',
      D1: 'எ.கா. தண்ணீர் தேங்கி கொசு அதிகமாக உள்ளது — புகை மருந்து அடிக்க வேண்டும்...',
      D2: 'எ.கா. பள்ளி வாசல் அருகே தெரு நாய்கள் கூட்டமாக துரத்துகின்றன...',
      E1: 'எ.கா. பூங்கா ஊஞ்சல் உடைந்து குழந்தைகளுக்கு காயம் ஏற்படும் ஆபத்து...',
      F3: 'எ.கா. பழைய கட்டிடத்திலிருந்து சிமெண்ட் உதிர்ந்து நடைபாதையில் விழுகிறது...',
      G1: 'எ.கா. பிறப்பு சான்றிதழில் குழந்தை பெயர் எழுத்துப் பிழை திருத்தம்...',
      G2: 'எ.கா. 3 வாரங்களுக்கு முன் விண்ணப்பித்த இறப்பு சான்றிதழ் இன்னும் வரவில்லை...',
      G3: 'எ.கா. சொத்து வரி பெயர் மாற்றம் நிலுவையில் உள்ளது...',
      H1: 'எ.கா. தரைத்தள மின் பெட்டி அருகே தீ மற்றும் கடும் புகை வருகிறது...',
      H3: 'எ.கா. கடைகள் அருகே உள்ள டிரான்ஸ்பார்மரில் தீப்பொறி பறக்கிறது...',
      H5: 'எ.கா. அடுக்குமாடி அருகே கடுமையான LPG கேஸ் கசிவு வாடை...',
      H6: 'எ.கா. கட்டிட லிஃப்டில் 2 பேர் வெளியே வர முடியாமல் சிக்கியுள்ளனர்...',
    };
    if (code && bySubTa[code]) return bySubTa[code];
    const byCatTa: Record<string, string> = {
      A: 'எ.கா. குடிநீர் குழாய் உடைப்பு, சாக்கடை வழிதல் அல்லது திறந்த மேன்ஹோல்...',
      B: 'எ.கா. நிரம்பிய குப்பைத் தொட்டி, குப்பை எரித்தல் அல்லது குப்பை வண்டி வராதது...',
      C: 'எ.கா. ஆழமான சாலைப் பள்ளம், எரியாத தெருவிளக்கு அல்லது தொங்கும் மின் கம்பி...',
      D: 'எ.கா. கொசு மருந்து அடித்தல், தெரு நாய் தொல்லை அல்லது அசுத்த பொது கழிப்பிடம்...',
      E: 'எ.கா. உடைந்த பூங்கா ஊஞ்சல், சாய்ந்த மரம் அல்லது பூங்கா விளக்கு பழுது...',
      F: 'எ.கா. அனுமதியற்ற கட்டிடம், நடைபாதை ஆக்கிரமிப்பு அல்லது பழைய கட்டிட ஆபத்து...',
      G: 'எ.கா. பிறப்பு/இறப்பு சான்றிதழ் திருத்தம், சொத்து வரி அல்லது RTI தாமதம்...',
      H: 'எ.கா. தீ விபத்து, டிரான்ஸ்பார்மர் தீப்பொறி, கேஸ் கசிவு அல்லது அவசர மீட்பு...',
    };
    return byCatTa[categoryCode] || 'பிரச்சனையை ஒரு வரியில் சுருக்கமாக எழுதவும்...';
  }

  const bySubEn: Record<string, string> = {
    A1: 'e.g. Water pipe burst spraying fast onto North Usman Road...',
    A2: 'e.g. No drinking water on 2nd Cross Street for the last 3 days...',
    A3: 'e.g. Dirty sewage overflowing from blocked drain near school gate...',
    A4: 'e.g. Muddy, bad-smelling water coming from morning drinking tap...',
    A5: 'e.g. Missing manhole cover leaving deep open hole on bus road...',
    B1: 'e.g. Street garbage bin overflowing and not picked up for 4 days...',
    B4: 'e.g. Burning plastic waste sending thick smoke into nearby houses...',
    C1: 'e.g. Deep pothole causing bike skids on main road...',
    C2: 'e.g. 6 streetlights not working along dark road stretch...',
    C3: 'e.g. Live electric wire hanging low from leaning streetlight pole...',
    D1: 'e.g. Heavy mosquitoes from standing water — need fogging spray...',
    D2: 'e.g. Stray dogs chasing people near school gate...',
    E1: 'e.g. Broken park swing that could hurt children...',
    F3: 'e.g. Old weak building dropping concrete pieces onto footpath...',
    G1: 'e.g. Fix name spelling on birth certificate application...',
    G2: 'e.g. Death certificate applied 3 weeks ago still pending...',
    G3: 'e.g. Property tax name change pending after house purchase...',
    H1: 'e.g. Active flames and smoke near ground floor electric box...',
    H3: 'e.g. Transformer sparking loudly next to street shops...',
    H5: 'e.g. Strong cooking gas smell spreading in apartment lane...',
    H6: 'e.g. 2 people stuck inside stopped building lift...',
  };
  if (code && bySubEn[code]) return bySubEn[code];

  const byCatEn: Record<string, string> = {
    A: 'e.g. Water pipe leak, sewage overflow, or missing manhole cover...',
    B: 'e.g. Overflowing dustbin, burning garbage, or missed garbage van...',
    C: 'e.g. Deep pothole, dark streetlights, or hanging live electric wire...',
    D: 'e.g. Mosquito fogging needed, stray dogs, or dirty public toilet...',
    E: 'e.g. Broken park bench, leaning tree, or dark park lights...',
    F: 'e.g. Illegal building work, blocked footpath, or old unsafe building...',
    G: 'e.g. Birth/death certificate fix, tax bill error, or late RTI reply...',
    H: 'e.g. Active fire, sparking transformer, gas leak, or person trapped...',
  };
  return byCatEn[categoryCode] || 'Write a short one-line summary of the problem...';
}

export function SubmitComplaintPage() {
  const { user } = useAuth();
  const { t, isTamil } = useLanguage();

  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [loadingMaster, setLoadingMaster] = useState(true);
  const [masterError, setMasterError] = useState<string | null>(null);

  // 1-Tap Emergency SOS Mode state
  const [isSosMode, setIsSosMode] = useState(false);
  const [selectedSosPresetKey, setSelectedSosPresetKey] = useState<string>('fire');
  const [callbackPhone, setCallbackPhone] = useState(user?.phone || '');
  const [sosGpsLocating, setSosGpsLocating] = useState(false);
  const [sosGpsError, setSosGpsError] = useState<string | null>(null);
  const [emergencyContactsResp, setEmergencyContactsResp] =
    useState<EmergencyContactsResponse | null>(null);
  const [loadingContacts, setLoadingContacts] = useState(false);

  // Standard form state
  const [municipalityId, setMunicipalityId] = useState<number | ''>(user?.municipality_id ?? '');
  const [selectedWardId, setSelectedWardId] = useState<number | null>(null);
  const [mapFocusCenter, setMapFocusCenter] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
  } | null>(null);
  const [resolvingLocation, setResolvingLocation] = useState(false);
  const [locationResolution, setLocationResolution] = useState<{
    response: ResolveLocationResponse;
    wasAutoCorrected: boolean;
    sourceTrigger: 'gps' | 'click' | 'ward';
  } | null>(null);

  const [categoryCode, setCategoryCode] = useState<string>('A');
  const [subcategoryId, setSubcategoryId] = useState<number | ''>('');
  const [customIssueTitle, setCustomIssueTitle] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isEmergency, setIsEmergency] = useState(false);
  const [manualEmergencyToggled, setManualEmergencyToggled] = useState(false);
  const [autoEmergencyNotice, setAutoEmergencyNotice] = useState<string | null>(null);
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [landmark, setLandmark] = useState(() => {
    if (user?.default_landmark) return user.default_landmark;
    try {
      return localStorage.getItem('mpmrs_default_landmark') || '';
    } catch {
      return '';
    }
  });
  const [checklistResponses, setChecklistResponses] = useState<Record<string, unknown>>({});
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);

  // Nearby open issues & +1 upvote state
  const [nearbyIssues, setNearbyIssues] = useState<NearbyComplaint[]>([]);
  const [checkingNearby, setCheckingNearby] = useState(false);
  const [upvotingTicket, setUpvotingTicket] = useState<string | null>(null);
  const [upvotedTickets, setUpvotedTickets] = useState<Record<string, boolean>>({});
  const [nearbyError, setNearbyError] = useState<string | null>(null);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitStep, setSubmitStep] = useState<string>('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateComplaintResponse | null>(null);
  const [copiedTicket, setCopiedTicket] = useState(false);

  useEffect(() => {
    if (user?.phone && !callbackPhone) {
      setCallbackPhone(user.phone);
    }
  }, [user?.phone]);

  useEffect(() => {
    let active = true;
    setLoadingMaster(true);
    Promise.all([api.getMunicipalities(), api.getCategories(), api.getWards()])
      .then(([mList, cList, wList]) => {
        if (!active) return;
        setMunicipalities(mList);
        setCategories(cList);
        setWards(wList);
        if (cList.length > 0) {
          setCategoryCode(cList[0].code);
        }
      })
      .catch((err) => {
        if (!active) return;
        setMasterError(err instanceof Error ? err.message : 'Failed to load master data.');
      })
      .finally(() => {
        if (active) setLoadingMaster(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      stagedFiles.forEach((sf) => {
        if (sf.previewUrl) URL.revokeObjectURL(sf.previewUrl);
      });
    };
  }, []);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.code === categoryCode) || null,
    [categories, categoryCode]
  );

  const selectedSubcategory = useMemo(() => {
    if (!selectedCategory || subcategoryId === '') return null;
    return selectedCategory.subcategories.find((sc) => sc.id === Number(subcategoryId)) || null;
  }, [selectedCategory, subcategoryId]);

  const isOtherUnlistedSelected = useMemo(() => {
    if (!selectedSubcategory) return false;
    return selectedSubcategory.name.toLowerCase().includes('other / unlisted');
  }, [selectedSubcategory]);

  const activeSlaHours = useMemo(() => {
    if (selectedSubcategory?.sla_hours != null) return selectedSubcategory.sla_hours;
    if (selectedCategory?.default_sla_hours != null) return selectedCategory.default_sla_hours;
    return 48;
  }, [selectedSubcategory, selectedCategory]);

  const filteredWards = useMemo(() => {
    if (!municipalityId) return wards;
    return wards.filter((w) => w.municipality_id === Number(municipalityId));
  }, [wards, municipalityId]);

  // Strictly hidden until a specific subcategory (including "Other / Unlisted") is selected
  const activeChecklistQuestions: ChecklistQuestion[] = useMemo(() => {
    if (!selectedCategory || subcategoryId === '' || !selectedSubcategory) return [];
    if (
      Array.isArray(selectedSubcategory.checklist_questions) &&
      selectedSubcategory.checklist_questions.length > 0
    ) {
      return selectedSubcategory.checklist_questions;
    }
    const subTemplate = selectedCategory.checklist_templates.find(
      (tmpl) => tmpl.subcategory_id === selectedSubcategory.id
    );
    if (subTemplate && Array.isArray(subTemplate.questions_json)) {
      return subTemplate.questions_json;
    }
    const catTemplate = selectedCategory.checklist_templates.find(
      (tmpl) => tmpl.subcategory_id === null
    );
    return catTemplate && Array.isArray(catTemplate.questions_json)
      ? catTemplate.questions_json
      : [];
  }, [selectedCategory, selectedSubcategory, subcategoryId]);

  const isOfficialDocOnlyCategory = categoryCode === 'G';
  const isFireCategory = categoryCode === 'H';

  const hasChecklistEmergencyTrigger = useMemo(() => {
    return activeChecklistQuestions.some((q) => {
      const qKey = q.id || q.key || '';
      const isTrigger = Boolean(q.isEmergencyTrigger ?? q.emergency_trigger);
      return isTrigger && checklistResponses[qKey] === true;
    });
  }, [activeChecklistQuestions, checklistResponses]);

  const isCriticalSeveritySubcategory = Boolean(
    selectedSubcategory && selectedSubcategory.default_severity >= 5
  );

  const showEmergencyBanner =
    isSosMode ||
    isFireCategory ||
    isEmergency ||
    isCriticalSeveritySubcategory ||
    hasChecklistEmergencyTrigger;

  // Fetch Two-Tier Emergency Contacts (Main Office + Local Subdivision) using live GPS + corporation
  useEffect(() => {
    if (!isSosMode && !isFireCategory) return;
    let active = true;
    const targetMuniId =
      municipalityId !== '' ? Number(municipalityId) : user?.municipality_id ?? null;
    const activePreset = SOS_EMERGENCY_PRESETS.find((p) => p.key === selectedSosPresetKey);
    const targetCat = isSosMode ? activePreset?.categoryCode || 'H' : categoryCode;

    setLoadingContacts(true);
    api
      .getEmergencyContacts({
        municipalityId: targetMuniId,
        lat: latitude,
        lng: longitude,
        categoryCode: targetCat,
      })
      .then((resp) => {
        if (active) setEmergencyContactsResp(resp);
      })
      .catch(() => {
        if (active) setEmergencyContactsResp(null);
      })
      .finally(() => {
        if (active) setLoadingContacts(false);
      });

    return () => {
      active = false;
    };
  }, [isSosMode, isFireCategory, municipalityId, user?.municipality_id, latitude, longitude, selectedSosPresetKey, categoryCode]);

  const activeMunicipalityName = useMemo(() => {
    if (emergencyContactsResp?.resolved_municipality_name) {
      return emergencyContactsResp.resolved_municipality_name;
    }
    if (locationResolution?.response.matched && locationResolution.response.municipality) {
      return `${locationResolution.response.municipality.name} (${locationResolution.response.municipality.code})`;
    }
    if (municipalityId !== '') {
      const found = municipalities.find((m) => m.id === Number(municipalityId));
      if (found) return `${found.name} (${found.code})`;
    }
    return null;
  }, [emergencyContactsResp, locationResolution, municipalityId, municipalities]);

  // Query nearby open complaints within 50m in standard mode
  useEffect(() => {
    if (isSosMode || latitude == null || longitude == null || !categoryCode) {
      setNearbyIssues([]);
      setNearbyError(null);
      return;
    }

    let active = true;
    setCheckingNearby(true);
    setNearbyError(null);

    api
      .getNearbyComplaints({
        lat: latitude,
        lng: longitude,
        category_code: categoryCode,
        radius_m: 50,
      })
      .then((list) => {
        if (!active) return;
        setNearbyIssues(list);
      })
      .catch(() => {
        if (!active) return;
        setNearbyIssues([]);
      })
      .finally(() => {
        if (active) setCheckingNearby(false);
      });

    return () => {
      active = false;
    };
  }, [isSosMode, latitude, longitude, categoryCode]);

  const acquireLiveGpsForSos = () => {
    if (!navigator.geolocation) {
      setSosGpsError(t('mapGpsUnsupported'));
      return;
    }
    setSosGpsLocating(true);
    setSosGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setSosGpsLocating(false);
        handleMapLocationChange({ latitude: lat, longitude: lng, source: 'gps' });
      },
      () => {
        setSosGpsLocating(false);
        setSosGpsError(t('mapGpsUnavailable'));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const enterSosMode = (presetKey?: string) => {
    setIsSosMode(true);
    setSubmitError(null);
    if (presetKey) {
      setSelectedSosPresetKey(presetKey);
    }
    if (latitude == null || longitude == null) {
      acquireLiveGpsForSos();
    }
  };

  const handleCategorySelect = (code: string) => {
    setCategoryCode(code);
    setSubcategoryId('');
    setCustomIssueTitle('');
    setChecklistResponses({});
    setManualEmergencyToggled(false);

    if (code === 'H') {
      setIsEmergency(true);
      setAutoEmergencyNotice(
        isTamil
          ? 'பிரிவு H (தீயணைப்பு & அவசர மீட்பு) தானாகவே உடனடி அவசர முன்னுரிமையை இயக்கும்.'
          : 'Category H (Fire & Emergency Rescue) automatically enables CRITICAL FAST-TRACK.'
      );
    } else {
      setIsEmergency(false);
      setAutoEmergencyNotice(null);
    }

    const defaultStage: MediaStage = code === 'G' ? 'OFFICIAL_DOC' : 'INTAKE';
    setStagedFiles((prev) => prev.map((sf) => ({ ...sf, stage: defaultStage })));
  };

  const handleSubcategoryChange = (rawVal: string) => {
    const nextId = rawVal ? Number(rawVal) : '';
    setSubcategoryId(nextId);
    setChecklistResponses({});
    setManualEmergencyToggled(false);

    const chosen = selectedCategory?.subcategories.find((sc) => sc.id === Number(rawVal)) || null;
    if (!chosen || !chosen.name.toLowerCase().includes('other / unlisted')) {
      setCustomIssueTitle('');
    }

    const shouldAutoEmergency =
      categoryCode === 'H' || Boolean(chosen && chosen.default_severity >= 5);

    setIsEmergency(shouldAutoEmergency);
    if (categoryCode === 'H') {
      setAutoEmergencyNotice(
        isTamil
          ? 'பிரிவு H (தீயணைப்பு & அவசர மீட்பு) தானாகவே உடனடி அவசர முன்னுரிமையை இயக்கும்.'
          : 'Category H (Fire & Emergency Rescue) automatically enables CRITICAL FAST-TRACK.'
      );
    } else if (chosen && chosen.default_severity >= 5) {
      const displayName = isTamil ? chosen.name_ta || chosen.name : chosen.name;
      setAutoEmergencyNotice(
        isTamil
          ? `தீவிரம் 5/5 அவசர பிரச்சனை ("${displayName}") தானாகவே அவசர முன்னுரிமையை இயக்கியது.`
          : `Severity 5/5 critical problem ("${displayName}") automatically enabled Civic Emergency Fast-Track.`
      );
    } else {
      setAutoEmergencyNotice(null);
    }
  };

  const handleMunicipalityDropdownChange = (rawVal: string) => {
    const nextId = rawVal ? Number(rawVal) : '';
    setMunicipalityId(nextId);
    setSelectedWardId(null);
    setLocationResolution(null);

    if (nextId !== '') {
      const targetMuni = municipalities.find((m) => m.id === nextId);
      if (targetMuni?.center_lat != null && targetMuni?.center_lng != null) {
        setMapFocusCenter({ lat: targetMuni.center_lat, lng: targetMuni.center_lng, zoom: 12 });
      } else {
        const firstWard = wards.find((w) => w.municipality_id === nextId);
        if (firstWard?.center_lat != null && firstWard?.center_lng != null) {
          setMapFocusCenter({ lat: firstWard.center_lat, lng: firstWard.center_lng, zoom: 13 });
        }
      }
    } else {
      setMapFocusCenter({ lat: 11.1271, lng: 78.6569, zoom: 7 });
    }
  };

  const handleMapLocationChange = async ({
    latitude: lat,
    longitude: lng,
    wardId,
    source = 'click',
  }: MapLocationChange) => {
    setLatitude(lat);
    setLongitude(lng);

    if (lat == null || lng == null || source === 'clear') {
      setSelectedWardId(null);
      setLocationResolution(null);
      return;
    }

    if (wardId !== undefined) {
      setSelectedWardId(wardId);
    }

    const previousMuniId =
      municipalityId === '' ? user?.municipality_id ?? null : Number(municipalityId);
    setResolvingLocation(true);
    try {
      const resolved = await api.resolveLocation(lat, lng);
      if (resolved.matched && resolved.municipality) {
        const wasAutoCorrected = Boolean(
          (previousMuniId != null && previousMuniId !== resolved.municipality.id) ||
            (user?.municipality_id != null && user.municipality_id !== resolved.municipality.id)
        );
        setMunicipalityId(resolved.municipality.id);
        setSelectedWardId(resolved.ward?.id ?? wardId ?? null);
        setLocationResolution({
          response: resolved,
          wasAutoCorrected,
          sourceTrigger: source,
        });
      } else {
        setLocationResolution({
          response: resolved,
          wasAutoCorrected: false,
          sourceTrigger: source,
        });
      }
    } catch {
      // Keep manual selection if resolve-location fails transiently
    } finally {
      setResolvingLocation(false);
    }
  };

  const handleUpvoteNearby = async (ticketNo: string) => {
    setUpvotingTicket(ticketNo);
    setNearbyError(null);
    try {
      const updated = await api.upvoteComplaint(ticketNo);
      setUpvotedTickets((prev) => ({ ...prev, [ticketNo]: true }));
      setNearbyIssues((prev) =>
        prev.map((item) =>
          item.ticket_no === ticketNo
            ? { ...item, upvote_count: updated.upvote_count, priority_band: updated.priority_band }
            : item
        )
      );
    } catch (err) {
      setNearbyError(err instanceof Error ? err.message : 'Could not upvote nearby ticket.');
    } finally {
      setUpvotingTicket(null);
    }
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const defaultStage: MediaStage = isOfficialDocOnlyCategory ? 'OFFICIAL_DOC' : 'INTAKE';
    const next: StagedFile[] = Array.from(files).map((file) => ({
      id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      stage: defaultStage,
      previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
    }));
    setStagedFiles((prev) => [...prev, ...next]);
  };

  const handleRemoveFile = (id: string) => {
    setStagedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const handleChecklistChange = (key: string, value: unknown) => {
    setChecklistResponses((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmitSos = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!callbackPhone.trim()) {
      setSubmitError(t('sosErrNoPhone'));
      return;
    }
    if (latitude == null && longitude == null && !landmark.trim()) {
      setSubmitError(t('sosErrNoLoc'));
      return;
    }

    const preset =
      SOS_EMERGENCY_PRESETS.find((p) => p.key === selectedSosPresetKey) || SOS_EMERGENCY_PRESETS[0];
    const targetCat = categories.find((c) => c.code === preset.categoryCode);
    const targetSub = targetCat?.subcategories.find(
      (sc) => (sc.subcategory_code || '').toUpperCase() === preset.subcategoryCode
    );

    const gpsSummary =
      latitude != null && longitude != null
        ? ` Live GPS: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}.`
        : '';
    const landmarkSummary = landmark.trim() ? ` Landmark: ${landmark.trim()}.` : '';
    const corpSummary = activeMunicipalityName ? ` Corporation: ${activeMunicipalityName}.` : '';

    setSubmitting(true);
    try {
      setSubmitStep(t('sosSubmittingBtn'));
      const resp = await api.createComplaint({
        category_code: preset.categoryCode,
        subcategory_id: targetSub?.id ?? null,
        title: `SOS EMERGENCY: ${preset.label}${landmark.trim() ? ` near ${landmark.trim()}` : ''}`,
        description: `1-Tap Emergency SOS Alert dispatched for ${preset.label}.${corpSummary}${gpsSummary}${landmarkSummary} Immediate officer callback requested on ${callbackPhone.trim()}.`,
        latitude,
        longitude,
        landmark: landmark.trim() || null,
        municipality_id: municipalityId === '' ? null : Number(municipalityId),
        ward_id: selectedWardId,
        is_emergency: true,
        is_sos_mode: true,
        citizen_callback_phone: callbackPhone.trim(),
        checklist_responses: {},
        media_items: [],
      });

      setResult(resp);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to send 1-Tap SOS Alert.');
    } finally {
      setSubmitting(false);
      setSubmitStep('');
    }
  };

  const handleSubmitStandard = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (isOtherUnlistedSelected && !customIssueTitle.trim()) {
      setSubmitError(
        isTamil
          ? 'சமர்ப்பிக்கும் முன் பட்டியலில் இல்லாத உங்கள் பிரச்சனையை எழுதவும்.'
          : 'Please type your unlisted problem before submitting.'
      );
      return;
    }

    if (latitude == null && longitude == null && !landmark.trim() && !selectedWardId) {
      setSubmitError(
        isTamil
          ? 'வரைபடத்தில் இடத்தைக் குறிக்கவும், நேரடி GPS-ஐ அழுத்தவும், அல்லது அடையாள இடத்தை எழுதவும்.'
          : 'Please drop a GPS pin on the map, tap "Use Live Location", or type a landmark/address.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const uploadedAttachments: MediaAttachmentPayload[] = [];
      for (let i = 0; i < stagedFiles.length; i += 1) {
        const item = stagedFiles[i];
        setSubmitStep(
          isTamil
            ? `கோப்பு ${i + 1}/${stagedFiles.length} பதிவேற்றப்படுகிறது (${item.file.name})...`
            : `Uploading file ${i + 1} of ${stagedFiles.length} (${item.file.name})...`
        );
        const uploaded = await api.uploadMedia(item.file, item.stage);
        uploadedAttachments.push({
          media_stage: uploaded.media_stage,
          storage_bucket: uploaded.storage_bucket,
          object_key: uploaded.object_key,
          file_name: uploaded.file_name,
          mime_type: uploaded.mime_type,
          file_size_bytes: uploaded.file_size_bytes,
          is_restricted: false,
        });
      }

      setSubmitStep(
        isTamil
          ? 'வார்டு இணைப்பு, முன்னுரிமை மதிப்பெண் & அருகிலுள்ள புகார்கள் சரிபார்க்கப்படுகின்றன...'
          : 'Running ward routing, priority scoring & duplicate scan...'
      );
      const response = await api.createComplaint({
        category_code: categoryCode,
        subcategory_id: subcategoryId === '' ? null : Number(subcategoryId),
        custom_issue_title: isOtherUnlistedSelected ? customIssueTitle.trim() : null,
        title: title.trim(),
        description: description.trim(),
        latitude,
        longitude,
        landmark: landmark.trim() || null,
        municipality_id: municipalityId === '' ? null : Number(municipalityId),
        ward_id: selectedWardId,
        is_emergency: isEmergency || isFireCategory || isCriticalSeveritySubcategory,
        is_sos_mode: false,
        citizen_callback_phone: callbackPhone.trim() || null,
        checklist_responses: checklistResponses,
        media_items: uploadedAttachments,
      });

      setResult(response);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit complaint.');
    } finally {
      setSubmitting(false);
      setSubmitStep('');
    }
  };

  const resetForm = () => {
    setResult(null);
    setIsSosMode(false);
    setSubcategoryId('');
    setCustomIssueTitle('');
    setTitle('');
    setDescription('');
    setIsEmergency(categoryCode === 'H');
    setManualEmergencyToggled(false);
    setAutoEmergencyNotice(null);
    setChecklistResponses({});
    setLandmark('');
    setLatitude(null);
    setLongitude(null);
    setSelectedWardId(null);
    setLocationResolution(null);
    setNearbyIssues([]);
    stagedFiles.forEach((sf) => {
      if (sf.previewUrl) URL.revokeObjectURL(sf.previewUrl);
    });
    setStagedFiles([]);
  };

  // Reusable Two-Tier Live Emergency Contact Cards (Main Office + Local Subdivision)
  const renderTwoTierCallCards = (compact = false) => {
    const mainContacts = emergencyContactsResp?.main_office_contacts || [];
    const subContacts = emergencyContactsResp?.subdivision_contacts || [];
    const primaryMain: EmergencyContact | null = mainContacts[0] || null;
    const primarySub: EmergencyContact | null = subContacts[0] || null;

    if (loadingContacts) {
      return (
        <div className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-red-600" />
          {t('sosLoadingContacts')}
        </div>
      );
    }

    if (!primaryMain && !primarySub) {
      return (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
          {t('sosNoLocalYet')}
        </div>
      );
    }

    const renderTierCard = (
      tierTitle: string,
      badgeBg: string,
      contact: EmergencyContact,
      extraSubtitle?: string | null
    ) => {
      const dialTarget = contact.phone_number.replace(/[^+\d]/g, '');
      return (
        <a
          key={contact.id}
          href={`tel:${dialTarget}`}
          className="group flex flex-col justify-between gap-3 rounded-2xl border-2 border-red-200 bg-red-50/70 p-4 transition hover:border-red-600 hover:bg-red-50"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${badgeBg}`}
              >
                {tierTitle}
              </span>
              {contact.municipality_code && (
                <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
                  {contact.municipality_code}
                </span>
              )}
            </div>
            <div className="mt-2 text-sm font-extrabold text-slate-900">{contact.wing_name}</div>
            <div className="mt-0.5 text-xs font-medium text-slate-600">
              {extraSubtitle || contact.contact_person || contact.municipality_name || '24x7 Duty Control Room'}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-red-200/70 pt-3">
            <span className="font-mono text-base font-extrabold text-red-800">
              {contact.phone_number}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition group-hover:bg-red-700">
              <PhoneCall className="h-3.5 w-3.5" />
              {t('sosTapToCall')}
            </span>
          </div>
        </a>
      );
    };

    return (
      <div className="mt-4 space-y-3">
        <div className="grid gap-3 md:grid-cols-2">
          {primaryMain &&
            renderTierCard(
              t('sosMainOfficeTitle'),
              'bg-red-700 text-white',
              primaryMain,
              primaryMain.municipality_name || primaryMain.contact_person
            )}
          {primarySub &&
            renderTierCard(
              t('sosSubdivisionTitle'),
              'bg-slate-900 text-white',
              primarySub,
              emergencyContactsResp?.resolved_subdivision_name ||
                primarySub.subdivision_name ||
                primarySub.contact_person
            )}
        </div>

        {/* Optional additional specialized wing lines (e.g. TNEB / Water / Fire) when not compact */}
        {!compact && mainContacts.length > 1 && (
          <div className="grid gap-2 sm:grid-cols-3">
            {mainContacts.slice(1, 4).map((ec) => (
              <a
                key={ec.id}
                href={`tel:${ec.phone_number.replace(/[^+\d]/g, '')}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs transition hover:border-red-400 hover:bg-red-50/40"
              >
                <div className="min-w-0">
                  <div className="truncate font-bold text-slate-800">{ec.wing_name}</div>
                  <div className="font-mono font-extrabold text-red-700">{ec.phone_number}</div>
                </div>
                <Phone className="h-4 w-4 shrink-0 text-red-600" />
              </a>
            ))}
          </div>
        )}
      </div>
    );
  };

  if (loadingMaster) {
    return (
      <div className="mx-auto flex max-w-4xl items-center justify-center gap-3 px-4 py-24 text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-civic-600" />
        <span className="text-sm font-semibold">{t('submitLoadingMaster')}</span>
      </div>
    );
  }

  // ============================================================================
  // Instant DAA Routing & Priority Result Card
  // ============================================================================
  if (result) {
    const { complaint, daa_routing, duplicate_candidates } = result;
    const reason = complaint.priority_reason || {};
    const isSosResult = Boolean(complaint.is_sos_mode);

    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div
          className={`overflow-hidden rounded-3xl border bg-white shadow-xl ${
            isSosResult ? 'border-red-300' : 'border-emerald-200'
          }`}
        >
          <div
            className={`px-6 py-6 text-white sm:px-8 ${
              isSosResult
                ? 'bg-gradient-to-r from-red-600 to-rose-700'
                : 'bg-gradient-to-r from-emerald-600 to-teal-700'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
                  {isSosResult ? (
                    <Siren className="h-7 w-7 text-red-100" />
                  ) : (
                    <CheckCircle2 className="h-7 w-7 text-emerald-100" />
                  )}
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider opacity-90">
                    {isSosResult ? t('resultSosHeader') : t('resultStdHeader')}
                  </div>
                  <h1 className="mt-0.5 font-mono text-2xl font-extrabold tracking-tight">
                    {complaint.ticket_no}
                  </h1>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(complaint.ticket_no);
                  setCopiedTicket(true);
                  setTimeout(() => setCopiedTicket(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/25"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedTicket ? t('copiedText') : t('copyTicketNo')}
              </button>
            </div>
          </div>

          <div className="space-y-6 p-6 sm:p-8">
            {isSosResult && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-950">
                <div>
                  <div className="font-extrabold uppercase tracking-wide text-red-800">
                    {t('resultSosNoticeTitle')}
                  </div>
                  <p className="mt-1">
                    {t('resultCallbackLabel')}{' '}
                    <strong className="font-mono">{complaint.citizen_callback_phone || '—'}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href="tel:101"
                    className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    {t('sosCall101')}
                  </a>
                  <a
                    href="tel:112"
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    {t('sosCall112')}
                  </a>
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {t('resultPriorityLabel')}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <PriorityBadge
                    band={complaint.priority_band}
                    score={complaint.priority_score}
                    isEmergency={complaint.is_emergency}
                  />
                </div>
                {reason.emergency_reason && (
                  <p className="mt-2 text-xs font-semibold text-rose-700">
                    {reason.emergency_reason}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {t('resultDeadlineLabel')}
                </div>
                <div className="mt-1.5 text-sm font-bold text-slate-900">
                  {formatDateTime(complaint.deadline_at)}
                </div>
                <div className="mt-1.5">
                  <SlaCountdown deadlineAt={complaint.deadline_at} status={complaint.status} />
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {t('resultStatusLabel')}
                </div>
                <div className="mt-2">
                  <StatusBadge status={complaint.status} />
                </div>
                <div className="mt-2 text-xs text-slate-500">
                  {t('resultMethodLabel')}{' '}
                  <span className="font-semibold">{daa_routing.routing_method}</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-civic-900">
                <Building2 className="h-4 w-4 text-civic-600" />
                {t('resultRoutingTitle')}
              </div>
              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <span className="text-xs font-semibold uppercase text-slate-500">
                    {t('resultMuniZoneLabel')}
                  </span>
                  <div className="font-bold text-slate-900">
                    {daa_routing.municipality_name || 'Pending'}
                    {daa_routing.zone_name ? ` • ${daa_routing.zone_name}` : ''}
                  </div>
                </div>
                <div>
                  <span className="text-xs font-semibold uppercase text-slate-500">
                    {t('resultWardLabel')}
                  </span>
                  <div className="font-bold text-slate-900">
                    {daa_routing.ward_number
                      ? `${t('wardWord')} ${daa_routing.ward_number} — ${daa_routing.ward_name}`
                      : 'Main Office'}
                  </div>
                </div>
                <div>
                  <span className="text-xs font-semibold uppercase text-slate-500">
                    {t('resultDeptSubLabel')}
                  </span>
                  <div className="font-bold text-slate-900">
                    {daa_routing.subdivision_name || daa_routing.department_name || 'Pending'}
                  </div>
                </div>
                <div>
                  <span className="text-xs font-semibold uppercase text-slate-500">
                    {t('resultTeamLabel')}
                  </span>
                  <div className="font-bold text-slate-900">
                    {daa_routing.recommended_team_name
                      ? `${daa_routing.recommended_team_name} (${daa_routing.recommended_team_open_load ?? 0})`
                      : t('notDispatchedYet')}
                  </div>
                </div>
              </div>
            </div>

            {duplicate_candidates.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
                  <Layers className="h-4 w-4 text-amber-700" />
                  {t('resultDupTitle')} ({duplicate_candidates.length})
                </div>
                <div className="mt-3 space-y-2">
                  {duplicate_candidates.map((dup) => (
                    <div
                      key={dup.primary_complaint_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-mono font-bold text-civic-700">
                          {dup.primary_ticket_no}
                        </span>
                        <span className="mx-2 text-slate-300">|</span>
                        <span className="font-semibold text-slate-800">{dup.primary_title}</span>
                      </div>
                      <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                        {(dup.similarity_score * 100).toFixed(0)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('resultSubmitAnother')}
              </button>
              <Link
                to={`/complaints/${complaint.id}`}
                className="inline-flex items-center gap-2 rounded-xl bg-civic-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-civic-700"
              >
                {t('resultTrackLive')}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const slaBadgeStyle =
    activeSlaHours <= 6
      ? 'bg-red-100 text-red-800 ring-red-300'
      : activeSlaHours <= 24
        ? 'bg-amber-100 text-amber-900 ring-amber-300'
        : 'bg-sky-50 text-sky-800 ring-sky-200';

  const headlinePlaceholder = getDynamicHeadlinePlaceholder(
    categoryCode,
    selectedSubcategory,
    isTamil
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-5">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          {t('submitPageTitle')}
        </h1>
        <p className="mt-1 text-sm text-slate-600">{t('submitPageSubtitle')}</p>
      </div>

      {/* Prominent 1-Tap Emergency SOS Toggle Banner at very top of /submit */}
      <div
        className={`mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 p-4 shadow-md transition ${
          isSosMode
            ? 'border-red-600 bg-gradient-to-r from-red-700 to-rose-700 text-white'
            : 'border-red-400 bg-gradient-to-r from-red-50 to-rose-50 text-red-950'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              isSosMode ? 'bg-white/20 text-white' : 'bg-red-600 text-white shadow-sm'
            }`}
          >
            <Siren className={`h-6 w-6 ${isSosMode ? 'animate-pulse' : ''}`} />
          </div>
          <div>
            <div className="text-sm font-extrabold sm:text-base">
              {isSosMode ? t('sosBannerTitleActive') : t('sosBannerTitle')}
            </div>
            <p className={`mt-0.5 text-xs ${isSosMode ? 'text-red-100' : 'text-red-800'}`}>
              {isSosMode ? t('sosBannerDescActive') : t('sosBannerDesc')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => (isSosMode ? setIsSosMode(false) : enterSosMode())}
          className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold shadow transition ${
            isSosMode
              ? 'bg-white text-red-700 hover:bg-red-50'
              : 'bg-red-600 text-white hover:bg-red-700'
          }`}
        >
          <Siren className="h-4 w-4" />
          {isSosMode ? t('sosBtnExit') : t('sosBtnActivate')}
        </button>
      </div>

      {masterError && (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <div className="font-bold">{t('submitMasterErrTitle')}</div>
            <div>{masterError}</div>
          </div>
        </div>
      )}

      {/* ========================================================================
          MODE A: TRUE 1-TAP EMERGENCY SOS & DIRECT CALL MODE
          (Standard Headline, Description, Checklist & Photo Upload completely hidden)
         ======================================================================== */}
      {isSosMode ? (
        <form onSubmit={handleSubmitSos} className="space-y-6">
          {/* (a) Immediate Two-Tier 1-Tap Direct Call Cards + 101 / 112 */}
          <section className="rounded-3xl border-2 border-red-300 bg-white p-6 shadow-md">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-extrabold text-red-900">
                  <PhoneCall className="h-5 w-5 text-red-600" />
                  {t('sosCallSectionTitle')}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {t('sosCallSectionDesc')}
                  {activeMunicipalityName ? (
                    <>
                      {' '}
                      {t('sosDetectedCorpPrefix')}{' '}
                      <strong className="text-slate-900">{activeMunicipalityName}</strong>
                      {emergencyContactsResp?.resolved_subdivision_name
                        ? ` • ${t('sosDetectedSubPrefix')} ${emergencyContactsResp.resolved_subdivision_name}`
                        : ''}
                    </>
                  ) : null}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="tel:101"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition hover:bg-red-700"
                >
                  <Phone className="h-4 w-4" />
                  {t('sosCall101')}
                </a>
                <a
                  href="tel:112"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition hover:bg-slate-800"
                >
                  <Phone className="h-4 w-4" />
                  {t('sosCall112')}
                </a>
              </div>
            </div>

            {renderTwoTierCallCards(false)}
          </section>

          {/* (b) Auto-Locked Live GPS Location + Map Pin + Optional 1-Line Landmark */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <MapPin className="h-4 w-4 text-red-600" />
                  {t('sosGpsTitle')}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {sosGpsLocating
                    ? t('sosGpsLockingHint')
                    : latitude != null && longitude != null
                      ? `${t('sosGpsLockedHintPrefix')} ${latitude.toFixed(6)}, ${longitude.toFixed(6)} ${t('sosGpsAdjustHint')}`
                      : t('sosGpsFallbackHint')}
                </p>
              </div>
              <button
                type="button"
                onClick={acquireLiveGpsForSos}
                disabled={sosGpsLocating}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
              >
                <Crosshair className={`h-3.5 w-3.5 ${sosGpsLocating ? 'animate-spin' : ''}`} />
                {sosGpsLocating ? t('sosGpsLockingBtn') : t('sosGpsRelockBtn')}
              </button>
            </div>

            {sosGpsError && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900">
                {sosGpsError}
              </div>
            )}

            {locationResolution?.response.matched && locationResolution.response.municipality && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  {t('corpAutoSelected')}
                  {locationResolution.response.municipality.name} (
                  {locationResolution.response.municipality.code})
                  {locationResolution.response.ward
                    ? ` • ${t('wardWord')} ${locationResolution.response.ward.ward_number} (${locationResolution.response.ward.name})`
                    : ''}
                </span>
              </div>
            )}

            <div className="mt-3">
              <WardMapPicker
                wards={filteredWards}
                latitude={latitude}
                longitude={longitude}
                focusCenter={mapFocusCenter}
                onChange={handleMapLocationChange}
                heightClass="h-52"
              />
            </div>

            <div className="mt-3">
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                {t('sosLandmarkLabel')}
              </label>
              <input
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder={t('sosLandmarkPlaceholder')}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-red-600 focus:ring-2 focus:ring-red-600/20"
              />
            </div>
          </section>

          {/* (c) 1-Tap Emergency Type Quick Pills + Citizen Callback Phone Number */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-extrabold text-slate-900">{t('sosTypeTitle')}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{t('sosTypeSubtitle')}</p>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {SOS_EMERGENCY_PRESETS.map((preset) => {
                const active = selectedSosPresetKey === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => setSelectedSosPresetKey(preset.key)}
                    className={`flex flex-col items-start rounded-2xl border-2 p-3.5 text-left transition ${
                      active
                        ? 'border-red-600 bg-red-600 text-white shadow-md'
                        : 'border-slate-200 bg-slate-50 text-slate-900 hover:border-red-300 hover:bg-red-50/40'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-extrabold">
                        {isTamil ? preset.labelTa : preset.label}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {preset.subcategoryCode}
                      </span>
                    </div>
                    <span
                      className={`mt-1 text-[11px] ${active ? 'text-red-100' : 'text-slate-500'}`}
                    >
                      {isTamil ? preset.hintTa : preset.hint}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                <Phone className="h-3.5 w-3.5 text-red-600" />
                {t('sosCallbackLabel')}
              </label>
              <input
                type="tel"
                required
                value={callbackPhone}
                onChange={(e) => setCallbackPhone(e.target.value)}
                placeholder="+91-9840100001"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold outline-none focus:border-red-600 focus:ring-2 focus:ring-red-600/20 sm:max-w-md"
              />
              <p className="mt-1 text-[11px] text-slate-500">{t('sosCallbackHelp')}</p>
            </div>
          </section>

          {submitError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <span>{submitError}</span>
            </div>
          )}

          {/* (d) Single Large Red 1-Tap SOS Dispatch Button */}
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-red-600 px-6 py-4 text-base font-extrabold text-white shadow-xl transition hover:bg-red-700 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Siren className="h-5 w-5" />
            )}
            {submitting ? submitStep || t('sosSubmittingBtn') : t('sosSubmitBtn')}
          </button>
        </form>
      ) : (
        /* ======================================================================
           MODE B: STANDARD FULL SMART SUBMISSION FORM (Categories A-H + A1-H6)
           ====================================================================== */
        <>
          {/* Direct Category H Banner + Two-Tier Call Cards + 1-Tap Switch to SOS */}
          {isFireCategory && (
            <div className="mb-6 rounded-2xl border-2 border-red-600 bg-white p-5 shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-red-600 p-4 text-white">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20">
                    <Flame className="h-6 w-6 text-white" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold uppercase tracking-wide">
                      {t('catHBannerTitle')}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-red-50">
                      {t('catHBannerDesc')}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="tel:101"
                    className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-red-700 shadow hover:bg-red-50"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    {t('sosCall101')}
                  </a>
                  <a
                    href="tel:112"
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-950 px-3 py-2 text-xs font-extrabold text-white shadow hover:bg-slate-900"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    {t('sosCall112')}
                  </a>
                  <button
                    type="button"
                    onClick={() => enterSosMode('fire')}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/40 bg-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-white/25"
                  >
                    <Siren className="h-3.5 w-3.5" />
                    {t('catHUseSosBtn')}
                  </button>
                </div>
              </div>
              {renderTwoTierCallCards(true)}
            </div>
          )}

          {/* Non-Fire Emergency Fast-Track Banner */}
          {showEmergencyBanner && !isFireCategory && (
            <div className="mb-6 flex items-start gap-3.5 rounded-2xl border-2 border-red-500 bg-red-600 p-4 text-white shadow-lg">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20">
                <ShieldAlert className="h-6 w-6 text-white" />
              </div>
              <div>
                <div className="text-sm font-extrabold uppercase tracking-wide">
                  {t('emergencyFastTrackTitle')}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-red-50">
                  {t('emergencyFastTrackDesc')}
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmitStandard} className="space-y-6">
            {/* Step 1: Category (A–H), Subcategory, Optional Other Input, & Tailored Checklist */}
            <section className="calm-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#0E222B]">{t('step1Title')}</h2>
                <span className="text-xs font-medium text-slate-500">{t('step1Hint')}</span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {categories.map((cat) => {
                  const selected = cat.code === categoryCode;
                  const isCatH = cat.code === 'H';
                  const catName = isTamil ? cat.name_ta || cat.name : cat.name;
                  const catDesc = isTamil ? cat.description_ta || cat.description : cat.description;
                  const calmCatTone: Record<
                    string,
                    { pill: string; activePill: string; activeCard: string }
                  > = {
                    A: {
                      pill: 'bg-[#EBF4FA] text-[#1D4E89] border-[#C8DFEE]',
                      activePill: 'bg-[#5B97B8] text-white border-[#5B97B8]',
                      activeCard: 'border-[#5B97B8] bg-[#EBF4FA]/75 ring-2 ring-[#5B97B8]/25',
                    },
                    B: {
                      pill: 'bg-[#EDF6F1] text-[#2D6A4F] border-[#C6E0D1]',
                      activePill: 'bg-[#74A88B] text-white border-[#74A88B]',
                      activeCard: 'border-[#74A88B] bg-[#EDF6F1]/75 ring-2 ring-[#74A88B]/25',
                    },
                    C: {
                      pill: 'bg-[#EFF1F9] text-[#3F4E87] border-[#CED5EB]',
                      activePill: 'bg-[#7382B5] text-white border-[#7382B5]',
                      activeCard: 'border-[#7382B5] bg-[#EFF1F9]/75 ring-2 ring-[#7382B5]/25',
                    },
                    D: {
                      pill: 'bg-[#E9F5F5] text-[#0F6B6E] border-[#C1E0E0]',
                      activePill: 'bg-[#559EA0] text-white border-[#559EA0]',
                      activeCard: 'border-[#559EA0] bg-[#E9F5F5]/75 ring-2 ring-[#559EA0]/25',
                    },
                    E: {
                      pill: 'bg-[#F1F5EC] text-[#4A6633] border-[#CFDDBB]',
                      activePill: 'bg-[#86A36D] text-white border-[#86A36D]',
                      activeCard: 'border-[#86A36D] bg-[#F1F5EC]/75 ring-2 ring-[#86A36D]/25',
                    },
                    F: {
                      pill: 'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE]',
                      activePill: 'bg-[#D4AA61] text-white border-[#D4AA61]',
                      activeCard: 'border-[#D4AA61] bg-[#FBF5E8]/75 ring-2 ring-[#D4AA61]/25',
                    },
                    G: {
                      pill: 'bg-[#F4EFF9] text-[#5E477A] border-[#DACCE8]',
                      activePill: 'bg-[#957DAD] text-white border-[#957DAD]',
                      activeCard: 'border-[#957DAD] bg-[#F4EFF9]/75 ring-2 ring-[#957DAD]/25',
                    },
                    H: {
                      pill: 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4]',
                      activePill: 'bg-[#CE8278] text-white border-[#CE8278]',
                      activeCard: 'border-[#CE8278] bg-[#FBF0EE]/85 ring-2 ring-[#CE8278]/30',
                    },
                  };
                  const tone = calmCatTone[cat.code] || calmCatTone.A;
                  return (
                    <button
                      key={cat.code}
                      type="button"
                      onClick={() => handleCategorySelect(cat.code)}
                      className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 ${
                        selected
                          ? tone.activeCard
                          : isCatH
                            ? 'border-[#E8C9C4] bg-[#FBF0EE]/45 hover:border-[#CE8278] hover:bg-[#FBF0EE]/75'
                            : 'border-[#DCE6E9] bg-white hover:border-[#0F766E]/40 hover:bg-[#F2F6F7]/70'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full border text-xs font-extrabold ${
                            selected ? tone.activePill : tone.pill
                          }`}
                        >
                          {cat.code}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums ${
                            isCatH ? 'text-[#9A3D3D]' : 'text-slate-500'
                          }`}
                        >
                          {isCatH && <Flame className="h-3 w-3" />}
                          {t('slaShortPrefix')} {cat.default_sla_hours}h
                        </span>
                      </div>
                      <div className="mt-2.5 text-sm font-bold text-[#0E222B]">{catName}</div>
                      <div className="mt-1 line-clamp-2 text-xs text-slate-500">{catDesc}</div>
                    </button>
                  );
                })}
              </div>

              {/* Subcategory + Dynamic SLA Badge & Emergency Toggle */}
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {t('subcatLabel')}
                    </label>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${slaBadgeStyle}`}
                    >
                      <Clock className="h-3 w-3" />
                      {t('slaTargetLabel')} {activeSlaHours}h
                    </span>
                  </div>
                  <select
                    value={subcategoryId}
                    onChange={(e) => handleSubcategoryChange(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                  >
                    <option value="">{t('subcatPlaceholder')}</option>
                    {selectedCategory?.subcategories.map((sc) => {
                      const subLabel = isTamil ? sc.name_ta || sc.name : sc.name;
                      return (
                        <option key={sc.id} value={sc.id}>
                          {sc.subcategory_code ? `[${sc.subcategory_code}] ` : ''}
                          {subLabel} — {t('severityWord')} {sc.default_severity}/5 (
                          {sc.sla_hours ?? selectedCategory.default_sla_hours}h)
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="flex flex-col justify-end gap-2">
                  <label
                    className={`flex cursor-pointer items-center justify-between rounded-xl border px-4 py-2.5 ${
                      isFireCategory || isCriticalSeveritySubcategory
                        ? 'border-red-400 bg-red-50'
                        : 'border-rose-200 bg-rose-50/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <AlertTriangle className="h-4 w-4 text-rose-600" />
                      <div>
                        <div className="text-xs font-bold text-rose-900">
                          {t('civicEmergencyTitle')}
                        </div>
                        <div className="text-[11px] text-rose-700">
                          {isFireCategory
                            ? t('civicEmergencyLockedH')
                            : manualEmergencyToggled
                              ? t('civicEmergencyManual')
                              : t('civicEmergencyAutoReset')}
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={isEmergency || isFireCategory}
                      disabled={isFireCategory}
                      onChange={(e) => {
                        setIsEmergency(e.target.checked);
                        setManualEmergencyToggled(true);
                      }}
                      className="h-4 w-4 rounded border-rose-300 text-rose-600 focus:ring-rose-500 disabled:opacity-80"
                    />
                  </label>

                  {autoEmergencyNotice && (
                    <div className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-800">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-600" />
                      <span>{autoEmergencyNotice}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Required "Specify Your Unlisted Problem" Input */}
              {isOtherUnlistedSelected && (
                <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50/70 p-4">
                  <label className="block text-xs font-extrabold uppercase tracking-wide text-amber-950">
                    {t('otherInputLabel')}
                  </label>
                  <p className="mt-0.5 text-[11px] text-amber-900/80">{t('otherInputHelp')}</p>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={200}
                    value={customIssueTitle}
                    onChange={(e) => setCustomIssueTitle(e.target.value)}
                    placeholder={t('otherInputPlaceholder')}
                    className="mt-2 w-full rounded-xl border border-amber-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              )}

              {/* Tailored Subcategory Diagnostic Checklist — strictly shown ONLY AFTER subcategory selection */}
              {selectedSubcategory && activeChecklistQuestions.length > 0 && (
                <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/80 p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-civic-800">
                      {selectedSubcategory.subcategory_code
                        ? `[${selectedSubcategory.subcategory_code}] `
                        : ''}
                      {isTamil
                        ? selectedSubcategory.name_ta || selectedSubcategory.name
                        : selectedSubcategory.name}{' '}
                      — {t('checklistTitleSuffix')}
                    </div>
                    <span className="text-[11px] text-slate-500">{t('checklistHint')}</span>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    {activeChecklistQuestions.map((q) => {
                      const qKey = q.id || q.key || q.label;
                      const isTrigger = Boolean(q.isEmergencyTrigger ?? q.emergency_trigger);
                      const qLabel = isTamil ? q.label_ta || q.label : q.label;
                      return (
                        <div key={qKey} className="rounded-xl border border-slate-200 bg-white p-3.5">
                          <label className="block text-xs font-semibold text-slate-800">
                            {qLabel}
                            {q.required && <span className="ml-1 text-rose-600">*</span>}
                            {isTrigger && (
                              <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                {t('checklistEmergencyBadge')}
                              </span>
                            )}
                          </label>

                          {q.type === 'boolean' && (
                            <div className="mt-2.5 flex gap-2">
                              {[
                                { label: t('yesLabel'), val: true },
                                { label: t('noLabel'), val: false },
                              ].map((opt) => {
                                const active = checklistResponses[qKey] === opt.val;
                                return (
                                  <button
                                    key={String(opt.val)}
                                    type="button"
                                    onClick={() => handleChecklistChange(qKey, opt.val)}
                                    className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                                      active
                                        ? opt.val && isTrigger
                                          ? 'border-rose-600 bg-rose-600 text-white'
                                          : 'border-civic-600 bg-civic-600 text-white'
                                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {q.type === 'select' && (
                            <select
                              required={Boolean(q.required)}
                              value={String(checklistResponses[qKey] ?? '')}
                              onChange={(e) => handleChecklistChange(qKey, e.target.value)}
                              className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-civic-600"
                            >
                              <option value="">{t('chooseOption')}</option>
                              {(q.options || []).map((opt, idx) => (
                                <option key={opt} value={opt}>
                                  {isTamil && q.options_ta?.[idx] ? q.options_ta[idx] : opt}
                                </option>
                              ))}
                            </select>
                          )}

                          {q.type === 'number' && (
                            <input
                              type="number"
                              min={0}
                              required={Boolean(q.required)}
                              value={
                                checklistResponses[qKey] === undefined
                                  ? ''
                                  : String(checklistResponses[qKey])
                              }
                              onChange={(e) =>
                                handleChecklistChange(
                                  qKey,
                                  e.target.value === '' ? undefined : Number(e.target.value)
                                )
                              }
                              placeholder={t('enterNumber')}
                              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-civic-600"
                            />
                          )}

                          {q.type === 'text' && (
                            <input
                              type="text"
                              required={Boolean(q.required)}
                              value={String(checklistResponses[qKey] ?? '')}
                              onChange={(e) => handleChecklistChange(qKey, e.target.value)}
                              placeholder={
                                q.required ? t('enterDetails') : t('optionalLeaveBlank')
                              }
                              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-civic-600"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Step 2: Issue Summary & Description */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">{t('step2Title')}</h2>

              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    {t('headlineLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    maxLength={300}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={headlinePlaceholder}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    {t('detailsLabel')}
                  </label>
                  <textarea
                    required
                    rows={4}
                    minLength={10}
                    maxLength={5000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t('detailsPlaceholder')}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                  />
                </div>
              </div>
            </section>

            {/* Step 3: Conditional Evidence Upload */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                    {isOfficialDocOnlyCategory ? (
                      <FileText className="h-4 w-4 text-civic-600" />
                    ) : (
                      <Camera className="h-4 w-4 text-civic-600" />
                    )}
                    {t('step3TitlePrefix')} (
                    {isOfficialDocOnlyCategory ? t('step3DocSuffix') : t('step3PhotoSuffix')})
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {isOfficialDocOnlyCategory
                      ? t('step3DescCatG')
                      : isFireCategory
                        ? t('step3DescCatH')
                        : t('step3DescField')}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                    isOfficialDocOnlyCategory
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                      : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                  }`}
                >
                  {isOfficialDocOnlyCategory ? 'OFFICIAL_DOC' : 'INTAKE'}
                </span>
              </div>

              <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-7 text-center transition hover:border-civic-600 hover:bg-civic-50/40">
                <UploadCloud className="h-8 w-8 text-civic-600" />
                <div className="mt-2 text-sm font-bold text-slate-800">
                  {isOfficialDocOnlyCategory ? t('step3UploadDocBtn') : t('step3UploadPhotoBtn')}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {isOfficialDocOnlyCategory ? t('step3SupportsDoc') : t('step3SupportsMedia')}
                </div>
                <input
                  type="file"
                  multiple
                  accept={isOfficialDocOnlyCategory ? '.pdf,image/*' : 'image/*,video/*,.pdf'}
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="hidden"
                />
              </label>

              {stagedFiles.length > 0 && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {stagedFiles.map((sf) => (
                    <div
                      key={sf.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {sf.previewUrl ? (
                          <img
                            src={sf.previewUrl}
                            alt={sf.file.name}
                            className="h-12 w-12 shrink-0 rounded-lg object-cover ring-1 ring-slate-200"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                            <Paperclip className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-800">
                            {sf.file.name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                            <span>{(sf.file.size / 1024).toFixed(1)} KB</span>
                            <span>•</span>
                            <select
                              value={sf.stage}
                              onChange={(e) =>
                                setStagedFiles((prev) =>
                                  prev.map((item) =>
                                    item.id === sf.id
                                      ? { ...item, stage: e.target.value as MediaStage }
                                      : item
                                  )
                                )
                              }
                              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                            >
                              <option value="INTAKE">INTAKE</option>
                              <option value="OFFICIAL_DOC">OFFICIAL_DOC</option>
                            </select>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(sf.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Remove file"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Step 4: Location, Ward Polygon Map & Live Nearby Open Issue Detection */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <MapPin className="h-4 w-4 text-civic-600" />
                  {t('step4Title')}
                </h2>
                <select
                  value={municipalityId}
                  onChange={(e) => handleMunicipalityDropdownChange(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-civic-600"
                >
                  <option value="">
                    {t('allCorporationsPrefix')} ({municipalities.length})
                  </option>
                  {municipalities.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-4">
                <WardMapPicker
                  wards={filteredWards}
                  latitude={latitude}
                  longitude={longitude}
                  focusCenter={mapFocusCenter}
                  onChange={handleMapLocationChange}
                />
              </div>

              {resolvingLocation && (
                <div className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-civic-700">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {t('detectingCorpMsg')}
                </div>
              )}

              {!resolvingLocation && locationResolution && (
                <div
                  className={`mt-3 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
                    locationResolution.response.matched && locationResolution.response.municipality
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                      : 'border-amber-300 bg-amber-50 text-amber-950'
                  }`}
                >
                  {locationResolution.response.matched &&
                  locationResolution.response.municipality ? (
                    <>
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <div>
                        <div className="font-bold">
                          {locationResolution.wasAutoCorrected
                            ? t('corpAutoCorrected')
                            : locationResolution.sourceTrigger === 'gps'
                              ? t('corpAutoSelected')
                              : t('corpDetectedPin')}
                          <span className="text-emerald-900">
                            {locationResolution.response.municipality.name} (
                            {locationResolution.response.municipality.code})
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-emerald-800">
                          {locationResolution.response.ward
                            ? `${t('matchedWardPrefix')} ${locationResolution.response.ward.ward_number} — ${locationResolution.response.ward.name}`
                            : t('routedCentralDesk')}
                          {locationResolution.response.source === 'NEAREST_CITY' &&
                          locationResolution.response.distance_meters != null
                            ? ` • ${t('nearestCorpPrefix')} (${(
                                locationResolution.response.distance_meters / 1000
                              ).toFixed(1)} km)`
                            : ` • ${t('exactWardMatch')}`}
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <div>
                        <div className="font-bold">{t('corpOutsideTitle')}</div>
                        <div className="mt-0.5 text-[11px] text-amber-900">
                          {t('corpOutsideDesc')}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {checkingNearby && (
                <div className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-civic-600" />
                  {t('checkingNearbyMsg')}
                </div>
              )}

              {!checkingNearby && nearbyIssues.length > 0 && (
                <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50/80 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-amber-950">
                      <Layers className="h-4 w-4 text-amber-700" />
                      {t('similarNearbyTitle')} ({nearbyIssues.length} {t('within50m')})
                    </div>
                    <span className="text-[11px] font-medium text-amber-900">
                      {t('supportInsteadHint')}
                    </span>
                  </div>

                  {nearbyError && (
                    <div className="mt-2 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700">
                      {nearbyError}
                    </div>
                  )}

                  <div className="mt-3 space-y-2.5">
                    {nearbyIssues.map((item) => {
                      const alreadySupported = Boolean(upvotedTickets[item.ticket_no]);
                      const isBusy = upvotingTicket === item.ticket_no;
                      return (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-3.5 text-xs shadow-sm"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-extrabold text-civic-700">
                                {item.ticket_no}
                              </span>
                              <StatusBadge status={item.status} />
                              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                                {item.distance_m}
                                {t('awaySuffix')}
                              </span>
                              <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                                {item.upvote_count} {t('supportsWord')}
                              </span>
                            </div>
                            <div className="mt-1 font-bold text-slate-900">
                              {item.subcategory_name || item.title}
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">
                              {item.description}
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={alreadySupported || isBusy}
                            onClick={() => handleUpvoteNearby(item.ticket_no)}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold shadow-sm transition ${
                              alreadySupported
                                ? 'bg-emerald-600 text-white'
                                : 'bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-60'
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : alreadySupported ? (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            ) : (
                              <ThumbsUp className="h-3.5 w-3.5" />
                            )}
                            {alreadySupported ? t('supportedBtn') : t('supportExistingBtn')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    {t('manualLandmarkLabel')}
                  </label>
                  <input
                    type="text"
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                    placeholder={t('manualLandmarkPlaceholder')}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    {t('manualWardLabel')}
                  </label>
                  <select
                    value={selectedWardId ?? ''}
                    onChange={(e) =>
                      setSelectedWardId(e.target.value ? Number(e.target.value) : null)
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                  >
                    <option value="">{t('manualWardAutoOption')}</option>
                    {filteredWards.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.municipality_code} — {t('wardWord')} {w.ward_number}: {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {submitError && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs text-slate-600">
                {submitStep ? (
                  <span className="inline-flex items-center gap-2 font-semibold text-civic-700">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {submitStep}
                  </span>
                ) : (
                  t('submitFooterNote')
                )}
              </div>
              <button
                type="submit"
                disabled={submitting}
                className={`inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-md transition disabled:opacity-60 ${
                  showEmergencyBanner
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-civic-600 hover:bg-civic-700'
                }`}
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting
                  ? t('submitBtnBusy')
                  : showEmergencyBanner
                    ? isFireCategory
                      ? t('submitBtnFire')
                      : t('submitBtnEmergency')
                    : t('submitBtnStandard')}
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
