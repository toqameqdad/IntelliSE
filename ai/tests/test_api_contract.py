"""API contract tests without calling Gemini."""

import importlib.util
import sys
import types
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("INTELLISE_INTERNAL_API_KEY", "test-internal-key")
    fake_gemini = types.ModuleType("gemini_service")
    functions = (
        "analyze_project",
        "generate_requirements",
        "reanalyze_project",
        "analyze_requirement_coverage",
        "generate_srs",
        "generate_context_diagram",
        "generate_use_case_diagram",
        "generate_activity_diagram",
        "generate_object_diagram",
        "recommend_methodology",
        "analyze_methodology_compatibility",
		"generate_architecture",
		"generate_hybrid_methodology",
		"generate_sdlc_plan",
		"redistribute_sdlc_duration",
    )

    def unavailable(*args, **kwargs):
        raise RuntimeError("private Gemini error details")

    for name in functions:
        setattr(fake_gemini, name, unavailable)

    monkeypatch.setitem(sys.modules, "gemini_service", fake_gemini)
    spec = importlib.util.spec_from_file_location(
        "_intellise_api_under_test", Path(__file__).resolve().parents[1] / "main.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module, TestClient(module.app, headers={"X-IntelliSE-Service-Key": "test-internal-key"})


@pytest.mark.parametrize(
    "path",
    [
        "/api/ai/diagrams/context/generate",
        "/api/ai/diagrams/use-case/generate",
        "/api/ai/diagrams/activity/generate",
        "/api/ai/diagrams/object/generate",
        "/generate-activity-diagram",
        "/generate-object-diagram",
    ],
)
def test_diagram_errors_do_not_leak_exception_details(api, path):
    _, client = api
    response = client.post(path, json={"projectName": "Example"})
    assert response.status_code == 500
    body = response.json()
    assert body["code"] == "AI_GENERATION_FAILED"
    assert "private Gemini error details" not in str(body)


@pytest.mark.parametrize(
    "path",
    [
        "/api/ai/diagrams/context/generate",
        "/api/ai/diagrams/use-case/generate",
        "/api/ai/diagrams/activity/generate",
        "/api/ai/diagrams/object/generate",
    ],
)
def test_diagram_routes_reject_empty_objects(api, path):
    _, client = api
    response = client.post(path, json={})
    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_INPUT"


def test_legacy_routes_are_hidden_from_openapi(api):
    _, client = api
    paths = client.get("/openapi.json").json()["paths"]
    assert "/generate-activity-diagram" not in paths
    assert "/generate-object-diagram" not in paths
    assert "/api/ai/diagrams/activity/generate" in paths
    assert "/api/ai/diagrams/object/generate" in paths


@pytest.mark.parametrize(
    "path",
    [
        "/api/ai/requirements/clarify",
        "/api/ai/methodology/hybrid/generate",
        "/generate-activity-diagram",
        "/generate-object-diagram",
    ],
)
def test_gemini_routes_require_the_internal_service_key(api, path):
    _, _ = api
    client = TestClient(api[0].app)
    response = client.post(path, json={})
    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


def test_gemini_routes_fail_closed_when_service_key_is_unconfigured(api, monkeypatch):
    module, _ = api
    monkeypatch.delenv("INTELLISE_INTERNAL_API_KEY")
    response = TestClient(module.app).post(
        "/generate-activity-diagram",
        json={},
        headers={"X-IntelliSE-Service-Key": "test-internal-key"},
    )
    assert response.status_code == 503
    assert response.json()["code"] == "AI_SERVICE_NOT_CONFIGURED"


def test_diagram_request_preserves_payload(api, monkeypatch):
    module, client = api
    captured = {}

    def fake_generate(payload):
        import json

        captured["data"] = json.loads(payload)
        return {
            "diagramType": "context",
            "system": {"id": "system", "name": "Example", "description": "System"},
            "externalEntities": [],
            "dataFlows": [],
        }

    monkeypatch.setattr(module, "generate_context_diagram", fake_generate)
    payload = {"projectName": "Example", "nested": {"value": 1}}
    response = client.post("/api/ai/diagrams/context/generate", json=payload)
    assert response.status_code == 200, response.text
    assert captured["data"] == payload


def test_diagram_request_adds_architecture_as_consistency_context(api, monkeypatch):
    module, client = api
    captured = {}
    def fake_generate(source):
        captured["source"] = source
        return {"diagramType": "context", "system": {"id": "system", "name": "Example", "description": "System"}, "externalEntities": [], "dataFlows": []}
    monkeypatch.setattr(module, "generate_context_diagram", fake_generate)
    response = client.post("/api/ai/diagrams/context/generate", json={"srsContent": "Approved SRS", "approvedArchitecture": "API gateway and service boundary"})
    assert response.status_code == 200
    assert "Approved SRS" in captured["source"]
    assert "API gateway and service boundary" in captured["source"]


def test_requirement_coverage_rejects_nested_baseline_and_accepts_separate_baseline(api, monkeypatch):
    module, client = api
    captured = {}

    def fake_coverage(payload):
        captured["previous_findings"] = payload.previous_findings.model_dump(by_alias=True)
        captured["baseline_findings"] = payload.baseline_findings.model_dump(by_alias=True)
        return {
            "missingInformation": [],
            "ambiguousInformation": [],
            "conflictingInformation": [],
        }

    monkeypatch.setattr(module, "analyze_requirement_coverage", fake_coverage)
    payload = {
        "projectName": "University Management System",
        "projectDescription": "Manage university registration and academic reporting.",
        "requirements": [
            {
                "requirementId": "FR-009",
                "type": "functional",
                "description": "Enforce required prerequisites during registration.",
            }
        ],
        "previousFindings": {
            "missingInformation": ["Prerequisites"],
            "ambiguousInformation": [],
            "conflictingInformation": [],
            "baselineFindings": {
                "missingInformation": ["Prerequisites"],
                "ambiguousInformation": [],
                "conflictingInformation": [],
            },
        },
        "baselineFindings": {
            "missingInformation": ["Prerequisites"],
            "ambiguousInformation": [],
            "conflictingInformation": [],
        },
        "answers": [],
    }

    failed = client.post("/api/ai/requirements/analyze-coverage", json=payload)
    assert failed.status_code == 400
    errors = failed.json()["details"]
    assert any(
        error["loc"] == ["body", "previousFindings", "baselineFindings"]
        and error["type"] == "extra_forbidden"
        and error["msg"] == "Extra inputs are not permitted"
        for error in errors
    )

    payload["previousFindings"].pop("baselineFindings")
    succeeded = client.post("/api/ai/requirements/analyze-coverage", json=payload)
    assert succeeded.status_code == 200, succeeded.text
    assert captured["previous_findings"] == {
        "missingInformation": ["Prerequisites"],
        "ambiguousInformation": [],
        "conflictingInformation": [],
    }
    assert captured["baseline_findings"] == {
        "missingInformation": ["Prerequisites"],
        "ambiguousInformation": [],
        "conflictingInformation": [],
    }
