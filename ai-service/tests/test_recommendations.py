"""
SahyogCity AI Service — Explainable Priority Scoring & Recommendation Engine Pytest Suite

Comprehensive unit and integration test suite verifying:
- Deterministic Priority Scoring (Authoritative Option A)
- Scale 1 Priority Tier Thresholds (LOW: 0-29, MEDIUM: 30-59, HIGH: 60-79, CRITICAL: 80-100)
- Severity Base Scores (LOW=20, MEDIUM=40, HIGH=70, CRITICAL=90)
- Additive Bonus Factors: Category (+10), Evidence (+5), Context (+5), Cluster (+5)
- Boundary Capping at 100.0 max
- Itemized Factor Contributions and Transparent Explanation Trail
- 8 Municipal Department Routing with Taxonomy & Keyword Matching
- Advisory Flag Invariants (is_recommendation=True, requires_authority_confirmation=True)
- Input Validations and Error Responses (HTTP 400 with INVALID_INPUT)
- Endpoint Aliases (/api/v1/ai/recommend, /api/v1/recommend, /api/v1/ai/priority/score, etc.)
"""

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.recommendation_engine import recommendation_engine

client = TestClient(app)


# ─────────────────────────────────────────────────────────────────────────────
# 1. Unit Tests — Deterministic Priority Scoring Engine
# ─────────────────────────────────────────────────────────────────────────────

def test_priority_scoring_base_severities():
    """Verifies that all 4 baseline severity scores match the specification without bonuses."""
    # LOW base = 20 -> Tier LOW (0-29) -> SLA 72h
    low_res = recommendation_engine.score_priority(severity="LOW")
    assert low_res.total_score == 20.0
    assert low_res.recommended_priority == "LOW"
    assert low_res.sla_baseline_hours == 72

    # MEDIUM base = 40 -> Tier MEDIUM (30-59) -> SLA 48h
    med_res = recommendation_engine.score_priority(severity="MEDIUM")
    assert med_res.total_score == 40.0
    assert med_res.recommended_priority == "MEDIUM"
    assert med_res.sla_baseline_hours == 48

    # HIGH base = 70 -> Tier HIGH (60-79) -> SLA 24h
    high_res = recommendation_engine.score_priority(severity="HIGH")
    assert high_res.total_score == 70.0
    assert high_res.recommended_priority == "HIGH"
    assert high_res.sla_baseline_hours == 24

    # CRITICAL base = 90 -> Tier CRITICAL (80-100) -> SLA 12h
    crit_res = recommendation_engine.score_priority(severity="CRITICAL")
    assert crit_res.total_score == 90.0
    assert crit_res.recommended_priority == "CRITICAL"
    assert crit_res.sla_baseline_hours == 12


def test_priority_scoring_category_bonus():
    """Verifies that safety-critical categories grant +10 bonus."""
    # Standard category: base 20 + 0 = 20
    res_std = recommendation_engine.score_priority(severity="LOW", category_name="Pothole")
    assert res_std.total_score == 20.0

    # Safety-critical category: base 20 + 10 = 30 -> moves to MEDIUM tier
    res_safety = recommendation_engine.score_priority(severity="LOW", category_name="Open Manhole")
    assert res_safety.total_score == 30.0
    assert res_safety.recommended_priority == "MEDIUM"

    cat_factor = next(f for f in res_safety.factors if f.factor_name == "category_safety_bonus")
    assert cat_factor.score == 10.0
    assert cat_factor.max_score == 10.0


def test_priority_scoring_evidence_bonus():
    """Verifies that multimodal hazard keywords and visual cues grant up to +5 bonus."""
    # 1 hazard keyword: +2.5
    res_single = recommendation_engine.score_priority(
        severity="LOW",
        text="There is dangerous broken concrete on the sidewalk."
    )
    assert res_single.total_score == 22.5

    # 2+ hazard keywords: +5.0
    res_multi = recommendation_engine.score_priority(
        severity="LOW",
        text="Critical urgent emergency! Dangerous open pit causing acute hazard."
    )
    assert res_multi.total_score == 25.0

    ev_factor = next(f for f in res_multi.factors if f.factor_name == "ai_evidence_bonus")
    assert ev_factor.score == 5.0


def test_priority_scoring_context_bonus():
    """Verifies that sensitive zone locations grant +5 bonus."""
    # Sensitive zone keyword in text (primary school): +5.0 context, 0.0 evidence
    res_zone = recommendation_engine.score_priority(
        severity="LOW",
        text="Water tap maintenance needed right outside the primary school gate."
    )
    assert res_zone.total_score == 25.0

    # Explicit flag: +5.0
    res_flag = recommendation_engine.score_priority(
        severity="LOW",
        is_sensitive_zone=True,
    )
    assert res_flag.total_score == 25.0

    ctx_factor = next(f for f in res_flag.factors if f.factor_name == "context_bonus")
    assert ctx_factor.score == 5.0


