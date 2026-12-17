# Phase 1 Runtime Verification Report

**Date:** 2026-12-16  
**Scope:** Local build and mocked AI runtime checks for the Requirements Analysis workflow. No SRS generation, production database, migration against an unknown database, live Gemini request, commit, or push was performed.

## Results at a glance

- **.NET restore:** Passed.
- **.NET solution build:** Passed, zero warnings and zero errors.
- **Python AI test suite:** Passed, 84 tests.
- **AI internal-key and legacy-route tests:** Passed as part of the Python suite.
- **SQL Server database identification/migration:** Stopped safely because no explicitly identified development/test database is configured.
- **ASP.NET integration/security tests and browser end-to-end flow:** Blocked by the missing identified test database and the absence of a backend test project.

Phase 1 is **not declared complete**. Critical database-backed and cross-user runtime acceptance criteria have not passed because they could not be run safely.

## Environment

- Operating system: Windows.
- Installed .NET SDKs: `10.0.103`, `10.0.404`, `10.0.405`, `11.0.101`.
- Installed .NET runtimes include ASP.NET Core and .NET `10.0.16`.
- Backend projects target `net10.0`; project references use EF Core SQL Server `10.0.16`, JwtBearer `10.0.16`, and Swashbuckle `10.3.1`.
- Python: `3.13.7`.
- Created isolated environment at `ai/.venv` and added [requirements-dev.txt](/C:/Users/hossa/Desktop/IntellSE/IntelliSE/ai/requirements-dev.txt), since no Python dependency manifest existed. Installed versions: FastAPI `0.168.1`, google-genai `3.10.0`, httpx `0.29.0`, Pydantic `2.14.4`, pytest `9.2.0`, python-dotenv `1.2.4`, Uvicorn `0.57.0`.
- The existing test fixture supplies a non-secret fake Gemini key and internal key. Tests mock provider calls; there were no live Gemini calls or API credits consumed.

## .NET commands and results

The ordinary CLI invocation initially failed while starting the MSBuild server. Disabling MSBuild server/node reuse and serializing the build resolved the local tooling failure.

```powershell
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:DOTNET_CLI_USE_MSBUILD_SERVER = '0'
$env:MSBUILDDISABLENODEREUSE = '1'
dotnet restore backend/IntelliSE.slnx --disable-parallel --verbosity minimal -m:1
```

**Result:** Passed; all projects were up to date for restore.

```powershell
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:DOTNET_CLI_USE_MSBUILD_SERVER = '0'
$env:MSBUILDDISABLENODEREUSE = '1'
dotnet build backend/IntelliSE.slnx --no-restore --verbosity minimal -m:1 -p:UseSharedCompilation=false
```

**Result:** Passed. Domain, Application, Infrastructure, and API built successfully; zero warnings and zero errors.

No backend test project or test assembly is present in the repository. `dotnet test backend/IntelliSE.slnx --no-restore --verbosity minimal -m:1 -p:UseSharedCompilation=false` returned exit code 0 without discovering or reporting tests. The solution contains only the four application projects and no test SDK/framework packages; this is not evidence that backend tests passed.

## Python commands and results

The first package install attempt was blocked by sandbox network restrictions. Packages were then downloaded only into the workspace-local virtual environment after the environment setup permission was granted. The active system Python was left unchanged.

```powershell
Set-Location ai
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
```

**Result:** `pip install -r requirements-dev.txt` completed successfully; dependencies are installed in `ai/.venv`.

```powershell
Set-Location ai
.\.venv\Scripts\python.exe -m pytest tests -q
```

**Final result:** `84 passed in 2.17s` on the final run.

The first full run had 72 passing and 12 failing tests because the shared test fixture and older authenticated test clients used different fake internal-key values. The fixture was aligned to the existing fake client value, retaining middleware enforcement and the explicit unauthenticated tests; the subsequent full run passed all 84 tests.

