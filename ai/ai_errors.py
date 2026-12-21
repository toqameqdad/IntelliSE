"""Translate upstream AI failures into stable, safe API responses."""

from fastapi.responses import JSONResponse


def provider_status_code(exc: Exception) -> int | None:
    status = getattr(exc, "code", None)
    if status is None:
        status = getattr(exc, "status_code", None)
    if status is None:
        status = getattr(exc, "status", None)

    symbolic_statuses = {
        "RESOURCE_EXHAUSTED": 429,
        "UNAVAILABLE": 503,
        "DEADLINE_EXCEEDED": 504,
        "INVALID_ARGUMENT": 400,
        "UNAUTHENTICATED": 401,
        "PERMISSION_DENIED": 403,
    }
    if isinstance(status, str) and status in symbolic_statuses:
        return symbolic_statuses[status]
    try:
        return int(status) if status is not None else None
    except (TypeError, ValueError):
        response = getattr(exc, "response", None)
        response_status = getattr(response, "status_code", None)
        try:
            return int(response_status) if response_status is not None else None
        except (TypeError, ValueError):
            return None


def generation_error_response(exc: Exception, message: str) -> JSONResponse:
    """Use upstream status metadata, never exception text, in client responses."""
    status = provider_status_code(exc)

    if status == 429:
        return JSONResponse(
            status_code=429,
            content={
                "code": "AI_RATE_LIMITED",
                "message": "AI service is busy. Please try again later.",
            },
        )

    if status == 504 or isinstance(exc, TimeoutError) or exc.__class__.__name__.endswith("TimeoutException"):
        return JSONResponse(
            status_code=504,
            content={
                "code": "AI_TIMEOUT",
                "message": "AI service timed out. Please try again.",
            },
        )

    if status in (500, 502, 503):
        return JSONResponse(
            status_code=503,
            content={
                "code": "AI_UNAVAILABLE",
                "message": "AI service is temporarily unavailable.",
            },
        )

    if status in (401, 403):
        return JSONResponse(
            status_code=502,
            content={
                "code": "AI_AUTHENTICATION_FAILED",
                "message": "AI provider authentication failed. Check local Gemini credentials.",
            },
        )

    if status == 404:
        return JSONResponse(
            status_code=502,
            content={
                "code": "AI_MODEL_UNAVAILABLE",
                "message": "The configured AI model is unavailable.",
            },
        )

    if status in (400, 422) or isinstance(exc, ValueError):
        return JSONResponse(
            status_code=502,
            content={
                "code": "AI_INVALID_RESPONSE",
                "message": "The AI provider returned an invalid request or response.",
            },
        )

    return JSONResponse(
        status_code=500,
        content={"code": "AI_GENERATION_FAILED", "message": message},
    )
