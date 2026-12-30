"""Basic schema validation smoke tests."""

from schemas import ProjectInput, RequirementsResult


def test_project_input():
    project = ProjectInput.model_validate({
        "projectName": "IntelliSE",
        "projectDescription": (
            "An AI-powered system for software requirements "
            "analysis and documentation."
        ),
    })
    assert project.project_name == "IntelliSE"


def test_requirements_result():
    result = RequirementsResult.model_validate({
        "functionalRequirements": [
            {
                "type": "functional",
                "description": "The system shall generate requirements.",
                "priority": "must",
                "rationale": "This is a core system feature.",
                "source": "explicit",
                "feasibility": "Feasible",
                "feasibilityReason": "The project can support this behavior with its application stack.",
                "feasibility": "Feasible",
                "feasibilityReason": "The application stack can support this workflow.",
            }
        ],
        "nonFunctionalRequirements": [
            {
                "type": "non_functional",
                "description": "The system shall respond within 5 seconds.",
                "priority": "should",
                "rationale": "This improves system performance.",
                "source": "explicit",
                "feasibility": "Conditionally Feasible",
                "feasibilityReason": "The production hosting capacity should be verified.",
                "feasibility": "Conditionally Feasible",
                "feasibilityReason": "The deployment capacity needs confirmation.",
            }
        ],
    })
    assert len(result.functional_requirements) == 1
    assert len(result.non_functional_requirements) == 1
