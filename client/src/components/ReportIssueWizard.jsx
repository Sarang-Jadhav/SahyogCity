/**
 * SahyogCity Frontend — Report Civic Issue Wizard (Fix #2: AI-Assisted Intake & Clean Civic Taxonomy)
 *
 * 5-Step Guided Citizen Complaint Submission Workflow:
 * 1. Problem Information: "Tell us what happened" natural language description, title, clean civic category grid / dropdown, address.
 * 2. Location Selection: Interactive Leaflet map with GPS locator, pin dragging, and nearby complaints.
 * 3. Evidence / Media Uploads: Multi-file Image/Video/Audio attachments with Phase 5B limits (Image <= 10MB, Video <= 50MB, Audio <= 20MB) + AI image analysis indicator. (NO Voice/Speech input).
 * 4. AI Advisory Review & Duplicate Check:
 *    - Real multimodal AI recommendation preview (suggested category & confidence, suggested department & confidence, explainable priority & SLA with factor scoring, detected hazard keywords & image object classes).
 *    - One-click [Use AI Recommendation] action or manual override.
 *    - Spatial & semantic duplicate warning banner.
 *    - Complete submission summary review.
 * 5. Confirmation & Real Backend Status: Reference UUID, actual status (SUBMITTED / AI_PROCESSING), next steps roadmap, track actions.
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import LocationPicker from './LocationPicker';
import DuplicateWarningBanner from './DuplicateWarningBanner';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

// Phase 5B Media Constraints
const SIZE_LIMITS = {
  IMAGE: 10 * 1024 * 1024, // 10MB
  AUDIO: 20 * 1024 * 1024, // 20MB
  VIDEO: 50 * 1024 * 1024, // 50MB
};

const ALLOWED_MIME_TYPES = {
  IMAGE: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
  VIDEO: ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska', 'video/mpeg'],
  AUDIO: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/ogg', 'audio/webm', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mp4'],
};

// Standard Curated Clean Civic Taxonomy
export const CIVIC_TAXONOMY = [
  {
    key: 'pothole',
    name: 'Pothole & Road Damage',
    icon: '🕳️',
    description: 'Craters, broken asphalt, dangerous road dips, broken curbs',
    departmentHint: 'Roads & Infrastructure',
    matchKeywords: ['pothole', 'road', 'asphalt', 'crater', 'tarmac'],
  },
  {
    key: 'garbage',
    name: 'Garbage & Waste Overflow',
    icon: '🗑️',
    description: 'Overflowing bins, uncollected trash, illegal dumping, littering',
    departmentHint: 'Sanitation',
    matchKeywords: ['garbage', 'trash', 'waste', 'bin', 'dump', 'rubbish', 'litter'],
  },
  {
    key: 'water_leakage',
    name: 'Water Leakage & Pipe Burst',
    icon: '💧',
    description: 'Burst main pipelines, leaking drinking water, low pressure',
    departmentHint: 'Water Supply',
    matchKeywords: ['water', 'leakage', 'pipe', 'pipeline', 'burst', 'tap'],
  },
  {
    key: 'street_light',
    name: 'Street Light & Power Issue',
    icon: '💡',
    description: 'Dark streets, flickering lamps, broken poles, hanging wires',
    departmentHint: 'Electricity / Street Lights',
    matchKeywords: ['light', 'lamp', 'electric', 'wire', 'dark', 'pole'],
  },
  {
    key: 'sewage',
    name: 'Sewage & Drain Overflow',
    icon: '🚰',
    description: 'Blocked gutters, manhole overflow, foul stench, stagnant water',
    departmentHint: 'Sanitation & Drainage',
    matchKeywords: ['sewage', 'drain', 'drainage', 'gutter', 'manhole', 'stench', 'overflow'],
  },
  {
    key: 'traffic_parking',
    name: 'Traffic Signal & Illegal Parking',
    icon: '🚦',
    description: 'Faulty traffic signals, vehicle obstruction, road blockages',
    departmentHint: 'Traffic Management',
    matchKeywords: ['traffic', 'parking', 'signal', 'vehicle', 'obstruction'],
  },
  {
    key: 'footpath',
    name: 'Broken Footpath & Pavement',
    icon: '🚶',
    description: 'Damaged pavement tiles, missing slabs, pedestrian hazards',
    departmentHint: 'Roads & Infrastructure',
    matchKeywords: ['footpath', 'sidewalk', 'pavement', 'paver', 'curb'],
  },
  {
    key: 'tree_hazard',
    name: 'Fallen Tree & Overgrown Branch',
    icon: '🌳',
    description: 'Dangerous branches obstructing traffic, fallen trees in parks',
    departmentHint: 'Parks & Gardens',
    matchKeywords: ['tree', 'branch', 'fallen tree', 'park', 'greenery'],
  },
  {
    key: 'pollution',
    name: 'Pollution & Environmental Risk',
    icon: '🏭',
    description: 'Open garbage burning, toxic smoke, chemical waste runoff',
    departmentHint: 'Environment',
    matchKeywords: ['pollution', 'smoke', 'burning', 'air', 'noise', 'chemical'],
  },
  {
    key: 'animal',
    name: 'Stray / Dead Animal Issue',
    icon: '🐕',
    description: 'Aggressive stray animal packs, dead animal carcass removal',
    departmentHint: 'Sanitation & Public Health',
    matchKeywords: ['animal', 'dog', 'carcass', 'stray', 'dead animal'],
  },
  {
    key: 'other',
    name: 'Other Civic Problem',
    icon: '🏛️',
    description: 'Any other municipal issue not listed above',
    departmentHint: 'General Municipal Administration',
    matchKeywords: ['other', 'general', 'civic'],
  },
];

// Explicit mapping from AI Service recommended categories to Clean Civic Taxonomy
export const AI_CATEGORY_TO_TAXONOMY = {
  'pothole': 'pothole',
  'road damage': 'pothole',
  'broken footpath': 'footpath',
  'manhole': 'pothole',
  'divider damage': 'pothole',
  'footpath': 'footpath',
  'garbage overflow': 'garbage',
  'garbage': 'garbage',
  'waste management': 'garbage',
  'debris': 'garbage',
  'sewage': 'sewage',
  'dead animal': 'animal',
  'water leakage': 'water_leakage',
  'pipeline burst': 'water_leakage',
  'water contamination': 'water_leakage',
  'low water pressure': 'water_leakage',
  'no water': 'water_leakage',
  'drainage problem': 'sewage',
  'street light': 'street_light',
  'power outage': 'street_light',
  'sparking wire': 'street_light',
  'dangling wire': 'street_light',
  'transformer issue': 'street_light',
  'electrical hazard': 'street_light',
  'illegal parking': 'traffic_parking',
  'traffic signal': 'traffic_parking',
  'traffic jam': 'traffic_parking',
  'missing signboard': 'traffic_parking',
  'road blockage': 'traffic_parking',
  'animal issue': 'animal',
  'stray dog pack': 'animal',
  'open pit': 'pothole',
  'fire hazard': 'other',
  'structural collapse': 'other',
  'public hazard': 'other',
  'industrial pollution': 'pollution',
  'air pollution': 'pollution',
  'noise pollution': 'pollution',
  'chemical effluent': 'pollution',
  'burning waste': 'pollution',
  'tree hazard': 'tree_hazard',
  'overgrown vegetation': 'tree_hazard',
  'broken park equipment': 'tree_hazard',
  'garden maintenance': 'tree_hazard',
};

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function detectMediaType(file) {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();

  for (const [type, mimes] of Object.entries(ALLOWED_MIME_TYPES)) {
    if (mimes.includes(mime)) return type;
  }

  if (name.match(/\.(jpg|jpeg|png|webp|heic|heif)$/)) return 'IMAGE';
  if (name.match(/\.(mp4|mov|webm|mkv|mpeg)$/)) return 'VIDEO';
  if (name.match(/\.(mp3|wav|ogg|m4a|aac)$/)) return 'AUDIO';

  return null;
}

export default function ReportIssueWizard({ onNavigate, onComplaintCreated }) {
  const { token } = useAuth();

  // Wizard Step (1: Problem Details, 2: Location, 3: Evidence, 4: AI Review & Duplicate Check, 5: Submitted)
  const [currentStep, setCurrentStep] = useState(1);

  // Categories list from live backend (filtered of test categories)
  const [dbCategories, setDbCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(true);

  // Form State
  const [selectedTaxonomyKey, setSelectedTaxonomyKey] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [location, setLocation] = useState(null); // { latitude, longitude }

  // Media files state (array of { id, file, previewUrl, type, size, name })
  const [attachedFiles, setAttachedFiles] = useState([]);

  // Nearby complaints & duplicate candidates
  const [nearbyComplaints, setNearbyComplaints] = useState([]);
  const [duplicateCandidates, setDuplicateCandidates] = useState([]);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [duplicateDismissed, setDuplicateDismissed] = useState(false);

  // AI Recommendation State (Step 4)
  const [loadingAI, setLoadingAI] = useState(false);
  const [aiRecommendation, setAiRecommendation] = useState(null);
  const [aiMatchedCategoryId, setAiMatchedCategoryId] = useState(null);
  const [aiMatchedCategoryName, setAiMatchedCategoryName] = useState(null);
  const [aiApplied, setAiApplied] = useState(false);

  // Submission State
  const [submitting, setSubmitting] = useState(false);
  const [submitProgress, setSubmitProgress] = useState('');
  const [submitError, setSubmitError] = useState(null);
  const [submittedComplaint, setSubmittedComplaint] = useState(null);

  // Validation Errors
  const [stepErrors, setStepErrors] = useState({});

  // 1. Fetch Categories on mount & filter test categories
  useEffect(() => {
    async function fetchCategories() {
      setLoadingCategories(true);
      try {
        const res = await fetch(`${API_BASE_URL}/categories?is_active=true`);
        const data = await res.json();
        if (res.ok && Array.isArray(data.data?.categories)) {
          // Filter out test categories (e.g. "P8C Pothole Repair", "Media Test Garbage", "P8D Garbage Overflow")
          const isTestCategory = (name = '', code = '') => {
            return /P8C|P8D|Test|Phase|Demo|Sample/i.test(name) || /^P8|TEST|DEMO/i.test(code);
          };

          const cleanList = data.data.categories.filter(
            (c) => !isTestCategory(c.name, c.code)
          );
          setDbCategories(cleanList);
        }
      } catch (err) {
        console.warn('Could not load categories:', err.message);
      } finally {
        setLoadingCategories(false);
      }
    }
    fetchCategories();
  }, []);

  // 2. Fetch Nearby Complaints when location is chosen
  useEffect(() => {
    if (!location?.latitude || !location?.longitude) return;

    async function fetchNearby() {
      try {
        const headers = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const url = `${API_BASE_URL}/complaints/nearby?latitude=${location.latitude}&longitude=${location.longitude}&radius=1500&limit=15`;
        const res = await fetch(url, { headers });
        const data = await res.json();
        if (res.ok && Array.isArray(data.data?.complaints)) {
          setNearbyComplaints(data.data.complaints);
        }
      } catch (err) {
        console.warn('Nearby complaints fetch error:', err.message);
      }
    }
    fetchNearby();
  }, [location?.latitude, location?.longitude, token]);

  // Handle Civic Category Selection from Grid/Dropdown
  function handleSelectTaxonomy(key) {
    setSelectedTaxonomyKey(key);
    if (!key) {
      setCategoryId('');
      return;
    }

    const item = CIVIC_TAXONOMY.find((t) => t.key === key);
    if (!item) return;

    // Try to match with an active DB category
    const matchedDb = dbCategories.find((cat) => {
      const name = cat.name.toLowerCase();
      return item.matchKeywords.some((kw) => name.includes(kw));
    });

    if (matchedDb) {
      setCategoryId(matchedDb.id);
    } else {
      setCategoryId('');
    }
  }

  // 3. Trigger Multimodal AI Preview & Duplicate Check on entering Step 4
  async function runAIReviewAndDuplicateCheck() {
    setLoadingAI(true);
    setCheckingDuplicates(true);
    setDuplicateCandidates([]);
    setDuplicateDismissed(false);
    setAiApplied(false);

    // Run AI Preview Call
    try {
      const firstImage = attachedFiles.find((f) => f.type === 'IMAGE');
      let aiRes;

      if (firstImage) {
        const formData = new FormData();
        formData.append('title', title.trim() || 'Civic Issue');
        formData.append('description', description.trim());
        if (address.trim()) formData.append('address', address.trim());
        if (location?.latitude) formData.append('latitude', location.latitude);
        if (location?.longitude) formData.append('longitude', location.longitude);
        if (categoryId) formData.append('category_id', categoryId);
        formData.append('media', firstImage.file);

        aiRes = await fetch(`${API_BASE_URL}/complaints/ai-preview`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });
      } else {
        const body = {
          title: title.trim() || 'Civic Issue',
          description: description.trim(),
          address: address.trim() || undefined,
          latitude: location?.latitude || undefined,
          longitude: location?.longitude || undefined,
          category_id: categoryId || undefined,
        };

        aiRes = await fetch(`${API_BASE_URL}/complaints/ai-preview`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(body),
        });
      }

      const aiData = await aiRes.json();
      if (aiRes.ok && aiData.data?.recommendation) {
        setAiRecommendation(aiData.data.recommendation);
        setAiMatchedCategoryId(aiData.data.matched_category_id || null);
        setAiMatchedCategoryName(aiData.data.matched_category_name || null);
      }
    } catch (err) {
      console.warn('[ReportIssueWizard] AI preview error:', err.message);
    } finally {
      setLoadingAI(false);
    }

    // Run Duplicate Check Call
    if (location?.latitude && location?.longitude) {
      try {
        const dupRes = await fetch(`${API_BASE_URL}/complaints/check-duplicates`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            latitude: location.latitude,
            longitude: location.longitude,
            category_id: categoryId || undefined,
            title: title.trim() || undefined,
            description: description.trim() || undefined,
          }),
        });

        const dupData = await dupRes.json();
        if (dupRes.ok && Array.isArray(dupData.data?.candidates)) {
          setDuplicateCandidates(dupData.data.candidates);
        }
      } catch (err) {
        console.warn('[ReportIssueWizard] Duplicate check error:', err.message);
      } finally {
        setCheckingDuplicates(false);
      }
    } else {
      setCheckingDuplicates(false);
    }
  }

  // Action: Apply AI Recommendation to complaint form
  function handleApplyAiRecommendation() {
    if (!aiRecommendation) return;

    const rawRecCat = (aiRecommendation.category?.recommended_category || '').trim().toLowerCase();

    // 1. Direct explicit map lookup
    let targetTaxKey = AI_CATEGORY_TO_TAXONOMY[rawRecCat];

    // 2. Exact match on CIVIC_TAXONOMY name or key
    if (!targetTaxKey) {
      const exactTax = CIVIC_TAXONOMY.find(
        (t) => t.key.toLowerCase() === rawRecCat || t.name.toLowerCase() === rawRecCat
      );
      if (exactTax) targetTaxKey = exactTax.key;
    }

    // 3. Fallback to matchKeywords
    if (!targetTaxKey) {
      const matchedTax = CIVIC_TAXONOMY.find((t) =>
        t.matchKeywords.some((kw) => rawRecCat.includes(kw))
      );
      if (matchedTax) targetTaxKey = matchedTax.key;
    }

    if (targetTaxKey) {
      setSelectedTaxonomyKey(targetTaxKey);

      // Match with active db category if available
      const item = CIVIC_TAXONOMY.find((t) => t.key === targetTaxKey);
      if (item && dbCategories.length > 0) {
        const matchedDb = dbCategories.find((cat) => {
          const name = cat.name.toLowerCase();
          return item.matchKeywords.some((kw) => name.includes(kw));
        });
        if (matchedDb) {
          setCategoryId(matchedDb.id);
        }
      }
    } else if (aiMatchedCategoryId) {
      setCategoryId(aiMatchedCategoryId);
    }

    setAiApplied(true);
  }

  // ─── Step Navigation Handlers ──────────────────────────────────────────────
  function validateStep(step) {
    const errs = {};
    if (step === 1) {
      if (!description || description.trim().length < 5) {
        errs.description = 'Please describe what happened (at least 5 characters).';
      } else if (description.trim().length > 5000) {
        errs.description = 'Description cannot exceed 5000 characters.';
      }

      if (!title || title.trim().length < 3) {
        errs.title = 'Please provide a short headline (at least 3 characters).';
      } else if (title.trim().length > 200) {
        errs.title = 'Title cannot exceed 200 characters.';
      }
    } else if (step === 2) {
      if (!location || !location.latitude || !location.longitude) {
        errs.location = 'Please select a complaint location on the map or enter coordinates.';
      }
    }
    setStepErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleNext() {
    if (!validateStep(currentStep)) return;

    if (currentStep === 3) {
      // Transitioning to Step 4: Run AI preview and Duplicate detection
      runAIReviewAndDuplicateCheck();
    }

    setCurrentStep((prev) => Math.min(prev + 1, 5));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleBack() {
    setCurrentStep((prev) => Math.max(prev - 1, 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ─── Media Attachment Handlers ─────────────────────────────────────────────
  function handleFileAdd(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const newAttachments = [];
    const errs = [];

    for (const file of files) {
      const detected = detectMediaType(file);
      if (!detected) {
        errs.push(`"${file.name}" is an unsupported format. Allowed: Images, Videos, Audio.`);
        continue;
      }

      const limit = SIZE_LIMITS[detected];
      if (file.size > limit) {
        errs.push(`"${file.name}" exceeds the ${formatBytes(limit)} size limit for ${detected}.`);
        continue;
      }

      newAttachments.push({
        id: crypto.randomUUID(),
        file,
        name: file.name,
        size: file.size,
        type: detected,
        mime: file.type,
        previewUrl: detected === 'IMAGE' || detected === 'VIDEO' ? URL.createObjectURL(file) : null,
      });
    }

    if (errs.length > 0) {
      alert(errs.join('\n'));
    }

    setAttachedFiles((prev) => [...prev, ...newAttachments]);
    e.target.value = '';
  }

  function handleFileRemove(id) {
    setAttachedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((f) => f.id !== id);
    });
  }

  // ─── Final Complaint Submission ────────────────────────────────────────────
  async function handleSubmitComplaint() {
    setSubmitting(true);
    setSubmitError(null);
    setSubmitProgress('Submitting civic complaint...');

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      // 1. Create Complaint
      const createPayload = {
        title: title.trim(),
        description: description.trim(),
        category_id: categoryId || undefined,
        latitude: location.latitude,
        longitude: location.longitude,
        address: address.trim() || undefined,
        priority: aiRecommendation?.priority?.recommended_priority || 'MEDIUM',
        severity: aiRecommendation?.severity?.recommended_severity || 'MEDIUM',
      };

      const res = await fetch(`${API_BASE_URL}/complaints`, {
        method: 'POST',
        headers,
        body: JSON.stringify(createPayload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to submit complaint.');
      }

      const newComplaint = data.data?.complaint;
      const complaintId = newComplaint.id;

      // 2. Upload attached evidence media if any
      if (attachedFiles.length > 0) {
        for (let i = 0; i < attachedFiles.length; i++) {
          const item = attachedFiles[i];
          setSubmitProgress(`Uploading evidence attachment ${i + 1} of ${attachedFiles.length}...`);

          const formData = new FormData();
          formData.append('file', item.file);

          const mediaRes = await fetch(`${API_BASE_URL}/complaints/${complaintId}/media`, {
            method: 'POST',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: formData,
          });

          if (!mediaRes.ok) {
            console.warn(`Media attachment ${item.name} failed, but complaint was created.`);
          }
        }
      }

      // 3. Complete and show Step 5
      setSubmittedComplaint(newComplaint);
      if (onComplaintCreated) onComplaintCreated(newComplaint);
      setCurrentStep(5);
    } catch (err) {
      console.error('[ReportIssueWizard] Submission error:', err.message);
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
      setSubmitProgress('');
    }
  }

  const selectedTaxonomyItem = CIVIC_TAXONOMY.find((t) => t.key === selectedTaxonomyKey);

  return (
    <div style={s.container}>
      {/* ── Wizard Progress Header ─────────────────────────────── */}
      <div style={s.wizardHeader}>
        <div>
          <h2 style={s.wizardTitle}>📢 Report a Civic Issue</h2>
          <p style={s.wizardSubtitle}>
            AI-assisted citizen complaint intake with explainable triage &amp; automated routing.
          </p>
        </div>

        <div style={s.stepsProgress} role="navigation" aria-label="Complaint form progress">
          {[
            { num: 1, label: 'What Happened' },
            { num: 2, label: 'Location' },
            { num: 3, label: 'Evidence' },
            { num: 4, label: 'AI Review' },
          ].map((st) => {
            const isActive = currentStep === st.num;
            const isCompleted = currentStep > st.num;
            return (
              <div key={st.num} style={s.stepItem}>
                <div style={isCompleted ? s.stepCircleDone : isActive ? s.stepCircleActive : s.stepCirclePending}>
                  {isCompleted ? '✓' : st.num}
                </div>
                <span style={isActive ? s.stepLabelActive : s.stepLabel}>{st.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {submitError && (
        <div style={s.errorAlert} role="alert">
          <strong>Submission failed:</strong> {submitError}
        </div>
      )}

      {/* ── STEP 1: Problem Information (Natural Language Intake) ─ */}
      {currentStep === 1 && (
        <div style={s.card}>
          <div style={s.stepHeaderBlock}>
            <span style={s.stepTag}>Step 1 of 4</span>
            <h3 style={s.cardTitle}>Tell us what happened</h3>
            <p style={s.cardSubtitle}>
              Describe the problem in your own words. Our municipal AI will analyze the category, urgency, and routing for you.
            </p>
          </div>

          {/* Natural Language Description Area */}
          <div style={s.formGroup}>
            <label style={s.label} htmlFor="issue-description">
              Describe the Civic Issue <span style={s.required}>*</span>
            </label>
            <textarea
              id="issue-description"
              rows={4}
              placeholder="e.g., Large open pothole near Main Market crossroad causing traffic slowdown and safety risk for two-wheelers during rain..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={stepErrors.description ? { ...s.textarea, ...s.inputError } : s.textarea}
              maxLength={5000}
            />
            <div style={s.inputHintRow}>
              {stepErrors.description ? (
                <span style={s.errorText}>{stepErrors.description}</span>
              ) : (
                <span style={s.hint}>Natural plain text description. Mention what, where, and any hazards.</span>
              )}
              <span style={s.charCount}>{description.length}/5000</span>
            </div>
          </div>

          {/* Short Title / Headline */}
          <div style={s.formGroup}>
            <label style={s.label} htmlFor="issue-title">
              Short Headline / Title <span style={s.required}>*</span>
            </label>
            <input
              id="issue-title"
              type="text"
              placeholder="e.g., Dangerous open pothole on Market Road"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={stepErrors.title ? { ...s.input, ...s.inputError } : s.input}
              maxLength={200}
            />
            <div style={s.inputHintRow}>
              {stepErrors.title ? (
                <span style={s.errorText}>{stepErrors.title}</span>
              ) : (
                <span style={s.hint}>A brief summary title for quick identification</span>
              )}
              <span style={s.charCount}>{title.length}/200</span>
            </div>
          </div>

          {/* Clean Civic Taxonomy Grid (Optional / Citizen-friendly) */}
          <div style={s.formGroup}>
            <div style={s.labelRow}>
              <label style={s.label}>
                Civic Category <span style={s.optionalTag}>(Optional — AI will auto-suggest if skipped)</span>
              </label>
            </div>

            <div style={s.taxonomyGrid}>
              {CIVIC_TAXONOMY.map((tax) => {
                const isSelected = selectedTaxonomyKey === tax.key;
                return (
                  <button
                    key={tax.key}
                    type="button"
                    style={isSelected ? s.taxonomyCardSelected : s.taxonomyCard}
                    onClick={() => handleSelectTaxonomy(isSelected ? '' : tax.key)}
                  >
                    <span style={s.taxonomyIcon}>{tax.icon}</span>
                    <div style={s.taxonomyContent}>
                      <span style={s.taxonomyName}>{tax.name}</span>
                      <span style={s.taxonomyDept}>{tax.departmentHint}</span>
                    </div>
                    {isSelected && <span style={s.taxonomySelectedBadge}>✓ Selected</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Landmark / Street Address (Optional) */}
          <div style={s.formGroup}>
            <label style={s.label} htmlFor="issue-address">
              Landmark / Street Address <span style={s.optionalTag}>(Optional)</span>
            </label>
            <input
              id="issue-address"
              type="text"
              placeholder="e.g., Opposite State Bank of India, Sector 14 Central Market"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              style={s.input}
              maxLength={500}
            />
          </div>

          <div style={s.btnRowEnd}>
            <button style={s.nextBtn} onClick={handleNext}>
              Next: Select Location →
            </button>
          </div>
        </div>
      )}

      {/* ── STEP 2: Location Selection ─────────────────────────── */}
      {currentStep === 2 && (
        <div style={s.card}>
          <div style={s.stepHeaderBlock}>
            <span style={s.stepTag}>Step 2 of 4</span>
            <h3 style={s.cardTitle}>Where is the civic problem located?</h3>
            <p style={s.cardSubtitle}>
              Click on the map or drag the red pin to mark the exact spot. Your device GPS is shown in blue.
            </p>
          </div>

          {stepErrors.location && (
            <div style={s.errorAlert} role="alert">
              ⚠️ {stepErrors.location}
            </div>
          )}

          <LocationPicker
            initialLat={location?.latitude ?? null}
            initialLng={location?.longitude ?? null}
            searchRadius={1500}
            nearbyComplaints={nearbyComplaints}
            onLocationChange={(coords) => setLocation(coords)}
            title="📍 Complaint Location Picker"
            subtitle="Click on the map or use 'Locate My Device' to position the red pin at the issue site."
          />

          <div style={s.btnRowBetween}>
            <button style={s.backBtn} onClick={handleBack}>
              ← Back to Details
            </button>
            <button style={s.nextBtn} onClick={handleNext}>
              Next: Attach Evidence →
            </button>
          </div>
        </div>
      )}

      {/* ── STEP 3: Evidence & Attachments ─────────────────────── */}
      {currentStep === 3 && (
        <div style={s.card}>
          <div style={s.stepHeaderBlock}>
            <span style={s.stepTag}>Step 3 of 4</span>
            <h3 style={s.cardTitle}>Attach Photo or Video Evidence</h3>
            <p style={s.cardSubtitle}>
              Adding photos or videos helps municipal AI detect hazards and assists officers with fast verification.
            </p>
          </div>

          {/* AI Multimodal Notice Banner */}
          <div style={s.aiNoticeBanner}>
            <span style={s.aiNoticeIcon}>🤖</span>
            <div>
              <strong>Multimodal AI Scanning Active:</strong> Photos attached here will be automatically analyzed by AI in the next step to detect objects (potholes, debris, vehicles) and estimate urgency.
            </div>
          </div>

          <div style={s.uploadContainer}>
            <label style={s.uploadDropZone}>
              <input
                type="file"
                multiple
                accept="image/*,video/*,audio/*"
                onChange={handleFileAdd}
                style={{ display: 'none' }}
              />
              <span style={s.uploadIcon}>📁</span>
              <strong style={s.uploadPrompt}>Click to Browse Photos / Videos / Audio</strong>
              <span style={s.uploadSubtext}>
                Images (up to 10MB) • Videos (up to 50MB) • Audio (up to 20MB)
              </span>
            </label>

            {attachedFiles.length > 0 && (
              <div style={s.fileList}>
                <h4 style={s.fileListTitle}>Attached Files ({attachedFiles.length})</h4>
                <div style={s.fileGrid}>
                  {attachedFiles.map((fileItem) => (
                    <div key={fileItem.id} style={s.fileCard}>
                      {fileItem.type === 'IMAGE' && fileItem.previewUrl ? (
                        <img src={fileItem.previewUrl} alt={fileItem.name} style={s.fileThumb} />
                      ) : fileItem.type === 'VIDEO' ? (
                        <div style={s.mediaPlaceholder}>🎥 Video File</div>
                      ) : (
                        <div style={s.mediaPlaceholder}>🎙️ Audio File</div>
                      )}
                      <div style={s.fileCardInfo}>
                        <span style={s.fileCardName}>{fileItem.name}</span>
                        <span style={s.fileCardSize}>{formatBytes(fileItem.size)}</span>
                      </div>
                      <button
                        type="button"
                        style={s.fileRemoveBtn}
                        onClick={() => handleFileRemove(fileItem.id)}
                        aria-label={`Remove file ${fileItem.name}`}
                      >
                        ✕ Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div style={s.btnRowBetween}>
            <button style={s.backBtn} onClick={handleBack}>
              ← Back to Location
            </button>
            <button style={s.nextBtn} onClick={handleNext}>
              Next: AI Review &amp; Duplicate Check →
            </button>
          </div>
        </div>
      )}

      {/* ── STEP 4: AI Review & Duplicate Check ─────────────────── */}
      {currentStep === 4 && (
        <div style={s.card}>
          <div style={s.stepHeaderBlock}>
            <span style={s.stepTag}>Step 4 of 4</span>
            <h3 style={s.cardTitle}>AI Advisory Review &amp; Pre-Submission Verification</h3>
            <p style={s.cardSubtitle}>
              Review automated AI routing recommendations, duplicate detection, and final report summary.
            </p>
          </div>

          {/* AI Recommendation Card */}
          <div style={s.aiCard}>
            <div style={s.aiCardHeader}>
              <div style={s.aiCardTitleRow}>
                <span style={s.aiBadge}>🤖 SahyogCity AI Intelligence</span>
                <span style={s.advisoryTag}>Advisory Recommendation</span>
              </div>
              <p style={s.aiCardSubtitle}>
                Real-time multimodal analysis powered by municipal reasoning models.
              </p>
            </div>

            {loadingAI ? (
              <div style={s.aiLoadingBox}>
                <span style={s.spinner}>🔄</span>
                <span>Analyzing complaint text and image evidence for optimal routing &amp; priority...</span>
              </div>
            ) : aiRecommendation ? (
              <div style={s.aiBody}>
                <div style={s.aiGrid}>
                  {/* Suggested Category */}
                  <div style={s.aiMetricBox}>
                    <span style={s.aiMetricLabel}>🎯 Suggested Category</span>
                    <strong style={s.aiMetricValue}>
                      {aiRecommendation.category?.recommended_category || 'General Civic Issue'}
                    </strong>
                    <div style={s.confidenceRow}>
                      <span style={s.confidenceText}>
                        Confidence: {Math.round((aiRecommendation.category?.confidence || 0.8) * 100)}%
                      </span>
                    </div>
                  </div>

                  {/* Suggested Department */}
                  <div style={s.aiMetricBox}>
                    <span style={s.aiMetricLabel}>🏢 Recommended Department</span>
                    <strong style={s.aiMetricValue}>
                      {aiRecommendation.department?.name || 'Municipal Operations'}
                    </strong>
                    <div style={s.confidenceRow}>
                      <span style={s.confidenceText}>
                        Confidence: {Math.round((aiRecommendation.department?.confidence || 0.9) * 100)}%
                      </span>
                    </div>
                  </div>

                  {/* Recommended Priority & SLA */}
                  <div style={s.aiMetricBox}>
                    <span style={s.aiMetricLabel}>⚡ Priority &amp; SLA Estimate</span>
                    <div style={s.priorityBadgeRow}>
                      <span
                        style={{
                          ...s.priorityTag,
                          ...(aiRecommendation.priority?.recommended_priority === 'CRITICAL'
                            ? s.pTagCritical
                            : aiRecommendation.priority?.recommended_priority === 'HIGH'
                            ? s.pTagHigh
                            : s.pTagMedium),
                        }}
                      >
                        {aiRecommendation.priority?.recommended_priority || 'MEDIUM'} Priority
                      </span>
                      <span style={s.slaTag}>
                        ⏱️ {aiRecommendation.priority?.sla_baseline_hours || 48}h Target SLA
                      </span>
                    </div>
                    <div style={s.scoreText}>
                      Calculated Urgency Score: <strong>{aiRecommendation.priority?.total_score || 50}/100</strong>
                    </div>
                  </div>
                </div>

                {/* Score Factor Breakdown */}
                {Array.isArray(aiRecommendation.priority?.explanations) &&
                  aiRecommendation.priority.explanations.length > 0 && (
                    <div style={s.factorBox}>
                      <strong style={s.factorTitle}>💡 Explainable AI Factors:</strong>
                      <ul style={s.factorList}>
                        {aiRecommendation.priority.explanations.map((exp, idx) => (
                          <li key={idx} style={s.factorItem}>
                            {exp}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                {/* Evidence Summary */}
                {aiRecommendation.evidence_summary && (
                  <div style={s.evidenceSummaryBox}>
                    <strong style={s.evidenceSummaryTitle}>🔍 Detected Signals:</strong>
                    <div style={s.evidenceTags}>
                      {aiRecommendation.evidence_summary.text_hazard_keywords?.map((kw, i) => (
                        <span key={i} style={s.hazardKeywordBadge}>
                          ⚠️ Keyword: {kw}
                        </span>
                      ))}
                      {aiRecommendation.evidence_summary.detected_object_classes?.map((obj, i) => (
                        <span key={i} style={s.objectClassBadge}>
                          📸 Detected: {obj}
                        </span>
                      ))}
                      {aiRecommendation.evidence_summary.has_image_evidence && (
                        <span style={s.objectClassBadge}>📸 Visual Evidence Verified</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Apply AI Action Button */}
                <div style={s.aiActionRow}>
                  <button
                    type="button"
                    style={aiApplied ? s.aiAppliedBtn : s.applyAiBtn}
                    onClick={handleApplyAiRecommendation}
                  >
                    {aiApplied
                      ? '✓ AI Recommendation Applied'
                      : '⚡ Use AI Recommendation'}
                  </button>
                  <span style={s.aiDisclaimer}>
                    🛡️ AI outputs are advisory. Municipal authorities review and verify all details before dispatch.
                  </span>
                </div>
              </div>
            ) : (
              <div style={s.aiFallbackBox}>
                <span>Standard municipal routing will be assigned by verifying officers upon submission.</span>
              </div>
            )}
          </div>

          {/* Duplicate Detection Warning Banner */}
          {checkingDuplicates ? (
            <div style={s.checkingDuplicatesBox}>
              <span style={s.spinner}>🔄</span> Checking for similar active complaints nearby...
            </div>
          ) : (
            duplicateCandidates.length > 0 &&
            !duplicateDismissed && (
              <DuplicateWarningBanner
                candidates={duplicateCandidates}
                onDismiss={() => setDuplicateDismissed(true)}
              />
            )
          )}

          {/* Structured Final Summary Card */}
          <div style={s.reviewSummaryBox}>
            <h4 style={s.reviewSummaryTitle}>📋 Complaint Overview</h4>

            <div style={s.reviewRow}>
              <span style={s.reviewLabel}>Category:</span>
              <span style={s.reviewValue}>
                {selectedTaxonomyItem
                  ? `${selectedTaxonomyItem.icon} ${selectedTaxonomyItem.name}`
                  : aiRecommendation?.category?.recommended_category
                  ? `🤖 ${aiRecommendation.category.recommended_category} (AI Suggestion)`
                  : '🏛️ General Civic Issue'}
              </span>
            </div>

            <div style={s.reviewRow}>
              <span style={s.reviewLabel}>Title:</span>
              <span style={s.reviewValue}>
                <strong>{title}</strong>
              </span>
            </div>

            <div style={s.reviewRow}>
              <span style={s.reviewLabel}>Description:</span>
              <span style={s.reviewDesc}>{description}</span>
            </div>

            {address && (
              <div style={s.reviewRow}>
                <span style={s.reviewLabel}>Landmark / Address:</span>
                <span style={s.reviewValue}>📌 {address}</span>
              </div>
            )}

            <div style={s.reviewRow}>
              <span style={s.reviewLabel}>Location Coordinates:</span>
              <code style={s.reviewCoords}>
                {location ? `${location.latitude.toFixed(5)}° N, ${location.longitude.toFixed(5)}° E` : '—'}
              </code>
            </div>

            <div style={s.reviewRow}>
              <span style={s.reviewLabel}>Evidence Attachments:</span>
              <span style={s.reviewValue}>
                {attachedFiles.length === 0
                  ? 'None attached'
                  : `${attachedFiles.length} file(s) attached (${attachedFiles.map((f) => f.type).join(', ')})`}
              </span>
            </div>
          </div>

          <div style={s.btnRowBetween}>
            <button style={s.backBtn} onClick={handleBack} disabled={submitting}>
              ← Edit Details
            </button>
            <button
              style={s.submitBtn}
              onClick={handleSubmitComplaint}
              disabled={submitting}
              aria-label="Confirm and Submit Complaint"
            >
              {submitting ? submitProgress || 'Submitting…' : '🚀 Confirm & Submit Complaint'}
            </button>
          </div>
        </div>
      )}

      {/* ── STEP 5: Submitted Confirmation Screen ───────────────── */}
      {currentStep === 5 && submittedComplaint && (
        <div style={s.successCard}>
          <div style={s.successIcon}>🎉</div>
          <h3 style={s.successTitle}>Complaint Successfully Registered!</h3>
          <p style={s.successSubtitle}>
            Your civic complaint has been recorded in the municipal system and enqueued for automated verification.
          </p>

          <div style={s.successDetailsBox}>
            <div style={s.successDetailRow}>
              <span style={s.successDetailLabel}>Reference ID:</span>
              <code style={s.successDetailCode}>{submittedComplaint.id}</code>
            </div>

            <div style={s.successDetailRow}>
              <span style={s.successDetailLabel}>Initial Status:</span>
              <span style={s.successStatusBadge}>{submittedComplaint.status || 'SUBMITTED'}</span>
            </div>

            <div style={s.successDetailRow}>
              <span style={s.successDetailLabel}>Category:</span>
              <span style={s.successDetailVal}>
                {selectedTaxonomyItem ? selectedTaxonomyItem.name : 'Civic Issue'}
              </span>
            </div>

            <div style={s.successDetailRow}>
              <span style={s.successDetailLabel}>Submitted At:</span>
              <span style={s.successDetailVal}>
                {new Date(submittedComplaint.created_at || Date.now()).toLocaleString()}
              </span>
            </div>
          </div>

          <div style={s.nextStepsNotice}>
            <strong>What happens next?</strong>
            <ul style={s.nextStepsList}>
              <li>Our AI pipeline evaluates urgency, duplicate clusters, and department routing.</li>
              <li>A Department Head verifies the issue and dispatches an available Field Officer.</li>
              <li>You can track live status, read officer resolution notes, and confirm the fix in <strong>My Complaints</strong>.</li>
            </ul>
          </div>

          <div style={s.successActionsRow}>
            <button
              style={s.viewComplaintBtn}
              onClick={() => onNavigate && onNavigate('my-complaints')}
            >
              📁 Track in My Complaints
            </button>
            <button
              style={s.dashboardBtn}
              onClick={() => onNavigate && onNavigate('dashboard')}
            >
              🏠 Return to Dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
    maxWidth: '900px',
    margin: '0 auto',
  },
  wizardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '1rem',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1.25rem 1.5rem',
  },
  wizardTitle: {
    fontSize: '1.35rem',
    fontWeight: 800,
    color: '#f8fafc',
    margin: '0 0 0.25rem 0',
  },
  wizardSubtitle: {
    fontSize: '0.85rem',
    color: '#94a3b8',
    margin: 0,
  },
  stepsProgress: {
    display: 'flex',
    alignItems: 'center',
    gap: '1.25rem',
    flexWrap: 'wrap',
  },
  stepItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
  },
  stepCirclePending: {
    width: '26px',
    height: '26px',
    borderRadius: '50%',
    background: '#334155',
    color: '#94a3b8',
    fontSize: '0.75rem',
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleActive: {
    width: '26px',
    height: '26px',
    borderRadius: '50%',
    background: '#3b82f6',
    color: '#ffffff',
    fontSize: '0.75rem',
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 0 0 3px rgba(59, 130, 246, 0.3)',
  },
  stepCircleDone: {
    width: '26px',
    height: '26px',
    borderRadius: '50%',
    background: '#10b981',
    color: '#ffffff',
    fontSize: '0.75rem',
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: {
    fontSize: '0.8rem',
    color: '#64748b',
    fontWeight: 600,
  },
  stepLabelActive: {
    fontSize: '0.8rem',
    color: '#f8fafc',
    fontWeight: 700,
  },
  card: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    padding: '1.75rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
  },
  stepHeaderBlock: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
  },
  stepTag: {
    alignSelf: 'flex-start',
    fontSize: '0.7rem',
    fontWeight: 700,
    color: '#38bdf8',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    background: 'rgba(56, 189, 248, 0.1)',
    padding: '0.15rem 0.5rem',
    borderRadius: '0.25rem',
    marginBottom: '0.25rem',
  },
  cardTitle: {
    fontSize: '1.2rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
  },
  cardSubtitle: {
    fontSize: '0.875rem',
    color: '#94a3b8',
    margin: 0,
    lineHeight: 1.4,
  },
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.4rem',
  },
  labelRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: '0.85rem',
    fontWeight: 600,
    color: '#cbd5e1',
  },
  optionalTag: {
    fontSize: '0.75rem',
    fontWeight: 400,
    color: '#94a3b8',
  },
  required: {
    color: '#ef4444',
  },
  input: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.65rem 0.85rem',
    color: '#f8fafc',
    fontSize: '0.875rem',
    outline: 'none',
    transition: 'border-color 0.2s',
  },
  textarea: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.75rem 0.85rem',
    color: '#f8fafc',
    fontSize: '0.875rem',
    outline: 'none',
    resize: 'vertical',
    fontFamily: 'inherit',
    lineHeight: 1.5,
  },
  inputError: {
    borderColor: '#ef4444',
  },
  inputHintRow: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '0.75rem',
  },
  hint: {
    color: '#64748b',
  },
  charCount: {
    color: '#64748b',
  },
  errorText: {
    color: '#ef4444',
    fontWeight: 600,
  },
  errorAlert: {
    background: 'rgba(239, 68, 68, 0.15)',
    border: '1px solid #ef4444',
    color: '#fca5a5',
    padding: '0.75rem 1rem',
    borderRadius: '0.5rem',
    fontSize: '0.85rem',
  },
  // Clean Taxonomy Grid Styles
  taxonomyGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
    gap: '0.75rem',
    marginTop: '0.25rem',
  },
  taxonomyCard: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '0.65rem',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.75rem',
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'all 0.15s ease',
    position: 'relative',
  },
  taxonomyCardSelected: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '0.65rem',
    background: '#1e3a8a',
    border: '1px solid #3b82f6',
    borderRadius: '0.5rem',
    padding: '0.75rem',
    cursor: 'pointer',
    textAlign: 'left',
    position: 'relative',
    boxShadow: '0 0 10px rgba(59, 130, 246, 0.25)',
  },
  taxonomyIcon: {
    fontSize: '1.35rem',
    lineHeight: 1,
    flexShrink: 0,
    marginTop: '2px',
  },
  taxonomyContent: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.15rem',
  },
  taxonomyName: {
    fontSize: '0.85rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  taxonomyDept: {
    fontSize: '0.7rem',
    color: '#94a3b8',
  },
  taxonomySelectedBadge: {
    position: 'absolute',
    top: '6px',
    right: '6px',
    fontSize: '0.65rem',
    fontWeight: 700,
    color: '#38bdf8',
    background: 'rgba(56, 189, 248, 0.2)',
    padding: '0.1rem 0.35rem',
    borderRadius: '0.25rem',
  },
  // AI Notice Banner
  aiNoticeBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    background: 'rgba(56, 189, 248, 0.08)',
    border: '1px solid rgba(56, 189, 248, 0.25)',
    borderRadius: '0.5rem',
    padding: '0.75rem 1rem',
    fontSize: '0.825rem',
    color: '#bae6fd',
    lineHeight: 1.4,
  },
  aiNoticeIcon: {
    fontSize: '1.25rem',
    flexShrink: 0,
  },
  // Upload styles
  uploadContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  uploadDropZone: {
    border: '2px dashed #475569',
    borderRadius: '0.75rem',
    padding: '2rem 1.5rem',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.5rem',
    cursor: 'pointer',
    background: '#0f172a',
    transition: 'border-color 0.2s, background 0.2s',
  },
  uploadIcon: {
    fontSize: '2rem',
  },
  uploadPrompt: {
    fontSize: '0.95rem',
    color: '#e2e8f0',
  },
  uploadSubtext: {
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  fileList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  },
  fileListTitle: {
    fontSize: '0.85rem',
    fontWeight: 700,
    color: '#cbd5e1',
    margin: 0,
  },
  fileGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
    gap: '0.75rem',
  },
  fileCard: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.6rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.4rem',
  },
  fileThumb: {
    width: '100%',
    height: '110px',
    objectFit: 'cover',
    borderRadius: '0.25rem',
  },
  mediaPlaceholder: {
    width: '100%',
    height: '110px',
    background: '#1e293b',
    borderRadius: '0.25rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#94a3b8',
    fontSize: '0.85rem',
    fontWeight: 600,
  },
  fileCardInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.1rem',
  },
  fileCardName: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#f8fafc',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  fileCardSize: {
    fontSize: '0.7rem',
    color: '#64748b',
  },
  fileRemoveBtn: {
    background: 'rgba(239, 68, 68, 0.15)',
    border: '1px solid #ef4444',
    color: '#fca5a5',
    padding: '0.25rem 0.5rem',
    borderRadius: '0.25rem',
    fontSize: '0.7rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  // Step 4 AI Preview styles
  aiCard: {
    background: '#0f172a',
    border: '1px solid #38bdf8',
    borderRadius: '0.75rem',
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
    boxShadow: '0 0 15px rgba(56, 189, 248, 0.1)',
  },
  aiCardHeader: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
    borderBottom: '1px solid #1e293b',
    paddingBottom: '0.75rem',
  },
  aiCardTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    flexWrap: 'wrap',
  },
  aiBadge: {
    fontSize: '0.95rem',
    fontWeight: 800,
    color: '#38bdf8',
  },
  advisoryTag: {
    fontSize: '0.65rem',
    fontWeight: 700,
    color: '#a855f7',
    background: 'rgba(168, 85, 247, 0.15)',
    padding: '0.1rem 0.4rem',
    borderRadius: '0.25rem',
    textTransform: 'uppercase',
  },
  aiCardSubtitle: {
    fontSize: '0.75rem',
    color: '#94a3b8',
    margin: 0,
  },
  aiLoadingBox: {
    padding: '1.5rem',
    textAlign: 'center',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.6rem',
    color: '#94a3b8',
    fontSize: '0.85rem',
  },
  aiBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.9rem',
  },
  aiGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '0.75rem',
  },
  aiMetricBox: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.85rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  aiMetricLabel: {
    fontSize: '0.725rem',
    fontWeight: 700,
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  },
  aiMetricValue: {
    fontSize: '1rem',
    fontWeight: 800,
    color: '#f8fafc',
  },
  confidenceRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
  },
  confidenceText: {
    fontSize: '0.7rem',
    color: '#38bdf8',
    fontWeight: 600,
  },
  priorityBadgeRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    flexWrap: 'wrap',
  },
  priorityTag: {
    fontSize: '0.75rem',
    fontWeight: 700,
    padding: '0.15rem 0.5rem',
    borderRadius: '0.25rem',
  },
  pTagCritical: {
    background: 'rgba(239, 68, 68, 0.2)',
    color: '#f87171',
    border: '1px solid #ef4444',
  },
  pTagHigh: {
    background: 'rgba(249, 115, 22, 0.2)',
    color: '#fb923c',
    border: '1px solid #f97316',
  },
  pTagMedium: {
    background: 'rgba(234, 179, 8, 0.2)',
    color: '#fde047',
    border: '1px solid #eab308',
  },
  slaTag: {
    fontSize: '0.7rem',
    color: '#94a3b8',
    fontWeight: 600,
  },
  scoreText: {
    fontSize: '0.725rem',
    color: '#cbd5e1',
  },
  factorBox: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.75rem 1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  factorTitle: {
    fontSize: '0.8rem',
    color: '#f8fafc',
  },
  factorList: {
    margin: 0,
    paddingLeft: '1.2rem',
    fontSize: '0.75rem',
    color: '#94a3b8',
    lineHeight: 1.4,
  },
  factorItem: {
    marginBottom: '0.2rem',
  },
  evidenceSummaryBox: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  evidenceSummaryTitle: {
    fontSize: '0.775rem',
    color: '#cbd5e1',
  },
  evidenceTags: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.4rem',
  },
  hazardKeywordBadge: {
    fontSize: '0.7rem',
    fontWeight: 600,
    background: 'rgba(245, 158, 11, 0.15)',
    color: '#fbbf24',
    border: '1px solid #f59e0b',
    padding: '0.15rem 0.45rem',
    borderRadius: '0.25rem',
  },
  objectClassBadge: {
    fontSize: '0.7rem',
    fontWeight: 600,
    background: 'rgba(56, 189, 248, 0.15)',
    color: '#38bdf8',
    border: '1px solid #0284c7',
    padding: '0.15rem 0.45rem',
    borderRadius: '0.25rem',
  },
  aiActionRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    flexWrap: 'wrap',
    paddingTop: '0.5rem',
    borderTop: '1px solid #1e293b',
  },
  applyAiBtn: {
    background: '#0284c7',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    padding: '0.45rem 0.9rem',
    fontSize: '0.8rem',
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'background 0.2s',
  },
  aiAppliedBtn: {
    background: '#10b981',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.375rem',
    padding: '0.45rem 0.9rem',
    fontSize: '0.8rem',
    fontWeight: 700,
    cursor: 'default',
  },
  aiDisclaimer: {
    fontSize: '0.7rem',
    color: '#64748b',
    flex: 1,
    lineHeight: 1.3,
  },
  aiFallbackBox: {
    padding: '0.75rem',
    color: '#94a3b8',
    fontSize: '0.8rem',
  },
  checkingDuplicatesBox: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '0.75rem',
    fontSize: '0.8rem',
    color: '#94a3b8',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  reviewSummaryBox: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '1.25rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  },
  reviewSummaryTitle: {
    fontSize: '0.9rem',
    fontWeight: 700,
    color: '#f8fafc',
    margin: 0,
    borderBottom: '1px solid #1e293b',
    paddingBottom: '0.4rem',
  },
  reviewRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.2rem',
  },
  reviewLabel: {
    fontSize: '0.725rem',
    fontWeight: 700,
    color: '#64748b',
    textTransform: 'uppercase',
  },
  reviewValue: {
    fontSize: '0.85rem',
    color: '#f8fafc',
  },
  reviewDesc: {
    fontSize: '0.85rem',
    color: '#e2e8f0',
    background: '#1e293b',
    padding: '0.5rem 0.75rem',
    borderRadius: '0.375rem',
    lineHeight: 1.4,
  },
  reviewCoords: {
    fontSize: '0.8rem',
    color: '#38bdf8',
    background: '#1e293b',
    padding: '0.2rem 0.4rem',
    borderRadius: '0.25rem',
    alignSelf: 'flex-start',
  },
  btnRowEnd: {
    display: 'flex',
    justifyContent: 'flex-end',
    marginTop: '0.5rem',
  },
  btnRowBetween: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: '0.5rem',
  },
  backBtn: {
    background: '#334155',
    color: '#f8fafc',
    border: 'none',
    borderRadius: '0.5rem',
    padding: '0.65rem 1.25rem',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  nextBtn: {
    background: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.5rem',
    padding: '0.65rem 1.4rem',
    fontSize: '0.85rem',
    fontWeight: 700,
    cursor: 'pointer',
  },
  submitBtn: {
    background: '#10b981',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.5rem',
    padding: '0.7rem 1.5rem',
    fontSize: '0.9rem',
    fontWeight: 700,
    cursor: 'pointer',
  },
  spinner: {
    display: 'inline-block',
    animation: 'spin 1s linear infinite',
  },
  // Step 5 Success Screen styles
  successCard: {
    background: '#1e293b',
    border: '1px solid #10b981',
    borderRadius: '0.75rem',
    padding: '2.5rem 2rem',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    gap: '1.25rem',
  },
  successIcon: {
    fontSize: '3rem',
  },
  successTitle: {
    fontSize: '1.5rem',
    fontWeight: 800,
    color: '#10b981',
    margin: 0,
  },
  successSubtitle: {
    fontSize: '0.9rem',
    color: '#94a3b8',
    maxWidth: '550px',
    margin: 0,
  },
  successDetailsBox: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    padding: '1rem 1.5rem',
    width: '100%',
    maxWidth: '550px',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.6rem',
    textAlign: 'left',
  },
  successDetailRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  successDetailLabel: {
    fontSize: '0.8rem',
    color: '#94a3b8',
  },
  successDetailCode: {
    fontSize: '0.775rem',
    color: '#38bdf8',
    background: '#1e293b',
    padding: '0.15rem 0.4rem',
    borderRadius: '0.25rem',
  },
  successStatusBadge: {
    fontSize: '0.75rem',
    fontWeight: 700,
    background: 'rgba(59, 130, 246, 0.2)',
    color: '#60a5fa',
    border: '1px solid #3b82f6',
    padding: '0.15rem 0.5rem',
    borderRadius: '0.25rem',
  },
  successDetailVal: {
    fontSize: '0.85rem',
    color: '#f8fafc',
    fontWeight: 600,
  },
  nextStepsNotice: {
    background: 'rgba(59, 130, 246, 0.08)',
    border: '1px solid rgba(59, 130, 246, 0.2)',
    borderRadius: '0.5rem',
    padding: '1rem 1.25rem',
    width: '100%',
    maxWidth: '550px',
    textAlign: 'left',
    fontSize: '0.825rem',
    color: '#cbd5e1',
  },
  nextStepsList: {
    margin: '0.5rem 0 0 0',
    paddingLeft: '1.2rem',
    lineHeight: 1.5,
  },
  successActionsRow: {
    display: 'flex',
    gap: '1rem',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: '0.5rem',
  },
  viewComplaintBtn: {
    background: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.5rem',
    padding: '0.75rem 1.5rem',
    fontSize: '0.9rem',
    fontWeight: 700,
    cursor: 'pointer',
  },
  dashboardBtn: {
    background: '#334155',
    color: '#f8fafc',
    border: 'none',
    borderRadius: '0.5rem',
    padding: '0.75rem 1.5rem',
    fontSize: '0.9rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
};
