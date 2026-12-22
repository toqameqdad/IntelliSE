"""Unit checks for Gemini schema preparation; no provider requests are made."""
from types import SimpleNamespace
from unittest.mock import patch

from gemini_service import clean_schema
from schemas import ClarificationAnswersInput, RequirementCoverageInput
from gemini_service import analyze_requirement_coverage, reanalyze_project


def test_clean_schema_removes_provider_unsupported_keys_recursively():
    schema = {
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "items": {
                "type": "array",
                "items": {"type": "object", "additional_properties": False},
            }
        },
    }

    assert clean_schema(schema) == {
        "type": "object",
        "properties": {
            "items": {"type": "array", "items": {"type": "object"}}
        },
    }


def test_reanalysis_accepts_explicit_unknowns_without_reasking():
    data = ClarificationAnswersInput.model_validate(
        {
            "projectName": "University Management System",
            "projectDescription": (
                "A web-based system to manage university courses, students, "
                "schedules, grades, and academic reports."
            ),
            "answers": [
                {
                    "question": "Which registration rules apply?",
                    "answer": (
                        "Only schedule-conflict prevention is specified. "
                        "Prerequisite, credit-limit, and hold rules are not specified."
                    ),
                }
            ],
        }
    )
    generated = SimpleNamespace(
        text=(
            '{"needsClarification":false,"questions":[],'
            '"missingInformation":["Prerequisite, credit-limit, and hold rules"],'
            '"ambiguousInformation":[],"conflictingInformation":[]}'
        )
    )

    with patch(
        "gemini_service.client.models.generate_content",
        return_value=generated,
    ) as generate_content:
        result = reanalyze_project(data)

    prompt = generate_content.call_args.kwargs["contents"]
    assert "treat that as a clear answer" in prompt
    assert "Do not repeat the same question" in prompt
    assert result.needs_clarification is False
    assert result.missing_information == [
        "Prerequisite, credit-limit, and hold rules"
    ]


def test_coverage_analysis_receives_saved_requirements_and_preserves_uncovered_findings():
    data = RequirementCoverageInput.model_validate(
        {
            "projectName": "University Management System",
            "projectDescription": "A system to manage university course registration and academic reports.",
            "requirements": [
                {"requirementId": "FR-009", "type": "functional", "description": "Verify completion of all required prerequisite courses before registration."},
                {"requirementId": "FR-010", "type": "functional", "description": "Enforce minimum and maximum credit-hour limits for each academic term and student category."},
                {"requirementId": "FR-011", "type": "functional", "description": "Prevent registration for students with active academic or financial holds until authorized staff resolve the holds."},
                {"requirementId": "FR-012", "type": "functional", "description": "Generate reports showing enrollment statistics, course capacity utilization, course completion rates, pass rates, and student academic performance for selected academic terms."},
                {"requirementId": "FR-013", "type": "functional", "description": "Allow authorized users to export generated academic reports in PDF and Excel formats."},
            ],
            "previousFindings": {
                "missingInformation": [
                    "Types of academic or financial holds and their enforcement",
                ],
                "ambiguousInformation": [],
                "conflictingInformation": [],
            },
            "baselineFindings": {
                "missingInformation": [
                    "Prerequisites", "Credit limits", "Academic/financial holds",
                    "Academic reporting metrics", "Report export formats",
                ],
                "ambiguousInformation": [],
                "conflictingInformation": [],
            },
            "answers": [],
        }
    )
    generated = SimpleNamespace(
        text=(
            '{"missingInformation":['
            '{"finding":"Prerequisites","resolved":true,"evidence":[{"requirementId":"FR-009","quote":"all required prerequisite courses before registration"}]},'
            '{"finding":"Credit limits","resolved":true,"evidence":[{"requirementId":"FR-010","quote":"minimum and maximum credit-hour limits for each academic term and student category"}]},'
            '{"finding":"Academic/financial holds","resolved":false,"evidence":[]},'
            '{"finding":"Academic reporting metrics","resolved":true,"evidence":[{"requirementId":"FR-012","quote":"enrollment statistics, course capacity utilization, course completion rates, pass rates, and student academic performance"}]},'
            '{"finding":"Report export formats","resolved":true,"evidence":[{"requirementId":"FR-013","quote":"export generated academic reports in PDF and Excel formats"}]}],'
            '"ambiguousInformation":[],"conflictingInformation":[]}'
        )
    )

    with patch(
        "gemini_service.client.models.generate_content",
        return_value=generated,
    ) as generate_content:
        result = analyze_requirement_coverage(data)

    prompt = generate_content.call_args.kwargs["contents"]
    assert "FR-009 (functional)" in prompt
    assert "FR-013 (functional)" in prompt
    assert "Prerequisites" in prompt
    assert "finding asks which types" in prompt and "specific hold types" in prompt
    assert result.missing_information == ["Academic/financial holds"]


def test_coverage_analysis_ignores_resolutions_with_fabricated_evidence():
    data = RequirementCoverageInput.model_validate(
        {
            "projectName": "University Management System",
            "projectDescription": "A system to manage university course registration and reports.",
            "requirements": [
                {"requirementId": "FR-009", "type": "functional", "description": "Verify completion of prerequisite courses before registration."}
            ],
            "previousFindings": {"missingInformation": ["Prerequisites"]},
            "baselineFindings": {"missingInformation": ["Prerequisites"]},
            "answers": [],
        }
    )
    generated = SimpleNamespace(
        text=(
            '{"missingInformation":[{"finding":"Prerequisites","resolved":true,'
            '"evidence":[{"requirementId":"FR-009","quote":"all prerequisites are completed successfully"}]}],'
            '"ambiguousInformation":[],"conflictingInformation":[]}'
        )
    )

    with patch("gemini_service.client.models.generate_content", return_value=generated):
        result = analyze_requirement_coverage(data)

    assert result.missing_information == ["Prerequisites"]