def test_priority_scoring_cluster_bonus():
    """Verifies cluster volume bonuses (+1 for 1-2, +3 for 3-4, +5 for 5+)."""
    assert recommendation_engine.score_priority(severity="LOW", cluster_count=0).total_score == 20.0
    assert recommendation_engine.score_priority(severity="LOW", cluster_count=1).total_score == 21.0
    assert recommendation_engine.score_priority(severity="LOW", cluster_count=2).total_score == 21.0
    assert recommendation_engine.score_priority(severity="LOW", cluster_count=3).total_score == 23.0
    assert recommendation_engine.score_priority(severity="LOW", cluster_count=4).total_score == 23.0
    assert recommendation_engine.score_priority(severity="LOW", cluster_count=5).total_score == 25.0
    assert recommendation_engine.score_priority(severity="LOW", cluster_count=10).total_score == 25.0


def test_priority_scoring_full_combination_and_capping():
    """Verifies full combination of bonuses and capping at 100.0."""
    # CRITICAL base (90) + Category (10) + Evidence (5) + Context (5) + Cluster (5) = 115 -> Capped at 100
    res = recommendation_engine.score_priority(
        severity="CRITICAL",
        category_name="Sparking Wire",
        text="Urgent dangerous live wire near the primary school causing severe electrocution hazard!",
        cluster_count=6,
        is_sensitive_zone=True,
        has_strong_evidence=True,
    )
    assert res.total_score == 100.0
    assert res.recommended_priority == "CRITICAL"
    assert res.sla_baseline_hours == 12
    assert len(res.factors) == 5
    assert len(res.explanations) >= 5


# ─────────────────────────────────────────────────────────────────────────────
# 2. Unit Tests — Department Routing Engine (8 Departments)
# ─────────────────────────────────────────────────────────────────────────────

def test_department_routing_all_8_departments():
    """Verifies accurate routing across all 8 municipal departments."""
    test_cases = [
        ("DEPT_ROADS", "Pothole", "Large crater on main asphalt road causing traffic bounce"),
        ("DEPT_SANITATION", "Garbage Overflow", "Huge pile of rotting garbage and waste overflowing from bin"),
        ("DEPT_WATER", "Pipeline Burst", "Clean drinking water leaking continuously from burst pipe"),
        ("DEPT_ELECTRICITY", "Street Light", "Streetlight pole broken and dark street at night"),
        ("DEPT_TRAFFIC", "Illegal Parking", "Multiple vehicles parked illegally blocking lane"),
        ("DEPT_PUBLIC_SAFETY", "Animal Issue", "Aggressive stray dog pack attacking pedestrians near corner"),
        ("DEPT_ENVIRONMENT", "Industrial Pollution", "Heavy smoke and chemical fumes being emitted by factory"),
        ("DEPT_PARKS", "Tree Hazard", "Fallen tree branch blocking playground lawn in public garden"),
    ]

    for expected_dept_code, category, description in test_cases:
        dept_rec = recommendation_engine.recommend_department(
            category_name=category,
            title=category,
            description=description,
        )
        assert dept_rec.code == expected_dept_code, f"Expected {expected_dept_code} for '{category}', got {dept_rec.code}"
        assert dept_rec.confidence >= 0.70
        assert len(dept_rec.reasons) > 0


def test_department_routing_ambiguous_text():
    """Verifies that ambiguous text flags requires_authority_review."""
    dept_rec = recommendation_engine.recommend_department(
        title="Unknown issue",
        description="Something is not working properly around the corner.",
    )
    assert dept_rec.requires_authority_review is True
    assert dept_rec.confidence < 0.60


# ─────────────────────────────────────────────────────────────────────────────
# 3. Integration Tests — Priority Scoring API Endpoints
# ─────────────────────────────────────────────────────────────────────────────

def test_api_priority_score_endpoint():
    """Verifies POST /api/v1/ai/priority/score calculates explainable score."""
    payload = {
        "severity": "HIGH",
        "category_name": "Sewage",
        "text": "Sewage overflow leaking onto the main road near the hospital.",
        "cluster_count": 3,
        "is_sensitive_zone": True,
        "has_strong_evidence": True,
    }

    response = client.post("/api/v1/ai/priority/score", json=payload)
    assert response.status_code == 200

    body = response.json()
    assert body["status"] == "success"
    assert body["is_recommendation"] is True
    assert body["requires_authority_confirmation"] is True
    assert "timing_ms" in body
    assert "timestamp" in body

    data = body["data"]
    # HIGH base (70) + Sewage (10) + Evidence (5) + Context (5) + Cluster 3 (3) = 93.0 -> CRITICAL
    assert data["total_score"] == 93.0
    assert data["recommended_priority"] == "CRITICAL"
    assert data["sla_baseline_hours"] == 12
    assert len(data["factors"]) == 5
    assert len(data["explanations"]) >= 5


