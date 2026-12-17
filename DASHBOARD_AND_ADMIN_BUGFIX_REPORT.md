# Dashboard and Admin Bug Fix Report

## Root causes

### Project View navigation

Project cards were populated from `GET /api/projects`, but that fetch ran only on the Dashboard. `viewProject()` saved the selected record and navigated to Requirements Analysis (or Workspace for a locally completed project). On the destination, the synchronous project guard searched the in-memory `projects` list before any authenticated project fetch had occurred. The lookup returned no result and sent the browser back to Dashboard. The page also had no project ID in its URL, so a refresh depended entirely on browser storage.

The route now carries `projectId`. Workflow pages wait for an authenticated `GET /api/projects/{id}` response, replace the cached selection with the API DTO, and initialize their page scripts only after that ownership check. Project IDs are validated before navigation or retrieval. Missing, deleted, invalid, or unauthorized projects show an error state. Direct links and refreshes use the same API check. Edit now loads its target from the API when the in-memory collection is unavailable.

### Admin users

The Admin Dashboard loaded `localStorage.users`; the application’s registered accounts are stored in SQL Server, and the backend had no admin users endpoint. This meant a real administrator could see an empty or stale table regardless of database records.

`GET /api/admin/users` now queries `Users` with EF Core and returns a safe projection: ID, full name, email, role, active status, project count, and creation time. The endpoint requires the authenticated `Admin` role. Password hashes, tokens, and other internal user properties are not part of the response DTO. The frontend consumes the endpoint’s direct array response and handles loading, empty, 401, and 403/error states.

### Dashboard statistics

Project metrics and the journey message were computed synchronously before the asynchronous project API request completed. The cards later showed the API data while overview metrics and the journey message kept their initial values. The overview and journey now derive from one helper and are refreshed whenever the owned project list is rendered. If the API request fails, counts show as unavailable and the journey reports the load error instead of claiming there are no projects.

## Files changed

- Navigation, API-backed project context, edit fallback, and dashboard overview: `frontend/shared/app.js`, `frontend/shared/utils/routes.js`.
- Project-context startup ordering on workflow pages: `frontend/pages/requirements/requirements-analysis.js`, `frontend/pages/srs/srs.js`, `frontend/pages/diagrams/diagrams.js`, `frontend/pages/methodology/methodology.js`, `frontend/pages/sdlc/sdlc.js`, and `frontend/pages/workspace/workspace.js`.
- Admin user loading and states: `frontend/pages/admin/admin-dashboard.html`, `frontend/pages/admin/admin-dashboard.js`.
- New endpoint and response projection: `backend/src/IntelliSE.API/Controllers/AdminUsersController.cs`, `backend/src/IntelliSE.Application/DTOs/Admin/AdminUserResponseDto.cs`.
- Regression tests: `frontend/tests/dashboard-admin.test.js`, `backend/tests/IntelliSE.API.Tests/` and the backend solution file.

These changes were made alongside pre-existing uncommitted work in the workspace; that work was retained.

## API and security checks

- Project routes use `GET /api/projects/{id}`. Existing `[Authorize]` protection and the project service/repository’s `(projectId, authenticatedUserId)` lookup enforce ownership; an inaccessible project is returned as not found.
- Admin users use the single new `GET /api/admin/users` endpoint. It requires role `Admin`; the frontend’s role check is only for presentation and does not authorize the request.
- The admin query uses `AsNoTracking()` and projects only dashboard fields. It does not retrieve password hashes for serialization.
- No credentials or user records were modified.

## Tests and verification

- Frontend regression tests: `node --test frontend/tests/dashboard-admin.test.js` — **4 passed**. Covers project ID routes, invalid IDs and API retrieval failure, dashboard metric/journey consistency, rendering the API users response without rendering a sensitive field, and empty results.
- JavaScript syntax checks for all changed frontend scripts — **passed**.
- `git diff --check` — **passed** (Git printed existing line-ending normalization warnings).
- ASP.NET Core API project build — **passed**, 0 warnings and 0 errors, using an isolated output path because a separate process held the normal output DLLs.
- Backend regression tests were added for admin-role authorization metadata, safe DTO serialization, and project ownership scoping. They could not be executed here: the test project has no restored assets, and `dotnet restore` exits unsuccessfully in this environment while resolving missing .NET SDK workload locator components (`MSB4276`). A full solution build consequently stops at that test project; the Domain, Application, Infrastructure, and API projects compiled before that stop.

## Live verification and remaining limits

The local frontend, API, and AI service ports were not listening during this run. SQL Server at `localhost` was also unreachable, so actual `Users` rows, role/status values, and database query results could not be inspected. No real-browser test or live administrator/normal-user request was performed. Start the local services and SQL Server, restore the backend test project in a working .NET SDK environment, then verify the admin and project flows with real accounts.

No unrelated feature work was started. No commit or push was made.
