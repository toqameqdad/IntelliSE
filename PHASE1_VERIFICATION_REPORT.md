# Phase 1.1 Requirements Workflow Verification Report

**Date:** 2026-12-16  
**Scope:** Existing server-backed Requirements Analysis workflow only. No SRS implementation or migration application was performed.

## Summary

The workflow has useful ownership checks, server-side persistence, an internal AI key, rate limiting, and a serializable approval transaction. Static inspection found that two legacy Gemini diagram routes bypassed the internal service key. The middleware now protects those routes too, and contract tests were added for the protected and unconfigured cases.

This is a partial verification. Runtime backend integration, SQL Server schema inspection, cross-user testing, mocked Gemini execution, and browser end-to-end testing could not be completed in this environment. No claim of successful end-to-end or database verification is made.

## Tests created or updated

- Added tests in `ai/tests/test_api_contract.py` requiring the internal key on the requirements API and both legacy diagram routes, and expecting a closed 503 response if the key is not configured.
- Existing AI API and Gemini tests already mock provider calls. They were inspected but not run.
- No ASP.NET Core integration-test project exists in the repository. Backend integration tests covering the requested project, persistence, ownership, approval, concurrency, and state transitions remain to be created and executed once a safe test database and a functioning .NET restore environment are available.

## Tests and checks executed

| Check | Result | Evidence |
| --- | --- | --- |
| `python -m py_compile ai/main.py ai/tests/test_api_contract.py` | Passed | Exit code 0 |
| `node --check frontend/pages/requirements/requirements-analysis.js` | Passed | Exit code 0 |
| `node --check frontend/shared/services/api-client.js` | Passed | Exit code 0 |
| `git diff --check` | Passed | Exit code 0; Git emitted only existing LF/CRLF notices |
| `python -m pytest --version` | Blocked | `pytest` is not installed |
| Python dependency availability | Blocked | `fastapi`, `pytest`, `httpx`, `pydantic`, `google` and `dotenv` are unavailable in the active Python environment |
| `dotnet build backend/IntelliSE.slnx --no-restore` | Blocked | .NET CLI reported an MSBuild server startup/connection failure and `Build FAILED` with zero warnings and zero errors |
| `dotnet restore backend/src/IntelliSE.API/IntelliSE.API.csproj --ignore-failed-sources -p:NuGetAudit=false --disable-parallel -v:n` | Blocked | Restore failed before project compilation; CLI reported unavailable MSBuild server, with zero warnings and zero errors |

The repository contains no `ai/requirements.txt`, `pyproject.toml`, or other Python dependency manifest to reproduce the Python environment from this checkout.

## Migration and schema review

Static review of `20261216004924_RequirementsWorkflow.cs`, the prior migration ordering, entity mappings, and model snapshot found:

- The new migration timestamp follows the existing December 13 migration.
- Existing requirements are assigned `FR-` or `NFR-` codes using their persisted `Type` and stable row order before the unique `(ProjectId, RequirementCode)` index is created. Existing requirement rows and their original fields are not deleted or rewritten by the migration.
- New required columns use defaults for existing rows (`WorkflowState`, `AnalysisFindingsJson`, `RequirementCode`, `Source`, and `Status`). Clarification answer/completion timestamps and question answers are nullable, matching the entity mappings.
- Project ownership remains a required project-to-user FK with restrict behavior; requirements, clarification rounds/questions, and versions have the configured project/round FKs and cascade behavior. Approved-user FK restricts deletion. Unique indexes cover project/code, project/round, and project/version.
- EF migrations are not applied during app startup. The `Down` migration removes new objects and restores the old project-only requirements index. It also drops workflow data stored in added columns and new tables, as a rollback necessarily would; preserve a backup if rollback follows real user activity.

Live schema compatibility, current migration history, database contents, and rollback behavior were **not** verified against SQL Server. `appsettings.Development.json` does not identify a database connection. The generic base `appsettings.json` contains a localhost `IntelliSEDb` connection, but does not identify that database as a development/test database. Per the task constraints, no connection or database query was attempted, and no migration was applied. Preservation conclusions above are based on migration code only.

## Security findings

