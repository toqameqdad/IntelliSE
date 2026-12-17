# AI Service Integration Diagnostic Report

## Root cause

The requirements controller reads `Ai:BaseUrl` and `Ai:InternalApiKey` before calling `HttpClient.SendAsync`. If the base URL is absent or invalid, or the internal key is absent, it throws `AiUnavailableException`; the endpoint converts that exception to the observed generic HTTP 503. This explains why no request appears in Uvicorn logs.

`appsettings.Development.json` did not define `Ai:BaseUrl`, and the current PowerShell environment had no `Ai__BaseUrl` or `Ai__InternalApiKey` override. The Development configuration therefore had no AI destination. The corrected Development base URL is `http://127.0.0.1:8000` (plain HTTP, loopback). The current execution environment did not expose the environment of the earlier API process, so its effective key value cannot be confirmed retrospectively.

The AI limiter is configured to reject with HTTP 429, so it does not produce this 503. The FastAPI service-key middleware uses `X-IntelliSE-Service-Key`; a wrong key would reach FastAPI and receive a 401, which the backend previously hid as a generic 503. `GEMINI_API_KEY` configures Gemini only; it does not set the separate internal service key.

## Request path and contract

1. The authenticated frontend posts to `POST /api/projects/{projectId}/requirements/analyze`.
2. `RequirementsController.Analyze` checks project ownership and rate limiting, then posts to the FastAPI clarification route. With saved answers it uses the clarification-answer route instead.
3. If clarification is complete, it posts to the requirements-generation route.
4. Both services use camel-case JSON. The backend sends `projectName`, `projectDescription`, and `answers` where applicable. It sends the internal key in `X-IntelliSE-Service-Key`.
5. FastAPI exposes `GET /health`, `POST /api/ai/requirements/clarify`, `POST /api/ai/requirements/clarify/answer`, and `POST /api/ai/requirements/generate`.

The named `IntelliSE.AI` `HttpClient` is registered with a 120-second timeout. `CallAi` sets the validated loopback base address on that client and uses relative API paths. FastAPI permits HTTP for its local development loopback address; non-loopback HTTP URLs are rejected by the backend.

## Changes made

- `backend/src/IntelliSE.API/appsettings.Development.json`: added the local FastAPI base URL. The internal key remains secret and environment supplied: configure `Ai__InternalApiKey` for ASP.NET Core and the matching `INTELLISE_INTERNAL_API_KEY` for FastAPI.
- `backend/src/IntelliSE.API/Controllers/RequirementsController.cs`: added structured request, allowed-rate-limit, outbound-start, upstream-status, authentication-rejection, connection-failure, timeout, parse-failure, and exception-category logs. Logs include trace IDs and do not include the service key, auth headers, or project content. Generic 503 responses remain in place.
- `backend/src/IntelliSE.API/Program.cs`: added structured logging for rate-limit rejections without changing the 12-per-10-minute policy or its 429 status.
- `backend/tests/IntelliSE.API.Tests/ProjectAccessTests.cs`: added the missing MVC namespace import so the existing backend test project compiles.

## Before and after configuration behavior

Before, Development had no configured FastAPI destination, so the controller failed its pre-send guard and returned 503 without contacting Uvicorn. After, Development targets `http://127.0.0.1:8000`; the internal key is still required from matching process environment variables. Missing or mismatched keys fail closed and now produce a safe diagnostic log. HTTPS is not required for this local loopback call.

## Verification

- Backend API build: passed, 0 warnings and 0 errors. Output was isolated under `backend/.codex-build` because the default API output files were locked during the first build attempt.
- Backend tests: passed, 3 passed, 0 failed.
- Frontend Node regression tests: passed, 4 passed, 0 failed.
- Python syntax check (`python -m compileall -q ai`): passed.
- FastAPI pytest suite: not run; this Python environment has no `pytest`, `fastapi`, `pydantic`, or `uvicorn` installed.
- FastAPI health request: no response within the 5-second check. No listener was visible on ports 8000, 5211, or SQL Server 1433 in this execution environment.
- Live analysis through ASP.NET Core and the frontend: not verified. The required services/database were unavailable here, so an authenticated project analysis could not be issued. No Gemini request was made.

## Remaining limitations

The live Uvicorn process must have `INTELLISE_INTERNAL_API_KEY` set, and the ASP.NET Core process must have the same value as `Ai__InternalApiKey`. Restart both processes after setting those variables and applying the Development configuration. An end-to-end confirmation still requires a successful authenticated frontend analysis whose corresponding request and 2xx response are observed in FastAPI and ASP.NET Core. This report does not claim that final live verification succeeded.
