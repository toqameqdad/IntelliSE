from gemini_service import SDLC_PHASES, SDLC_PHASE_WEIGHTS
import pytest
from pydantic import ValidationError
from schemas import HybridMethodologyResult, MethodologyRecommendationResult


def test_hybrid_is_a_built_in_recommendation_and_sdlc_methodology():
    result = MethodologyRecommendationResult(
        recommended_methodology="Hybrid",
        recommendation_reason="Formal approval points and iterative delivery fit the project.",
    )
    phases = SDLC_PHASES[result.recommended_methodology]
    weights = SDLC_PHASE_WEIGHTS[result.recommended_methodology]
    assert len(phases) == 5
    assert list(weights) == phases
    assert all(weight > 0 for weight in weights.values())


def test_hybrid_plan_can_exclude_spiral_cycles_when_not_justified():
    plan = HybridMethodologyResult.model_validate({
        "hybridJustification": "Stable core with iterative user-facing features.",
        "agilePracticesAndActivities": "Short feedback cycles for user-facing features.",
        "waterfallPracticesAndPhases": "Approved baseline and staged integration gates.",
        "spiralRiskAnalysisAppropriate": False,
        "spiralRiskAnalysisRationale": "No material technical uncertainty is supported by the SRS.",
        "phases": [{"name": "Baseline", "objectives": ["Approve scope"], "developmentActivities": ["Review requirements"], "methodologyPractices": ["Waterfall approval"], "deliverables": ["Baseline"], "reviewAndApprovalCheckpoints": ["Sponsor approval"]}, {"name": "Delivery", "objectives": ["Deliver usable slices"], "developmentActivities": ["Build and review increments"], "methodologyPractices": ["Agile iterations"], "deliverables": ["Validated increments"], "reviewAndApprovalCheckpoints": ["Iteration review"]}],
        "testingAndIntegrationStrategy": "Automated tests per increment and integration gates.",
        "changeManagementStrategy": "Assess changes against the approved baseline.",
        "riskIdentificationAndMitigation": "Track integration risks and mitigate with staged validation."
    })
    assert plan.spiral_risk_analysis_appropriate is False
    assert len(plan.phases) == 2
    invalid = plan.model_dump(by_alias=True)
    invalid["phases"][1]["methodologyPractices"] = ["Spiral risk cycle"]
    with pytest.raises(ValidationError):
        HybridMethodologyResult.model_validate(invalid)
