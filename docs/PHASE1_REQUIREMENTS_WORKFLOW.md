# Phase 1 Requirements Workflow deployment

## Configuration

The browser calls the authenticated ASP.NET Core API. The API calls the Python AI service using a shared internal service key. Set the same random, private value in both services; never expose it in frontend configuration. Set `Ai__BaseUrl` to a private HTTPS endpoint in deployed environments. For local development, bind FastAPI to loopback.

ASP.NET Core configuration (environment variables):

- `Ai__BaseUrl` (local example: `http://127.0.0.1:8000`)
- `Ai__InternalApiKey`
- Existing required `Jwt__SecretKey`, `Jwt__Issuer`, `Jwt__Audience`, `ConnectionStrings__DefaultConnection`

Python environment (or private `.env` outside source control):

- `INTELLISE_INTERNAL_API_KEY` (same value as `Ai__InternalApiKey`)
- `GEMINI_API_KEY`

## Migration

The migration adds workflow state, source/status/code fields to existing records, clarification rounds and questions, and immutable requirement version snapshots. Existing requirement rows are assigned stable FR/NFR codes before the unique index is created. The migration is not applied by application startup.

For a known development SQL Server, from the repository root:

```powershell
dotnet ef database update --project backend/src/IntelliSE.Infrastructure/IntelliSE.Infrastructure.csproj --startup-project backend/src/IntelliSE.API/IntelliSE.API.csproj
```

For deployment, generate and review an idempotent SQL script, then apply it through the database deployment process:

```powershell
dotnet ef migrations script --idempotent --project backend/src/IntelliSE.Infrastructure/IntelliSE.Infrastructure.csproj --startup-project backend/src/IntelliSE.API/IntelliSE.API.csproj --output requirements-workflow.sql
```

## Run locally

In one PowerShell session, set the private values and start the AI service:

```powershell
$env:INTELLISE_INTERNAL_API_KEY = '<private shared key>'
$env:GEMINI_API_KEY = '<Gemini key>'
Set-Location ai
uvicorn main:app --host 127.0.0.1 --port 8000
```

In another PowerShell session, configure the API and start it:

```powershell
$env:Ai__BaseUrl = 'http://127.0.0.1:8000'
$env:Ai__InternalApiKey = '<same private shared key>'
dotnet run --project backend/src/IntelliSE.API/IntelliSE.API.csproj
```

The frontend uses the existing API base URL logic and cookie/CSRF client. Run it through the existing frontend host and authenticate before creating a project.

## Current boundary

Approved requirement versions are available through the authenticated version endpoints. The subsequent SRS stage remains a separate existing workflow and is not yet migrated to the server-backed workflow in this phase. Findings are stored with the project and returned alongside generated requirements. The AI service rejects direct unauthenticated `/api/ai/*` calls.