Passing coverage includes existing AI schema/error/API tests and the new contract checks for unauthorized access to `/api/ai/requirements/clarify`, `/generate-activity-diagram`, and `/generate-object-diagram`, plus fail-closed behavior when the service key is unset. The test fixture mocks Gemini functions. The existing `test_key.py` prints only whether a key is loaded; no key value is printed.

## SQL Server and migration

No database connection was attempted and no migration was applied.

- `appsettings.Development.json` contains no `ConnectionStrings` section.
- Base `appsettings.json` names a localhost database `IntelliSEDb`, but it does not identify the database as disposable, development, or test.
- No database-related environment variable was present in the inspected environment.
- `dotnet user-secrets list` could not load the API project and produced no usable configuration evidence.

The available `IntelliSEDb` target is therefore not established as safe for migration. Database identity, current schema, migration history, existing record counts, post-migration constraints/indexes, and rollback behavior remain unverified. This is the required stop point until an explicitly designated disposable development/test SQL Server and connection are provided.

## Security results

### Passed

- AI internal-service authentication checks passed for the requirements clarification route and both legacy Gemini diagram routes.
- Those routes return unauthorized without the key; the legacy alias also returns a closed service-not-configured response when the key is absent even if a client supplies a value.
- Existing tests check that AI exception messages do not leak internal details.

### Blocked / not executed

- No two-account ASP.NET runtime tests were possible. Unauthenticated ASP.NET access, cross-user project and requirements reads/edits, clarification answers, approval, and version retrieval have not been exercised over HTTP.
- Static inspection indicates Requirements endpoints resolve the project by authenticated user ID before operating on its requirements, answers, approval, and versions. This is not a substitute for the requested two-user runtime verification.
- No backend authentication, ownership, authorization, transaction, or rate-limit test suite is present.

## End-to-end results

The requested flow — **Create Project → Generate Requirements → Clarification → Review → Draft → Approve → Retrieve Approved Version**, followed by reload and re-login — was **not run**. It requires a running authenticated ASP.NET API connected to a verified test database. This environment has no safe identified database target, and no tests or migrations were run against the generic localhost database.

No SRS generation was started.

## Remaining blockers

1. Configure or provide a disposable SQL Server database explicitly named/designated for development/test, then provide its connection through a private development configuration source. Verify the connected server and database identity before any migration.
2. Add an ASP.NET Core integration-test project (none exists) and run the requested two-user ownership, workflow, approval, concurrency, failure, and persistence tests against that database.
3. Run the browser workflow against the verified test API and database, including page reload and logout/re-login.
4. Address and exercise the concurrent first-analysis race documented in the Phase 1 static report before treating duplicate analysis orchestration as race-safe.

## Local run commands

Python service with private values supplied through the environment:

```powershell
$env:INTELLISE_INTERNAL_API_KEY = '<private shared key>'
$env:GEMINI_API_KEY = '<Gemini key>'
Set-Location ai
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

ASP.NET API in another PowerShell session, after configuring JWT settings and a verified development/test SQL Server connection privately:

```powershell
$env:DOTNET_CLI_USE_MSBUILD_SERVER = '0'
$env:MSBUILDDISABLENODEREUSE = '1'
$env:Ai__BaseUrl = 'http://127.0.0.1:8000'
$env:Ai__InternalApiKey = '<same private shared key>'
dotnet run --project backend/src/IntelliSE.API/IntelliSE.API.csproj --no-build
```

Python mocked tests:

```powershell
Set-Location ai
.\.venv\Scripts\python.exe -m pytest tests -q
```

Build:

```powershell
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:DOTNET_CLI_USE_MSBUILD_SERVER = '0'
$env:MSBUILDDISABLENODEREUSE = '1'
dotnet restore backend/IntelliSE.slnx --disable-parallel --verbosity minimal -m:1
dotnet build backend/IntelliSE.slnx --no-restore --verbosity minimal -m:1 -p:UseSharedCompilation=false
```
