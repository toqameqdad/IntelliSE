using IntelliSE.Application.DTOs.Auth;
using IntelliSE.Application.Exceptions;
using IntelliSE.Application.Interfaces;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;
using IntelliSE.Infrastructure.Persistence;
using IntelliSE.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace IntelliSE.API.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    public const string AuthCookieName = "IntelliSE.Auth";
    private readonly IAuthService _authService;
    private readonly IAntiforgery _antiforgery;
    private readonly IntelliSEDbContext _db;
    private readonly IPasswordHasher _passwordHasher;
    private readonly AccountDeletionService _accountDeletion;

    public AuthController(IAuthService authService, IAntiforgery antiforgery, IntelliSEDbContext db, IPasswordHasher passwordHasher, AccountDeletionService accountDeletion)
    {
        _authService = authService;
        _antiforgery = antiforgery;
        _db = db;
        _passwordHasher = passwordHasher;
        _accountDeletion = accountDeletion;
    }

    [HttpGet("csrf")]
    [AllowAnonymous]
    public IActionResult GetCsrfToken()
    {
        Response.Headers.CacheControl = "no-store, no-cache";
        Response.Headers.Pragma = "no-cache";
        var tokens = _antiforgery.GetAndStoreTokens(HttpContext);
        return Ok(new { requestToken = tokens.RequestToken });
    }

    [HttpPost("register")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthUserDto>> Register(
        [FromBody] RegisterRequestDto request,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await _authService.RegisterAsync(request, cancellationToken);
            SetAuthCookie(result.AccessToken, result.ExpiresAt, persistent: false);
            return Ok(result.User);
        }
        catch (DuplicateEmailException)
        {
            return Conflict(new { message = "Email is already registered." });
        }
        catch (InvalidOperationException exception)
        {
            return Conflict(new { message = exception.Message });
        }
        catch (ArgumentException)
        {
            return BadRequest(new { message = "A valid full name is required." });
        }
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthUserDto>> Login(
        [FromBody] LoginRequestDto request,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await _authService.LoginAsync(request, cancellationToken);
            SetAuthCookie(result.AccessToken, result.ExpiresAt, request.RememberMe);
            return Ok(result.User);
        }
        catch (UnauthorizedAccessException)
        {
            return Unauthorized(new { message = "Invalid email or password." });
        }
    }

    [HttpGet("me")]
    [Authorize]
    public ActionResult<AuthUserDto> Me()
    {
        var id = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(id, out var userId))
        {
            return Unauthorized();
        }

        return Ok(new AuthUserDto
        {
            Id = userId,
            FirstName = User.FindFirstValue(ClaimTypes.GivenName) ?? string.Empty,
            LastName = User.FindFirstValue(ClaimTypes.Surname) ?? string.Empty,
            Email = User.FindFirstValue(ClaimTypes.Email) ?? string.Empty,
            Role = User.FindFirstValue(ClaimTypes.Role) ?? string.Empty
        });
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public IActionResult Logout()
    {
        Response.Cookies.Delete(AuthCookieName, CreateCookieOptions());
        return NoContent();
    }

    [HttpDelete("me")]
    [Authorize]
    public async Task<IActionResult> DeleteMyAccount([FromBody] DeleteAccountRequestDto request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return Unauthorized();
        var user = await _db.Users.SingleOrDefaultAsync(x => x.Id == userId, cancellationToken);
        if (user is null) return Unauthorized();
        if (!_passwordHasher.VerifyPassword(user, request.CurrentPassword))
            return Unauthorized(new { message = "The current password is incorrect." });

        var result = await _accountDeletion.DeleteAsync(userId, cancellationToken);
        if (result == AccountDeletionResult.LastAdministrator)
            return Conflict(new { message = "The last administrator account cannot be deleted." });
        if (result != AccountDeletionResult.Deleted) return Unauthorized();
        Response.Cookies.Delete(AuthCookieName, CreateCookieOptions());
        return NoContent();
    }

    private void SetAuthCookie(string token, DateTime expiresAt, bool persistent)
    {
        var options = CreateCookieOptions();
        if (persistent)
        {
            options.Expires = new DateTimeOffset(DateTime.SpecifyKind(expiresAt, DateTimeKind.Utc));
        }

        Response.Cookies.Append(AuthCookieName, token, options);
    }

    private CookieOptions CreateCookieOptions() => new()
    {
        HttpOnly = true,
        Secure = Request.IsHttps,
        SameSite = SameSiteMode.Strict,
        Path = "/"
    };
}
