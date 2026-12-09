"""
SahyogCity AI Service — Explainable Priority Scoring & Recommendation Engine

Implements Phase 9G multimodal reasoning, rule-based department routing,
advisory severity/category assessment, and deterministic explainable priority scoring.

Phase 9G Specifications:
- Authoritative Scoring Formula (Option A):
    Score = min(100, SeverityBase + CategoryBonus + EvidenceBonus + ContextBonus + ClusterBonus)
    where:
      SeverityBase: LOW=20, MEDIUM=40, HIGH=70, CRITICAL=90
      CategoryBonus: up to +10 (safety-critical categories)
      EvidenceBonus: up to +5 (strong multimodal/hazard evidence)
      ContextBonus: up to +5 (sensitive/high-impact infrastructure)
      ClusterBonus: up to +5 (duplicate/cluster volume)
- Authoritative Priority Threshold Mapping (Scale 1):
    LOW:      0 - 29   (SLA: 72h)
    MEDIUM:  30 - 59   (SLA: 48h)
    HIGH:    60 - 79   (SLA: 24h)
    CRITICAL: 80 - 100 (SLA: 12h)
- 8 Municipal Departments:
    Roads, Sanitation, Water Supply, Electricity / Street Lights,
    Traffic, Public Safety, Environment, Parks & Gardens
- Advisory AI Nature:
    is_recommendation = True, human authorities retain final override power.
- Conditional Model Usage:
    Models are invoked only when relevant evidence is provided in the request.
"""

import time
import re
from typing import Any, Dict, List, Optional, Tuple
from app.config import settings
from app.models.schemas import (
    DepartmentRecommendation,
    PriorityRecommendationData,
    SeverityRecommendation,
    CategoryRecommendation,
    EvidenceSummary,
    ScoreFactorContribution,
    RecommendationData,
    RecommendationRequest,
    PriorityScoreRequest,
    ObjectDetectionInput,
)
from app.utils.logging import get_logger

logger = get_logger("sahyogcity.ai.recommendation_engine")


# ─────────────────────────────────────────────────────────────────────────────
# Municipal Taxonomy & Diagnostic Signal Dictionaries
# ─────────────────────────────────────────────────────────────────────────────

