using IntelliSE.Application.DTOs.Admin;
using IntelliSE.Domain.Enums;
using IntelliSE.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using IntelliSE.Infrastructure.Services;

namespace IntelliSE.API.Controllers;

[ApiController]
[Route("api/admin/users")]
[Authorize(Roles = "Admin")]
public sealed class AdminUsersController : ControllerBase
{
    private readonly IntelliSEDbContext _dbContext;
    private readonly AccountDeletionService _accountDeletion;

    public AdminUsersController(IntelliSEDbContext dbContext, AccountDeletionService accountDeletion)
    {
        _dbContext = dbContext;
        _accountDeletion = accountDeletion;
    }

    [HttpGet]
    public async Task<ActionResult<List<AdminUserResponseDto>>> GetUsers(
        CancellationToken cancellationToken)
    {
        var users = await _dbContext.Users
            .AsNoTracking()
            .OrderBy(user => user.Id)
            .Select(user => new AdminUserResponseDto
            {
                Id = user.Id,
                FullName = user.FirstName + " " + user.LastName,
                Email = user.Email,
                Role = user.Role == UserRole.Admin ? "Admin" : "User",
                Status = user.IsActive ? "Active" : "Inactive",
                ProjectCount = user.Projects.Count(),
                CreatedAtUtc = user.CreatedAtUtc
            })
            .ToListAsync(cancellationToken);

        return Ok(users);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<AdminUserResponseDto>> GetUser(
        int id,
        CancellationToken cancellationToken)
    {
        if (id < 1) return NotFound();

        var user = await _dbContext.Users
            .AsNoTracking()
            .Where(user => user.Id == id)
            .Select(user => new AdminUserResponseDto
            {
                Id = user.Id,
                FullName = user.FirstName + " " + user.LastName,
                Email = user.Email,
                Role = user.Role == UserRole.Admin ? "Admin" : "User",
                Status = user.IsActive ? "Active" : "Inactive",
                ProjectCount = user.Projects.Count(),
                CreatedAtUtc = user.CreatedAtUtc
            })
            .SingleOrDefaultAsync(cancellationToken);

        return user is null ? NotFound() : Ok(user);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteUser(int id, CancellationToken cancellationToken)
    {
        if (id < 1) return NotFound();
        if (int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var currentUserId) && currentUserId == id)
            return Conflict(new { message = "Use account settings to delete your own account." });

        var result = await _accountDeletion.DeleteAsync(id, cancellationToken);
        return result switch
        {
            AccountDeletionResult.Deleted => NoContent(),
            AccountDeletionResult.NotFound => NotFound(),
            _ => Conflict(new { message = "The last administrator account cannot be deleted." })
        };
    }
}
