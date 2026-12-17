# IntelliSE Regression Recovery Report

## Findings

### Dashboard layout

The Dashboard HTML still contains its original top header. The existing shared shell in `app.js` adds the left sidebar, adds the `app-page` body class, and then hides the HTML header through the existing CSS rule. That shell predates the last bug-fix patch. The last patch added a call from project rendering to `IntelliSERoutes.dashboardStats()` before the shell is injected. If the browser loads an older cached `routes.js` without that helper, rendering throws and stops `app.js` before the sidebar setup. The HTML header then remains visible, which matches the reported horizontal layout.

The recovery makes the stats call optional with an in-file calculation fallback. It also catches initial render errors so they cannot prevent shell setup. The CSS and Dashboard markup were not changed during recovery. This is the code-level cause and fix identified from the diff. A browser reproduction was not possible in this environment, so the screenshot itself could not be confirmed.

### Project list failure

The prior request handler grouped the HTTP fetch, DTO mapping, and DOM rendering in one `try` block. A client-side render exception could therefore be reported as an API load failure. The recovery now validates the list response, separates fetch errors from rendering errors, and shows HTTP status and safe API-client messages for 401, 403, and other responses.

The backend project query selects `WorkflowState`, which was introduced by the existing `RequirementsWorkflow` migration. If that migration has not been applied to the connected database, SQL Server would reject the query with a server error. The migration history could not be checked, so this remains a likely database-side cause rather than a verified diagnosis. Project ownership remains enforced by the existing query on both project ID and authenticated user ID.

### Admin users

The Admin frontend shows its empty state only after receiving a successful empty array, or after the administrator’s search and role filters produce no matches. The current filters default to all roles and an empty search. The backend endpoint has no user-excluding filter, maps the stored role enum to `Admin` or `User`, and returns a direct array.

JWT generation stores the role claim as `Admin`, matching `[Authorize(Roles = "Admin")]`. The development launch profiles set `ASPNETCORE_ENVIRONMENT=Development`, which selects `IntelliSE_Development`. The base `appsettings.json` points to a different database named `IntelliSEDb`. Running outside the development launch profile can therefore make the endpoint query a different database and return an empty list. The active environment and actual query result could not be observed here.

## Requests and database observations

No HTTP status or response body was observable because ports 5500, 5211, and 8000 had no listening services. The SQL Server port check also failed. `sqlcmd` could not connect to `localhost`, and SQL LocalDB could not access its instance registry in this sandbox. Consequently, the University Management System record, `Users` count, migration history, and role/status values were not inspected. No database writes were made.

The frontend API client uses `credentials: "include"` and the backend reads its JWT from the HttpOnly `IntelliSE.Auth` cookie. It does not use an `Authorization` header. The current API client reduces HTTP error bodies to safe user-facing messages, so stack traces and internal exception details are not exposed.

## Files changed in recovery

- [app.js](</C:/Users/hossa/Desktop/IntellSE/IntelliSE/frontend/shared/app.js>) now tolerates mismatched cached route helpers, distinguishes request failures from render failures, and displays HTTP status information.
- [REGRESSION_RECOVERY_REPORT.md](</C:/Users/hossa/Desktop/IntellSE/IntelliSE/REGRESSION_RECOVERY_REPORT.md>) records this investigation and its limits.

The earlier project URL, owner validation, safe admin DTO, and Admin authorization changes were retained. The existing uncommitted project and workflow changes were preserved.

## Verification

- API project build succeeded with 0 warnings and 0 errors using an isolated output path.
- Frontend regression suite passed 4 of 4 tests.
- JavaScript syntax checks passed for the changed frontend scripts.
- `git diff --check` passed. Git reported line-ending normalization warnings for existing files.
- Backend regression tests remain unexecuted because restoring their test project fails while resolving the local .NET SDK workload locator components. The full solution build stops at the test project because its assets file is unavailable.
- Real-browser and authenticated API tests were not run because the local services were not listening.

## Remaining verification

The actual database/API cause of the project error and the Admin empty response is unresolved until the API and SQL Server can be reached. After they are available, capture the HTTP status and JSON response for `GET /api/projects` and `GET /api/admin/users`, inspect `__EFMigrationsHistory`, and run read-only counts plus a lookup for the University Management System project in `IntelliSE_Development`. Then verify the layout and navigation in a real browser at desktop and mobile widths.

No commit or push was made.