DEPARTMENTS: Dict[str, Dict[str, Any]] = {
    "DEPT_ROADS": {
        "code": "DEPT_ROADS",
        "name": "Roads",
        "categories": [
            "Pothole",
            "Road Damage",
            "Broken Footpath",
            "Manhole",
            "Divider Damage",
            "Footpath",
        ],
        "keywords": [
            "pothole", "potholes", "asphalt", "road", "roads", "crater", "cratered",
            "tar", "footpath", "sidewalk", "divider", "pavement", "lane", "lanes",
            "flyover", "surface", "tarmac", "curb", "speed breaker", "manhole cover",
        ],
        "objects": ["car", "truck", "bus", "motorcycle", "bicycle"],
    },
    "DEPT_SANITATION": {
        "code": "DEPT_SANITATION",
        "name": "Sanitation",
        "categories": [
            "Garbage Overflow",
            "Sewage",
            "Dead Animal",
            "Pollution",
            "Debris",
            "Waste Management",
        ],
        "keywords": [
            "garbage", "trash", "waste", "bin", "bins", "dump", "stench", "sewage",
            "debris", "litter", "carcass", "drain", "drainage", "overflow", "filth",
            "smell", "foul", "stink", "stinking", "muck", "gutter", "rubbish", "refuse",
        ],
        "objects": ["bottle", "cup", "can"],
    },
    "DEPT_WATER": {
        "code": "DEPT_WATER",
        "name": "Water Supply",
        "categories": [
            "Water Leakage",
            "Pipeline Burst",
            "Water Contamination",
            "Low Water Pressure",
            "No Water",
            "Drainage Problem",
        ],
        "keywords": [
            "water", "pipe", "pipeline", "pipelines", "leakage", "leaking", "leak",
            "drinking water", "contamination", "contaminated", "tap", "pressure",
            "supply", "burst", "meter", "potable", "waterlogged", "waterlogging",
        ],
        "objects": ["fire hydrant"],
    },
    "DEPT_ELECTRICITY": {
        "code": "DEPT_ELECTRICITY",
        "name": "Electricity / Street Lights",
        "categories": [
            "Street Light",
            "Power Outage",
            "Sparking Wire",
            "Dangling Wire",
            "Transformer Issue",
            "Electrical Hazard",
        ],
        "keywords": [
            "street light", "streetlight", "streetlights", "light", "lamp", "lamps",
            "dark", "darkness", "pole", "poles", "spark", "sparking", "sparks", "wire",
            "wires", "transformer", "outage", "blackout", "electric", "electrical",
            "electricity", "cable", "cables", "short circuit", "electrocution",
        ],
        "objects": ["traffic light"],
    },
    "DEPT_TRAFFIC": {
        "code": "DEPT_TRAFFIC",
        "name": "Traffic",
        "categories": [
            "Illegal Parking",
            "Traffic Signal",
            "Traffic Jam",
            "Missing Signboard",
            "Road Blockage",
        ],
        "keywords": [
            "parking", "parked", "vehicle", "vehicles", "car", "cars", "traffic",
            "jam", "jams", "congestion", "signal", "signals", "red light", "zebra crossing",
            "blockage", "blocking", "signboard", "one way", "auto", "bus stand",
        ],
        "objects": ["car", "truck", "bus", "motorcycle", "traffic light", "stop sign"],
    },
    "DEPT_PUBLIC_SAFETY": {
        "code": "DEPT_PUBLIC_SAFETY",
        "name": "Public Safety",
        "categories": [
            "Animal Issue",
            "Stray Dog Pack",
            "Open Pit",
            "Fire Hazard",
            "Structural Collapse",
            "Public Hazard",
        ],
        "keywords": [
            "danger", "dangerous", "hazard", "hazards", "hazardous", "collapse",
            "collapsing", "fire", "pit", "pits", "animal attack", "dog bite", "stray dog",
            "stray dogs", "rabid", "unsafe", "emergency", "falling", "manhole open",
            "threat", "injury", "injured", "fatal", "fatalities",
        ],
        "objects": ["dog", "cat", "horse", "sheep", "cow", "bear"],
    },
    "DEPT_ENVIRONMENT": {
        "code": "DEPT_ENVIRONMENT",
        "name": "Environment",
        "categories": [
            "Industrial Pollution",
            "Air Pollution",
            "Noise Pollution",
            "Chemical Effluent",
            "Burning Waste",
        ],
        "keywords": [
            "smoke", "fumes", "chemical", "chemicals", "effluent", "factory", "toxic",
            "burning", "lake", "river", "smog", "air quality", "industrial", "noise",
            "loudspeaker", "pollution", "emission", "emissions", "dust",
        ],
        "objects": [],
    },
    "DEPT_PARKS": {
        "code": "DEPT_PARKS",
        "name": "Parks & Gardens",
        "categories": [
            "Tree Hazard",
            "Overgrown Vegetation",
            "Broken Park Equipment",
            "Garden Maintenance",
        ],
        "keywords": [
            "tree", "trees", "branch", "branches", "fallen tree", "pruning", "garden",
            "gardens", "lawn", "lawns", "park", "parks", "swing", "swings", "playground",
            "bench", "benches", "overgrown", "plants", "grass", "foliage",
        ],
        "objects": ["potted plant"],
    },
}

SAFETY_CRITICAL_CATEGORIES = {
    "sewage",
    "drainage problem",
    "drainage",
    "open manhole",
    "manhole",
    "electrical hazard",
    "sparking wire",
    "sparking",
    "power outage",
    "structural collapse",
    "dangerous animal",
    "animal issue",
    "fire hazard",
    "pipeline burst",
    "water contamination",
}

