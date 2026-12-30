"""Focused validation tests for AI service input and output contracts."""

import pytest
from pydantic import ValidationError

from schemas import (
    DiagramGenerationInput,
    RequirementsResult,
    ContextDiagramResult,
    ActivityDiagramResult,
)


def test_diagram_input_preserves_existing_json_shape():
    payload = {"projectName": "Demo", "functionalRequirements": [{"id": "FR-001"}]}
    assert DiagramGenerationInput.model_validate(payload).root == payload


@pytest.mark.parametrize("payload", [{}, [], "text", None])
def test_diagram_input_rejects_invalid_root(payload):
    with pytest.raises(ValidationError):
        DiagramGenerationInput.model_validate(payload)


def test_requirements_reject_wrong_type_in_functional_list():
    with pytest.raises(ValidationError):
        RequirementsResult.model_validate({
            "functionalRequirements": [{
                "type": "non_functional",
                "description": "A requirement",
                "priority": "must",
                "rationale": "Needed",
                "source": "explicit",
                "feasibility": "Feasible",
                "feasibilityReason": "A supported application stack can provide it.",
            }],
            "nonFunctionalRequirements": [],
        })


def test_requirements_reject_duplicate_descriptions():
    item = {
        "type": "functional",
        "description": "Create project",
        "priority": "must",
        "rationale": "Needed",
        "source": "explicit",
        "feasibility": "Conditionally Feasible",
        "feasibilityReason": "Provider API access must be confirmed.",
    }
    with pytest.raises(ValidationError):
        RequirementsResult.model_validate({
            "functionalRequirements": [item, item],
            "nonFunctionalRequirements": [],
        })


def test_requirements_require_supported_feasibility_and_project_specific_reason():
    item = {
        "type": "functional", "description": "Connect to a payment provider",
        "priority": "must", "rationale": "Required for checkout", "source": "explicit",
        "feasibility": "Conditionally Feasible",
        "feasibilityReason": "Provider credentials and account approval are not yet confirmed.",
    }
    result = RequirementsResult.model_validate({"functionalRequirements": [item], "nonFunctionalRequirements": []})
    assert result.functional_requirements[0].priority == "must"
    assert result.functional_requirements[0].feasibility == "Conditionally Feasible"
    for key, value in [("feasibility", "Unknown"), ("feasibilityReason", "")]:
        with pytest.raises(ValidationError):
            RequirementsResult.model_validate({"functionalRequirements": [{**item, key: value}], "nonFunctionalRequirements": []})


def test_srs_input_accepts_legacy_requirements_as_not_assessed():
    from schemas import SRSInput
    result = SRSInput.model_validate({
        "projectName": "Demo", "projectDescription": "A sufficiently detailed project description.",
        "functionalRequirements": [{"id": "FR-001", "type": "functional", "description": "Create records", "priority": "must", "rationale": "Core behavior", "source": "explicit"}],
    })
    assert result.functional_requirements[0].feasibility == "Not Assessed"


def test_context_rejects_unknown_flow_endpoint():
    with pytest.raises(ValidationError):
        ContextDiagramResult.model_validate({
            "diagramType": "context",
            "system": {"id": "system", "name": "Demo", "description": "System"},
            "externalEntities": [],
            "dataFlows": [{
                "id": "f1", "source": "missing", "target": "system", "label": "data"
            }],
        })


def _activity_payload():
    return {
        "diagramType": "activity",
        "systemName": "Demo",
        "activityName": "Workflow",
        "nodes": [
            {"id": "start", "name": "Start", "description": "Start", "nodeType": "initial"},
            {"id": "task", "name": "Task", "description": "Task", "nodeType": "action"},
            {"id": "end", "name": "End", "description": "End", "nodeType": "activity_final"},
        ],
        "flows": [
            {"source": "start", "target": "task"},
            {"source": "task", "target": "end"},
        ],
    }


def test_activity_accepts_valid_linear_workflow():
    assert ActivityDiagramResult.model_validate(_activity_payload()).activity_name == "Workflow"


def test_activity_rejects_unreachable_node():
    payload = _activity_payload()
    payload["nodes"].append({
        "id": "orphan", "name": "Orphan", "description": "Unused", "nodeType": "action"
    })
    with pytest.raises(ValidationError, match="Unreachable"):
        ActivityDiagramResult.model_validate(payload)


def test_activity_rejects_decision_without_conditions():
    payload = _activity_payload()
    payload["nodes"][1]["nodeType"] = "decision"
    payload["flows"].append({"source": "task", "target": "start"})
    with pytest.raises(ValidationError, match="conditions"):
        ActivityDiagramResult.model_validate(payload)
