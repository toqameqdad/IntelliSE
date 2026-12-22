"""Retry policy tests exercise provider failures without fabricating AI output."""

from unittest.mock import patch

import pytest
from google.genai import errors

from gemini_service import (
    FALLBACK_MODEL_NAME,
    GEMINI_MAX_ATTEMPTS,
    GEMINI_RETRY_MAX_SECONDS,
    _generate_content_with_retry,
    _retry_delay_seconds,
)


def provider_error(status_code: int) -> errors.APIError:
    error_type = errors.ClientError if status_code < 500 else errors.ServerError
    return error_type(status_code, {"error": {"code": status_code}})


def test_transient_503_retries_primary_then_bounded_fallback_without_output():
    primary = "gemini-3.5-flash-lite"
    failures = [provider_error(503) for _ in range(GEMINI_MAX_ATTEMPTS * 2)]

    with (
        patch("gemini_service.client.models.generate_content", side_effect=failures) as generate,
        patch("gemini_service.time.sleep"),
        patch("gemini_service.random.uniform", return_value=0.0),
    ):
        with pytest.raises(errors.APIError):
            _generate_content_with_retry(model=primary, contents="test", config={})

    assert generate.call_count == GEMINI_MAX_ATTEMPTS * 2
    assert [item.kwargs["model"] for item in generate.call_args_list] == [
        primary
    ] * GEMINI_MAX_ATTEMPTS + [FALLBACK_MODEL_NAME] * GEMINI_MAX_ATTEMPTS


def test_authentication_failure_is_not_retried_or_sent_to_fallback():
    error = provider_error(401)

    with patch("gemini_service.client.models.generate_content", side_effect=error) as generate:
        with pytest.raises(errors.APIError):
            _generate_content_with_retry(
                model="gemini-3.5-flash-lite", contents="test", config={}
            )

    generate.assert_called_once_with(
        model="gemini-3.5-flash-lite", contents="test", config={}
    )


def test_retry_after_is_capped_and_still_has_jittered_exponential_floor():
    error = provider_error(429)
    error.response = type("Response", (), {"headers": {"Retry-After": "60"}})()

    with patch("gemini_service.random.uniform", return_value=0.25):
        delay = _retry_delay_seconds(error, attempt=2)

    assert delay == GEMINI_RETRY_MAX_SECONDS
