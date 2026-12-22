using System.Reflection;
using IntelliSE.API.Configuration;
using IntelliSE.API.Controllers;
using IntelliSE.Application.DTOs.Auth;
using IntelliSE.Application.Interfaces;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ViewFeatures;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using IntelliSE.Infrastructure.Persistence;
using IntelliSE.Infrastructure.Services;
using IntelliSE.Infrastructure.Security;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace IntelliSE.API.Tests;

public sealed class AuthenticationSecurityTests
{
    [Fact]
    public async Task Antiforgery_rejects_a_missing_request_token_and_accepts_a_valid_pair()
    {
        using var services = new ServiceCollection()
            .AddLogging()
            .AddDataProtection().UseEphemeralDataProtectionProvider().Services
            .AddAntiforgery(options =>
            {
                options.HeaderName = "X-CSRF-TOKEN";
                options.Cookie.Name = "IntelliSE.Csrf";
                options.Cookie.HttpOnly = true;
                options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
                options.Cookie.SameSite = SameSiteMode.Strict;
            })
            .BuildServiceProvider();
        var antiforgery = services.GetRequiredService<IAntiforgery>();

        var missingTokenContext = CreateContext(services);
        var tokens = antiforgery.GetAndStoreTokens(missingTokenContext);
        missingTokenContext.Request.Headers.Cookie = $"IntelliSE.Csrf={tokens.CookieToken}";
        await Assert.ThrowsAsync<AntiforgeryValidationException>(() =>
            antiforgery.ValidateRequestAsync(missingTokenContext));

        var validContext = CreateContext(services);
        validContext.Request.Headers.Cookie = $"IntelliSE.Csrf={tokens.CookieToken}";
        validContext.Request.Headers["X-CSRF-TOKEN"] = tokens.RequestToken;
        await antiforgery.ValidateRequestAsync(validContext);

        Assert.False(string.IsNullOrWhiteSpace(tokens.RequestToken));
        Assert.Contains("httponly", missingTokenContext.Response.Headers.SetCookie.ToString(), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", missingTokenContext.Response.Headers.SetCookie.ToString(), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("secure", missingTokenContext.Response.Headers.SetCookie.ToString(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Swagger_interceptor_is_registered_with_safe_method_and_csrf_handling()
    {
        var script = SwaggerCsrfInterceptor.Script;

        Assert.Contains("SwaggerCsrfInterceptor.Configure(options)", ReadRepositorySource("backend/src/IntelliSE.API/Program.cs"));
        Assert.Contains("options.UseRequestInterceptor(Script)", ReadRepositorySource("backend/src/IntelliSE.API/Configuration/SwaggerCsrfInterceptor.cs"));
        Assert.Contains("[\"GET\", \"HEAD\", \"OPTIONS\"]", script);
        Assert.Contains("/api/auth/csrf", script);
        Assert.Contains("X-CSRF-TOKEN", script);
        Assert.Contains("credentials: \"include\"", script);
        Assert.Contains("return fetch(new URL(\"/api/auth/csrf\"", script);
        Assert.Contains(".then(csrfResponse =>", script);
        Assert.DoesNotContain("await", script);
        Assert.Contains("target.origin !== window.location.origin", script);
        Assert.DoesNotContain("console.log", script);
        Assert.Contains("options.Filters.Add(new AutoValidateAntiforgeryTokenAttribute())", ReadRepositorySource("backend/src/IntelliSE.API/Program.cs"));
    }

    [Fact]
    public void Csrf_endpoint_returns_a_request_token_with_no_cache_headers()
    {
        var antiforgery = new Mock<IAntiforgery>(MockBehavior.Strict);
        antiforgery.Setup(service => service.GetAndStoreTokens(It.IsAny<HttpContext>()))
            .Returns(new AntiforgeryTokenSet("request-token", "cookie-token", "__RequestVerificationToken", "X-CSRF-TOKEN"));
        var controller = CreateController(Mock.Of<IAuthService>(), antiforgery.Object);

        var result = controller.GetCsrfToken();

        var response = Assert.IsType<OkObjectResult>(result);
        Assert.Equal("request-token", response.Value!.GetType().GetProperty("requestToken")!.GetValue(response.Value));
        Assert.Contains("no-store", controller.Response.Headers.CacheControl.ToString());
        Assert.Contains("no-cache", controller.Response.Headers.CacheControl.ToString());
    }

    [Fact]
    public async Task Successful_login_sets_an_httponly_auth_cookie_and_returns_user_data()
    {
        var authService = new Mock<IAuthService>(MockBehavior.Strict);
        authService.Setup(service => service.LoginAsync(It.IsAny<LoginRequestDto>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new LoginResponseDto
            {
                AccessToken = "test-jwt-value",
                ExpiresAt = DateTime.UtcNow.AddMinutes(15),
                User = new AuthUserDto { Id = 8, Email = "user@example.test", Role = "User" }
            });
        var controller = CreateController(authService.Object);

        var result = await controller.Login(new LoginRequestDto { Email = "user@example.test", Password = "valid-test-password" }, CancellationToken.None);

        var response = Assert.IsType<OkObjectResult>(result.Result);
        Assert.Equal("user@example.test", Assert.IsType<AuthUserDto>(response.Value).Email);
        var cookie = Assert.Single(controller.Response.Headers.SetCookie.ToArray());
        Assert.Contains(AuthController.AuthCookieName + "=", cookie);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("test-jwt-value", System.Text.Json.JsonSerializer.Serialize(response.Value));
    }

    [Fact]
    public async Task Invalid_credentials_return_401_without_echoing_credentials()
    {
        var authService = new Mock<IAuthService>(MockBehavior.Strict);
        authService.Setup(service => service.LoginAsync(It.IsAny<LoginRequestDto>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new UnauthorizedAccessException("Invalid email or password."));
        var controller = CreateController(authService.Object);

        var result = await controller.Login(new LoginRequestDto { Email = "invalid@example.test", Password = "invalid-password" }, CancellationToken.None);

        var response = Assert.IsType<UnauthorizedObjectResult>(result.Result);
        Assert.DoesNotContain("invalid-password", System.Text.Json.JsonSerializer.Serialize(response.Value));
        Assert.DoesNotContain("test-jwt", System.Text.Json.JsonSerializer.Serialize(response.Value));
    }

    [Fact]
    public void Authentication_and_admin_endpoints_keep_authorization_without_application_rate_limiting()
    {
        var controllerType = typeof(AuthController);
        var login = controllerType.GetMethod(nameof(AuthController.Login))!;
        var register = controllerType.GetMethod(nameof(AuthController.Register))!;
        var me = controllerType.GetMethod(nameof(AuthController.Me))!;
        var csrf = controllerType.GetMethod(nameof(AuthController.GetCsrfToken))!;
        var program = ReadRepositorySource("backend/src/IntelliSE.API/Program.cs");

        Assert.DoesNotContain("AddRateLimiter", program);
        Assert.DoesNotContain("UseRateLimiter", program);
        Assert.DoesNotContain("EnableRateLimiting", program);
        Assert.DoesNotContain("RequireRateLimiting", program);
        Assert.DoesNotContain("EnableRateLimitingAttribute", ReadRepositorySource("backend/src/IntelliSE.API/Controllers/AuthController.cs"));
        Assert.DoesNotContain("EnableRateLimitingAttribute", ReadRepositorySource("backend/src/IntelliSE.API/Controllers/RequirementsController.cs"));
        Assert.NotNull(me.GetCustomAttribute<AuthorizeAttribute>());
        Assert.NotNull(csrf.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.Equal("Admin", typeof(AdminUsersController).GetCustomAttribute<AuthorizeAttribute>()?.Roles);
    }

    [Fact]
    public void Account_deletion_routes_require_the_expected_authorization_and_share_transactional_service()
    {
        var selfDelete = typeof(AuthController).GetMethod(nameof(AuthController.DeleteMyAccount))!;
        var adminDelete = typeof(AdminUsersController).GetMethod(nameof(AdminUsersController.DeleteUser))!;
        var deletionService = ReadRepositorySource("backend/src/IntelliSE.Infrastructure/Services/AccountDeletionService.cs");

        Assert.NotNull(selfDelete.GetCustomAttribute<HttpDeleteAttribute>());
        Assert.NotNull(selfDelete.GetCustomAttribute<AuthorizeAttribute>());
        Assert.Equal("{id:int}", adminDelete.GetCustomAttribute<HttpDeleteAttribute>()?.Template);
        Assert.Equal("Admin", typeof(AdminUsersController).GetCustomAttribute<AuthorizeAttribute>()?.Roles);
        Assert.Contains("IsolationLevel.Serializable", deletionService);
        Assert.Contains("LastAdministrator", deletionService);
        Assert.Contains("db.Projects.RemoveRange(projects)", deletionService);
    }

    [Fact]
    public void Repeated_auth_requests_have_no_application_rate_limit_that_can_return_429()
    {
        var program = ReadRepositorySource("backend/src/IntelliSE.API/Program.cs");
        var authController = ReadRepositorySource("backend/src/IntelliSE.API/Controllers/AuthController.cs");
        var requirementsController = ReadRepositorySource("backend/src/IntelliSE.API/Controllers/RequirementsController.cs");

        Assert.DoesNotContain("Status429TooManyRequests", program);
        Assert.DoesNotContain("RateLimitPartition", program);
        Assert.DoesNotContain("FixedWindowRateLimiter", program);
        Assert.DoesNotContain("EnableRateLimiting", authController);
        Assert.DoesNotContain("EnableRateLimiting", requirementsController);
    }

    private static DefaultHttpContext CreateContext(IServiceProvider services)
    {
        var context = new DefaultHttpContext { RequestServices = services };
        context.Request.Scheme = "https";
        context.Request.Host = new HostString("localhost");
        return context;
    }

    private static AuthController CreateController(IAuthService service, IAntiforgery? suppliedAntiforgery = null)
    {
        var antiforgery = suppliedAntiforgery ?? new Mock<IAntiforgery>().Object;
        var context = new DefaultHttpContext();
        context.Request.Scheme = "https";
        context.Request.Host = new HostString("localhost");
        var db = new IntelliSEDbContext(new DbContextOptionsBuilder<IntelliSEDbContext>()
            .UseSqlServer("Server=localhost;Database=IntelliSETests;Trusted_Connection=True;TrustServerCertificate=True")
            .Options);
        var controller = new AuthController(service, antiforgery, db, new PasswordHasherService(), new AccountDeletionService(db))
        {
            ControllerContext = new ControllerContext { HttpContext = context }
        };
        return controller;
    }

    private static string ReadRepositorySource(string relativePath)
    {
        var root = typeof(AuthenticationSecurityTests).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(x => x.Key == "RepositoryRoot")?.Value;
        if (!string.IsNullOrWhiteSpace(root) && File.Exists(Path.Combine(root, relativePath)))
        {
            return File.ReadAllText(Path.Combine(root, relativePath));
        }

        var current = new DirectoryInfo(AppContext.BaseDirectory);
        while (current is not null && !File.Exists(Path.Combine(current.FullName, relativePath)))
        {
            current = current.Parent;
        }

        var working = new DirectoryInfo(Directory.GetCurrentDirectory());
        while (current is null && working is not null && !File.Exists(Path.Combine(working.FullName, relativePath)))
        {
            working = working.Parent;
        }

        if (current is null && working is not null)
        {
            return File.ReadAllText(Path.Combine(working.FullName, relativePath));
        }

        if (current is null)
        {
            throw new DirectoryNotFoundException("Could not locate the repository Program.cs file.");
        }

        return File.ReadAllText(Path.Combine(current.FullName, relativePath));
    }
}