- Workflow controllers are class-level `[Authorize]` and scope project lookups by the authenticated `NameIdentifier`. Requirements, answers, approval, and version endpoints first resolve the project through that ownership query. Project service reads and updates also accept the authenticated user ID. These are positive static findings, not two-user runtime test results.
- Cross-user attempts, unauthenticated requests, and unauthorized requests against ASP.NET Core were not executed because the API could not be built/run and no test database was identified.
- **Fixed in this change:** `/generate-activity-diagram` and `/generate-object-diagram` were hidden from OpenAPI but still callable without the service key, despite invoking Gemini. The AI middleware now protects both aliases along with `/api/ai/*`; new mocked contract tests cover unauthorized and unconfigured-key behavior. These tests were not executable in the current Python environment.
- The AI service key is read from `INTELLISE_INTERNAL_API_KEY`; the ASP.NET client sends `Ai:InternalApiKey`. Production deployment must configure matching private values.

## Workflow, approval, AI, and frontend review

- Clarification answers are stored before the provider call and all saved answers are sent on later rounds. The controller caps persisted rounds at five. A provider failure after answering leaves answers saved; the endpoint returns 503 with a retry hint. Runtime timeout, provider failure, malformed output, and multi-round behavior remain untested.
- The approval path uses a serializable transaction, loads requirements and pending rounds, validates non-empty descriptions/source/rationale, captures the approving claim and UTC time, stores a JSON snapshot, marks current rows approved, and updates project state before commit. A unique project/version index supports version numbering. Snapshot immutability and concurrent requests have not been exercised against SQL Server.
- **Reliability risk:** sequential duplicate analyze calls short-circuit when requirements or a pending round exist. Concurrent first analyze requests can both pass those checks and make duplicate AI calls before persistence; unique requirement codes may then cause one request to fail. No database-backed in-progress claim/lock or integration test currently prevents this race.
- The browser workflow reads and writes via `IntelliSEApi` endpoints; the selected local-storage project value supplies an ID, while project and requirements content are fetched from the API. Search, type filtering, server draft save, clarification, edit/delete, approval, and version listing are wired in the inspected JavaScript. Actual browser flows, reload, login/logout persistence, and authoritative-data behavior were not executed.
- `Ai:BaseUrl` allows HTTPS or loopback HTTP only; the named HTTP client has a 120-second timeout. AI-facing routes have request-size limits and per-user/IP rate limiting. Request timeout, rate-limit, request-size, and failure behavior remain runtime-unverified.

## Remaining blockers

1. Provide an explicitly designated disposable development/test SQL Server database and its connection configuration. Do not point verification at production or an unknown database.
2. Restore .NET packages in an environment where `dotnet restore` and the .NET 10 SDK build complete, then add and run API integration tests against that database.
3. Install the Python AI service/test dependencies in an isolated environment and run the mocked AI tests; no Gemini key or live provider calls are needed for those tests.
4. Run the browser workflow against the test API and SQL Server using two independent test users.
5. Address and test concurrent duplicate analysis before treating the orchestration as race-safe.

## Commands

### Local application

In PowerShell, with private values configured in the environment and a verified development SQL Server connection configured for the API:

```powershell
$env:INTELLISE_INTERNAL_API_KEY = '<private shared key>'
$env:GEMINI_API_KEY = '<Gemini key>'
Set-Location ai
uvicorn main:app --host 127.0.0.1 --port 8000
```

In another PowerShell session:

```powershell
$env:Ai__BaseUrl = 'http://127.0.0.1:8000'
$env:Ai__InternalApiKey = '<same private shared key>'
dotnet run --project backend/src/IntelliSE.API/IntelliSE.API.csproj
```

Run the frontend through its configured static host, then sign in. The API launch profile uses `http://localhost:5211` in Development.

### Verification commands

```powershell
python -m pytest ai/tests
dotnet test backend/IntelliSE.slnx
```

There is currently no backend test project, so `dotnet test` is not yet a passing verification command. The migration command below is only for a database independently confirmed as disposable development/test; it was not run here:

```powershell
dotnet ef database update --project backend/src/IntelliSE.Infrastructure/IntelliSE.Infrastructure.csproj --startup-project backend/src/IntelliSE.API/IntelliSE.API.csproj
```