def test_api_priority_score_aliases():
    """Verifies aliases for priority scoring work identically."""
    payload = {"severity": "MEDIUM", "cluster_count": 0}

    for path in ["/api/v1/ai/priority/score", "/api/v1/priority/score", "/api/v1/ai/scoring/priority"]:
        response = client.post(path, json=payload)
        assert response.status_code == 200
        body = response.json()
        assert body["data"]["total_score"] == 40.0
        assert body["data"]["recommended_priority"] == "MEDIUM"


def test_api_priority_score_validation():
    """Verifies validation errors on invalid severity or negative cluster count."""
    # Invalid severity (Domain validation -> HTTP 400)
    res_bad_sev = client.post("/api/v1/ai/priority/score", json={"severity": "INVALID_SEVERITY"})
    assert res_bad_sev.status_code == 400
    assert res_bad_sev.json()["error"] == "INVALID_INPUT"

    # Negative cluster count (Pydantic schema validation -> HTTP 422)
    res_neg_clust = client.post("/api/v1/ai/priority/score", json={"severity": "LOW", "cluster_count": -5})
    assert res_neg_clust.status_code in [400, 422]
    assert res_neg_clust.json()["status"] == "error"


# ─────────────────────────────────────────────────────────────────────────────
# 4. Integration Tests — Full Multimodal Recommendation API Endpoints
# ─────────────────────────────────────────────────────────────────────────────

def test_api_full_recommendation_endpoint():
    """Verifies POST /api/v1/ai/recommend generates full multimodal recommendation."""
    payload = {
        "title": "Deep dangerous pothole on arterial road",
        "description": "Massive crater on the road near Central Hospital with risk of serious accidents.",
        "category_name": "Pothole",
        "citizen_severity": "HIGH",
        "location": {"latitude": 28.6139, "longitude": 77.2090, "address": "Central Hospital Road"},
        "cluster_count": 4,
        "is_sensitive_zone": True,
        "extracted_ocr_text": "ROAD WORK AHEAD ACCIDENT ZONE",
        "detected_objects": [
            {"class_name": "car", "confidence": 0.94, "box": [10.0, 10.0, 100.0, 100.0]},
            {"class_name": "truck", "confidence": 0.88, "box": [50.0, 50.0, 200.0, 200.0]}
        ],
    }

    response = client.post("/api/v1/ai/recommend", json=payload)
    assert response.status_code == 200

    body = response.json()
    assert body["status"] == "success"
    assert body["is_recommendation"] is True
    assert body["requires_authority_confirmation"] is True
    assert "timing_ms" in body
    assert body["timing_ms"]["routing_ms"] >= 0
    assert body["timing_ms"]["scoring_ms"] >= 0
    assert body["timing_ms"]["total_ms"] >= 0

    data = body["data"]

    # Department recommendation checks
    assert data["department"]["code"] == "DEPT_ROADS"
    assert data["department"]["name"] == "Roads"
    assert data["department"]["confidence"] >= 0.80

    # Severity recommendation checks
    assert data["severity"]["recommended_severity"] in ["HIGH", "CRITICAL"]

    # Category recommendation checks
    assert data["category"]["recommended_category"] == "Pothole"
    assert data["category"]["matches_citizen_input"] is True

    # Priority score checks
    assert data["priority"]["total_score"] >= 70.0
    assert data["priority"]["recommended_priority"] in ["HIGH", "CRITICAL"]

    # Evidence summary checks
    assert data["evidence_summary"]["has_image_evidence"] is True
    assert "car" in data["evidence_summary"]["detected_object_classes"]


def test_api_recommend_alias():
    """Verifies /api/v1/recommend alias works identically."""
    payload = {
        "title": "Broken street light",
        "description": "Dark area at night due to faulty lamp.",
        "category_name": "Street Light",
        "citizen_severity": "LOW",
    }
    response = client.post("/api/v1/recommend", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["data"]["department"]["code"] == "DEPT_ELECTRICITY"


def test_api_recommend_multipart():
    """Verifies POST /api/v1/ai/recommend works with multipart/form-data payload."""
    import json
    metadata = {
        "title": "Severe sewage burst on market road",
        "description": "Foul smelling waste overflowing near shopping area.",
        "category_name": "Sewage",
        "citizen_severity": "HIGH",
        "cluster_count": 2,
        "is_sensitive_zone": True,
    }
    
    response = client.post(
        "/api/v1/ai/recommend",
        data={"metadata": json.dumps(metadata)},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "success"
    assert body["data"]["department"]["code"] == "DEPT_SANITATION"
    assert body["data"]["priority"]["recommended_priority"] in ["HIGH", "CRITICAL"]