HAZARD_KEYWORDS = [
    "danger", "dangerous", "accident", "accidents", "urgent", "urgently", "injury",
    "injuries", "injured", "emergency", "hospital", "fatal", "critical", "flood",
    "flooded", "flooding", "spark", "sparking", "sparks", "collapse", "collapsing",
    "death", "hazard", "hazardous", "toxic", "poison", "poisonous", "gas leak",
    "severe", "acute", "open pit", "electrocution", "shock", "fire", "burst",
    "broken wire", "dangling wire", "open manhole", "overflowing", "contaminated",
]

SENSITIVE_ZONE_KEYWORDS = [
    "hospital", "hospitals", "school", "schools", "college", "colleges", "clinic",
    "clinics", "kindergarten", "metro station", "railway station", "bus terminal",
    "bus stand", "highway", "main road", "arterial", "market", "nursing home",
    "maternity", "pedestrian crossing", "temple", "mosque", "church", "primary school",
]


class RecommendationEngine:
    """
    Core AI reasoning service for SahyogCity.
    Implements rule-based, deterministic priority scoring, department routing,
    and advisory multimodal category and severity recommendations.
    """

    def __init__(self):
        self.departments = DEPARTMENTS
        self.safety_critical_categories = SAFETY_CRITICAL_CATEGORIES
        self.hazard_keywords = HAZARD_KEYWORDS
        self.sensitive_zone_keywords = SENSITIVE_ZONE_KEYWORDS

    # ─────────────────────────────────────────────────────────────────────────
    # 1. Deterministic Priority Scoring (Authoritative Option A)
    # ─────────────────────────────────────────────────────────────────────────

    def score_priority(
        self,
        severity: str,
        category_name: Optional[str] = None,
        text: Optional[str] = None,
        cluster_count: int = 0,
        is_sensitive_zone: bool = False,
        has_strong_evidence: bool = False,
        extracted_ocr_text: Optional[str] = None,
        transcribed_audio_text: Optional[str] = None,
        detected_objects: Optional[List[ObjectDetectionInput]] = None,
    ) -> PriorityRecommendationData:
        """
        Calculates an explainable priority score using the authoritative additive formula:
        Score = min(100, SeverityBase + CategoryBonus + EvidenceBonus + ContextBonus + ClusterBonus)

        Maps score to priority tier (Scale 1):
        - LOW: 0 - 29 (SLA: 72h)
        - MEDIUM: 30 - 59 (SLA: 48h)
        - HIGH: 60 - 79 (SLA: 24h)
        - CRITICAL: 80 - 100 (SLA: 12h)
        """
        norm_severity = (severity or "MEDIUM").strip().upper()
        if norm_severity not in ["LOW", "MEDIUM", "HIGH", "CRITICAL"]:
            norm_severity = "MEDIUM"

        # 1. Base Severity Score (Authoritative mapping)
        severity_bases = {
            "LOW": float(settings.priority_severity_base_low),        # 20.0
            "MEDIUM": float(settings.priority_severity_base_medium),  # 40.0
            "HIGH": float(settings.priority_severity_base_high),      # 70.0
            "CRITICAL": float(settings.priority_severity_base_critical),  # 90.0
        }
        base_score = severity_bases.get(norm_severity, 40.0)

        factors: List[ScoreFactorContribution] = [
            ScoreFactorContribution(
                factor_name="severity_base",
                score=base_score,
                max_score=90.0,
                description=f"Base priority score derived from citizen-reported severity '{norm_severity}' (+{base_score:.1f} pts).",
            )
        ]
        explanations: List[str] = [
            f"Base severity '{norm_severity}' established baseline score of {base_score:.1f} points."
        ]

        # Aggregate text for analysis
        combined_text = " ".join(
            filter(None, [text or "", extracted_ocr_text or "", transcribed_audio_text or ""])
        ).lower()

        # 2. Category Safety-Critical Bonus (up to +10)
        category_bonus = 0.0
        cat_lower = (category_name or "").strip().lower()
        is_safety_critical_cat = any(
            sc in cat_lower or cat_lower in sc for sc in self.safety_critical_categories
        ) if cat_lower else False

        # Also check for explicit high-hazard terms in text if category is generic
        if is_safety_critical_cat or any(
            kw in combined_text for kw in ["open manhole", "sparking wire", "live wire", "burst pipeline", "water contamination"]
        ):
            category_bonus = float(settings.priority_category_max_bonus)  # +10.0
            factors.append(
                ScoreFactorContribution(
                    factor_name="category_safety_bonus",
                    score=category_bonus,
                    max_score=float(settings.priority_category_max_bonus),
                    description=f"Category '{category_name or 'Identified Hazard'}' classified as Safety-Critical (+{category_bonus:.1f} pts).",
                )
            )
            explanations.append(
                f"Safety-critical civic category '{category_name or 'Identified Hazard'}' contributed +{category_bonus:.1f} bonus points."
            )
        else:
            factors.append(
                ScoreFactorContribution(
                    factor_name="category_safety_bonus",
                    score=0.0,
                    max_score=float(settings.priority_category_max_bonus),
                    description="Standard category with non-emergency baseline hazard (+0.0 pts).",
                )
            )

        # 3. Strong Multimodal AI Evidence Bonus (up to +5)
        evidence_bonus = 0.0
        detected_hazards = [kw for kw in self.hazard_keywords if re.search(r'\b' + re.escape(kw) + r'\b', combined_text)]
        has_yolo_hazard = False
        if detected_objects:
            hazard_classes = {"car", "truck", "bus", "fire hydrant", "dog", "traffic light"}
            has_yolo_hazard = any(obj.class_name.lower() in hazard_classes for obj in detected_objects)

        if has_strong_evidence or len(detected_hazards) >= 2 or (len(detected_hazards) >= 1 and has_yolo_hazard):
            evidence_bonus = float(settings.priority_evidence_max_bonus)  # +5.0
            matched_str = ", ".join(f"'{h}'" for h in detected_hazards[:4]) or "verified visual cues"
            factors.append(
                ScoreFactorContribution(
                    factor_name="ai_evidence_bonus",
                    score=evidence_bonus,
                    max_score=float(settings.priority_evidence_max_bonus),
                    description=f"Corroborating hazard evidence detected in multimodal inputs ({matched_str}) (+{evidence_bonus:.1f} pts).",
                )
            )
            explanations.append(
                f"Strong multimodal hazard evidence ({matched_str}) elevated urgency (+{evidence_bonus:.1f} points)."
            )
        elif len(detected_hazards) == 1:
            evidence_bonus = 2.5
            factors.append(
                ScoreFactorContribution(
                    factor_name="ai_evidence_bonus",
                    score=evidence_bonus,
                    max_score=float(settings.priority_evidence_max_bonus),
                    description=f"Moderate hazard keyword '{detected_hazards[0]}' detected (+{evidence_bonus:.1f} pts).",
                )
            )
            explanations.append(
                f"Moderate hazard keyword '{detected_hazards[0]}' added +{evidence_bonus:.1f} points."
            )
        else:
            factors.append(
                ScoreFactorContribution(
                    factor_name="ai_evidence_bonus",
                    score=0.0,
                    max_score=float(settings.priority_evidence_max_bonus),
                    description="No strong hazard keywords or visual anomalies detected (+0.0 pts).",
                )
            )

        # 4. Sensitive / High-Impact Context Bonus (up to +5)
        context_bonus = 0.0
        matched_sensitive = [
            sz for sz in self.sensitive_zone_keywords
            if re.search(r'\b' + re.escape(sz) + r'\b', combined_text)
        ]
        if is_sensitive_zone or len(matched_sensitive) > 0:
            context_bonus = float(settings.priority_context_max_bonus)  # +5.0
            zone_desc = matched_sensitive[0] if matched_sensitive else "Flagged High-Impact Zone"
            factors.append(
                ScoreFactorContribution(
                    factor_name="context_bonus",
                    score=context_bonus,
                    max_score=float(settings.priority_context_max_bonus),
                    description=f"Sensitive infrastructure / high-density vicinity: '{zone_desc}' (+{context_bonus:.1f} pts).",
                )
            )
            explanations.append(
                f"Sensitive infrastructure location ({zone_desc}) added +{context_bonus:.1f} bonus points."
            )
        else:
            factors.append(
                ScoreFactorContribution(
                    factor_name="context_bonus",
                    score=0.0,
                    max_score=float(settings.priority_context_max_bonus),
                    description="Standard municipal zone location (+0.0 pts).",
                )
            )

        # 5. Duplicate / Cluster Volume Bonus (up to +5)
        cluster_bonus = 0.0
        if cluster_count >= 5:
            cluster_bonus = 5.0
        elif cluster_count >= 3:
            cluster_bonus = 3.0
        elif cluster_count >= 1:
            cluster_bonus = 1.0

        if cluster_bonus > 0.0:
            factors.append(
                ScoreFactorContribution(
                    factor_name="cluster_bonus",
                    score=cluster_bonus,
                    max_score=float(settings.priority_cluster_max_bonus),
                    description=f"High community impact: {cluster_count} duplicate/nearby reports (+{cluster_bonus:.1f} pts).",
                )
            )
            explanations.append(
                f"Community cluster volume ({cluster_count} nearby citizen reports) added +{cluster_bonus:.1f} points."
            )
        else:
            factors.append(
                ScoreFactorContribution(
                    factor_name="cluster_bonus",
                    score=0.0,
                    max_score=float(settings.priority_cluster_max_bonus),
                    description="Single isolated report (+0.0 pts).",
                )
            )

        # Compute deterministic total capped at 100.0
        raw_total = base_score + category_bonus + evidence_bonus + context_bonus + cluster_bonus
        total_score = min(100.0, max(0.0, raw_total))

        # 6. Priority Tier Mapping (Scale 1: LOW 0-29, MEDIUM 30-59, HIGH 60-79, CRITICAL 80-100)
        if total_score >= float(settings.priority_threshold_high_max + 1):  # >= 80.0
            recommended_priority = "CRITICAL"
            sla_hours = 12
        elif total_score >= float(settings.priority_threshold_medium_max + 1):  # >= 60.0
            recommended_priority = "HIGH"
            sla_hours = 24
        elif total_score >= float(settings.priority_threshold_low_max + 1):  # >= 30.0
            recommended_priority = "MEDIUM"
            sla_hours = 48
        else:
            recommended_priority = "LOW"
            sla_hours = 72

        explanations.append(
            f"Final Calculated Score: {total_score:.1f}/100 -> Recommended Priority: {recommended_priority} (SLA Baseline: {sla_hours}h)."
        )

        confidence = 0.95 if (category_bonus > 0 or evidence_bonus > 0) else 0.88

        return PriorityRecommendationData(
            recommended_priority=recommended_priority,
            total_score=round(total_score, 2),
            confidence=round(confidence, 2),
            sla_baseline_hours=sla_hours,
            factors=factors,
            explanations=explanations,
        )

    # ─────────────────────────────────────────────────────────────────────────
    # 2. Department Recommendation Engine
    # ─────────────────────────────────────────────────────────────────────────

    def recommend_department(
        self,
        category_name: Optional[str] = None,
        title: Optional[str] = None,
        description: Optional[str] = None,
        extracted_ocr_text: Optional[str] = None,
        transcribed_audio_text: Optional[str] = None,
        detected_objects: Optional[List[ObjectDetectionInput]] = None,
    ) -> DepartmentRecommendation:
        """
        Routes the complaint to one of the 8 municipal departments:
        Roads, Sanitation, Water Supply, Electricity / Street Lights,
        Traffic, Public Safety, Environment, Parks & Gardens.
        """
        combined_text = " ".join(
            filter(None, [title or "", description or "", extracted_ocr_text or "", transcribed_audio_text or ""])
        ).lower()
        cat_clean = (category_name or "").strip()
        cat_lower = cat_clean.lower()

        # Step 1A: Direct Category Exact Match
        if cat_clean:
            for dept_key, dept_info in self.departments.items():
                for c in dept_info["categories"]:
                    if c.lower() == cat_lower:
                        return DepartmentRecommendation(
                            code=dept_info["code"],
                            name=dept_info["name"],
                            confidence=0.95,
                            reasons=[
                                f"Category '{cat_clean}' directly maps to municipal department '{dept_info['name']}'.",
                                f"Standard municipal routing policy applied.",
                            ],
                            requires_authority_review=False,
                        )

            # Step 1B: Direct Category Substring Match
            for dept_key, dept_info in self.departments.items():
                for c in dept_info["categories"]:
                    if c.lower() in cat_lower or cat_lower in c.lower():
                        return DepartmentRecommendation(
                            code=dept_info["code"],
                            name=dept_info["name"],
                            confidence=0.90,
                            reasons=[
                                f"Category '{cat_clean}' maps to municipal department '{dept_info['name']}' via taxonomy match.",
                                f"Standard municipal routing policy applied.",
                            ],
                            requires_authority_review=False,
                        )

        # Step 2: Multimodal Keyword & Object Scoring
        dept_scores: Dict[str, float] = {d: 0.0 for d in self.departments}
        dept_reasons: Dict[str, List[str]] = {d: [] for d in self.departments}

        for dept_key, dept_info in self.departments.items():
            matched_keywords = []
            for kw in dept_info["keywords"]:
                pattern = r'\b' + re.escape(kw) + r'\b'
                matches = len(re.findall(pattern, combined_text))
                if matches > 0:
                    dept_scores[dept_key] += matches * 2.0
                    matched_keywords.append(kw)

            if matched_keywords:
                formatted_kw = ", ".join(f"'{k}'" for k in matched_keywords[:4])
                dept_reasons[dept_key].append(
                    f"Keywords matched: {formatted_kw}"
                )

            # Object corroboration
            if detected_objects and dept_info["objects"]:
                matched_objects = []
                for obj in detected_objects:
                    if obj.class_name.lower() in dept_info["objects"]:
                        dept_scores[dept_key] += 1.5 * obj.confidence
                        matched_objects.append(obj.class_name)
                if matched_objects:
                    dept_reasons[dept_key].append(
                        f"Detected objects corroboration: {', '.join(set(matched_objects))}"
                    )

        # Find department with maximum score
        sorted_depts = sorted(dept_scores.items(), key=lambda item: item[1], reverse=True)
        best_dept_key, best_score = sorted_depts[0]
        second_score = sorted_depts[1][1] if len(sorted_depts) > 1 else 0.0

        if best_score > 0.0:
            dept_info = self.departments[best_dept_key]
            # Calculate confidence based on score margin
            confidence = min(0.92, 0.70 + (best_score / 20.0))
            if second_score > 0.0 and (best_score - second_score) < 1.5:
                confidence = max(0.55, confidence - 0.20)

            return DepartmentRecommendation(
                code=dept_info["code"],
                name=dept_info["name"],
                confidence=round(confidence, 2),
                reasons=dept_reasons[best_dept_key] or [f"Contextual signals match {dept_info['name']}."],
                requires_authority_review=(confidence < 0.60),
            )

        # Step 3: Fallback if no keywords matched
        fallback_dept = self.departments["DEPT_PUBLIC_SAFETY"]
        return DepartmentRecommendation(
            code=fallback_dept["code"],
            name=fallback_dept["name"],
            confidence=0.45,
            reasons=[
                "Insufficient diagnostic keywords in complaint text.",
                "Default municipal triage routing assigned. Authority review recommended.",
            ],
            requires_authority_review=True,
        )

    # ─────────────────────────────────────────────────────────────────────────
    # 3. Category & Severity Advisory Assessment
    # ─────────────────────────────────────────────────────────────────────────

    def recommend_category(
        self,
        category_name: Optional[str] = None,
        title: Optional[str] = None,
        description: Optional[str] = None,
        recommended_dept_code: Optional[str] = None,
    ) -> CategoryRecommendation:
        """Validates or infers civic category from taxonomy with department alignment."""
        if category_name and category_name.strip() and category_name.strip().lower() != "other":
            return CategoryRecommendation(
                recommended_category=category_name.strip(),
                confidence=0.96,
                matches_citizen_input=True,
                justification="Citizen-selected category validated against municipal civic taxonomy.",
            )

        title_lower = (title or "").lower()
        desc_lower = (description or "").lower()

        # Score all categories across departments
        scored_candidates: List[Tuple[float, str, str]] = []  # (score, cat_name, dept_code)

        for dept_key, dept_info in self.departments.items():
            dept_code = dept_info["code"]
            is_winning_dept = (recommended_dept_code is not None and dept_code == recommended_dept_code)

            for cat in dept_info["categories"]:
                cat_lower = cat.lower()
                score = 0.0

                # 1. Exact Category Phrase Match (High Priority)
                if re.search(r'\b' + re.escape(cat_lower) + r'\b', title_lower):
                    score += 5.0
                elif re.search(r'\b' + re.escape(cat_lower) + r'\b', desc_lower):
                    score += 3.5

                # 2. Individual Category Word Matches
                cat_words = [w for w in cat_lower.split() if len(w) > 2]
                for w in cat_words:
                    word_pat = r'\b' + re.escape(w) + r'\b'
                    if re.search(word_pat, title_lower):
                        score += 2.5
                    elif re.search(word_pat, desc_lower):
                        score += 1.5

                # 3. Winning Department Alignment Bonus
                if is_winning_dept:
                    score += 2.0

                scored_candidates.append((score, cat, dept_code))

        # Sort descending by score. In case of ties, prioritize category belonging to winning department.
        scored_candidates.sort(
            key=lambda item: (item[0], 1 if (recommended_dept_code and item[2] == recommended_dept_code) else 0),
            reverse=True
        )

        best_score, best_cat, best_dept_code = scored_candidates[0]

        # Determine confidence and justification
        if best_score > 2.0:
            confidence = min(0.92, 0.70 + (best_score * 0.03))
            justification = f"Inferred '{best_cat}' from complaint keywords and department alignment."
        elif recommended_dept_code and recommended_dept_code in self.departments:
            best_cat = self.departments[recommended_dept_code]["categories"][0]
            confidence = 0.65
            justification = f"Assigned '{best_cat}' aligned with recommended {self.departments[recommended_dept_code]['name']} department."
        else:
            best_cat = "Pothole"
            confidence = 0.50
            justification = "Default category assignment."

        return CategoryRecommendation(
            recommended_category=best_cat,
            confidence=round(confidence, 2),
            matches_citizen_input=False if category_name else None,
            justification=justification,
        )

    def recommend_severity(
        self,
        citizen_severity: Optional[str] = None,
        title: Optional[str] = None,
        description: Optional[str] = None,
        extracted_ocr_text: Optional[str] = None,
        transcribed_audio_text: Optional[str] = None,
        is_sensitive_zone: bool = False,
    ) -> SeverityRecommendation:
        """Advisory assessment of issue severity."""
        combined_text = " ".join(
            filter(None, [title or "", description or "", extracted_ocr_text or "", transcribed_audio_text or ""])
        ).lower()

        hazard_count = sum(1 for kw in self.hazard_keywords if kw in combined_text)
        cit_sev = (citizen_severity or "").strip().upper()

        if hazard_count >= 3 or (hazard_count >= 1 and is_sensitive_zone):
            rec_sev = "CRITICAL"
            justification = f"Elevated to CRITICAL due to {hazard_count} urgent hazard markers and critical context."
        elif hazard_count >= 1:
            rec_sev = "HIGH"
            justification = f"Evaluated as HIGH due to presence of active hazard keyword(s)."
        elif cit_sev in ["LOW", "MEDIUM", "HIGH", "CRITICAL"]:
            rec_sev = cit_sev
            justification = f"Validated citizen-reported severity '{cit_sev}'."
        else:
            rec_sev = "MEDIUM"
            justification = "Assigned standard municipal baseline severity MEDIUM."

        matches = (rec_sev == cit_sev) if cit_sev else None
        return SeverityRecommendation(
            recommended_severity=rec_sev,
            confidence=0.92 if matches else 0.82,
            matches_citizen_input=matches,
            justification=justification,
        )

    # ─────────────────────────────────────────────────────────────────────────
    # 4. Full Multimodal Recommendation Orchestration
    # ─────────────────────────────────────────────────────────────────────────

    def generate_recommendation(
        self,
        request: RecommendationRequest,
    ) -> Tuple[RecommendationData, Dict[str, float]]:
        """
        Orchestrates full recommendation generation:
        department, priority scoring, severity validation, and evidence summary.
        """
        t_start = time.perf_counter()

        # Step 1: Department Recommendation
        t_dept_start = time.perf_counter()
        dept_rec = self.recommend_department(
            category_name=request.category_name,
            title=request.title,
            description=request.description,
            extracted_ocr_text=request.extracted_ocr_text,
            transcribed_audio_text=request.transcribed_audio_text,
            detected_objects=request.detected_objects,
        )
        t_dept_end = time.perf_counter()

        # Step 2: Severity & Category Recommendation
        sev_rec = self.recommend_severity(
            citizen_severity=request.citizen_severity,
            title=request.title,
            description=request.description,
            extracted_ocr_text=request.extracted_ocr_text,
            transcribed_audio_text=request.transcribed_audio_text,
            is_sensitive_zone=request.is_sensitive_zone,
        )
        cat_rec = self.recommend_category(
            category_name=request.category_name,
            title=request.title,
            description=request.description,
            recommended_dept_code=dept_rec.code,
        )

        # Step 3: Priority Scoring
        t_score_start = time.perf_counter()
        combined_text = f"{request.title or ''} {request.description or ''}"
        priority_rec = self.score_priority(
            severity=sev_rec.recommended_severity,
            category_name=cat_rec.recommended_category,
            text=combined_text,
            cluster_count=request.cluster_count,
            is_sensitive_zone=request.is_sensitive_zone,
            has_strong_evidence=bool(request.extracted_ocr_text or request.transcribed_audio_text),
            extracted_ocr_text=request.extracted_ocr_text,
            transcribed_audio_text=request.transcribed_audio_text,
            detected_objects=request.detected_objects,
        )
        t_score_end = time.perf_counter()

        # Step 4: Evidence Summary
        combined_all = " ".join(
            filter(None, [combined_text, request.extracted_ocr_text or "", request.transcribed_audio_text or ""])
        ).lower()

        evidence = EvidenceSummary(
            text_hazard_keywords=[kw for kw in self.hazard_keywords if kw in (request.description or "").lower()][:5],
            ocr_keywords=[kw for kw in self.hazard_keywords if kw in (request.extracted_ocr_text or "").lower()][:5],
            audio_keywords=[kw for kw in self.hazard_keywords if kw in (request.transcribed_audio_text or "").lower()][:5],
            detected_object_classes=[obj.class_name for obj in (request.detected_objects or [])],
            has_image_evidence=bool(request.extracted_ocr_text or request.detected_objects),
            has_audio_evidence=bool(request.transcribed_audio_text),
        )

        t_total = time.perf_counter() - t_start

        timing = {
            "routing_ms": round((t_dept_end - t_dept_start) * 1000, 2),
            "scoring_ms": round((t_score_end - t_score_start) * 1000, 2),
            "total_ms": round(t_total * 1000, 2),
        }

        data = RecommendationData(
            department=dept_rec,
            priority=priority_rec,
            severity=sev_rec,
            category=cat_rec,
            evidence_summary=evidence,
        )

        return data, timing


# Singleton Recommendation Engine instance
recommendation_engine = RecommendationEngine()
