using System.Reflection;
using System.Text.Json;
using IntelliSE.API.Controllers;
using IntelliSE.Application.DTOs.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace IntelliSE.API.Tests;

public sealed class AdminUsersSecurityTests
{
    [Fact]
    public void Users_endpoint_requires_the_admin_role()
    {
        var authorization = typeof(AdminUsersController)
            .GetCustomAttribute<AuthorizeAttribute>();
        var action = typeof(AdminUsersController).GetMethod(nameof(AdminUsersController.GetUsers));
        var detailsAction = typeof(AdminUsersController).GetMethod(nameof(AdminUsersController.GetUser));

        Assert.Equal("Admin", authorization?.Roles);
        Assert.NotNull(action);
        Assert.Null(action!.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.NotNull(detailsAction);
        Assert.Null(detailsAction!.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.Equal("{id:int}", detailsAction.GetCustomAttribute<HttpGetAttribute>()?.Template);
        Assert.Equal("api/admin/users", typeof(AdminUsersController)
            .GetCustomAttribute<RouteAttribute>()?.Template);
    }

    [Fact]
    public void Admin_user_response_serializes_only_public_dashboard_fields()
    {
        var payload = JsonSerializer.Serialize(new AdminUserResponseDto
        {
            Id = 3,
            FullName = "Example User",
            Email = "example@example.test",
            Role = "User",
            Status = "Active",
            ProjectCount = 1,
            CreatedAtUtc = DateTime.UnixEpoch
        });

        Assert.Contains("Example User", payload);
        Assert.Contains("projectCount", payload, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("password", payload, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("token", payload, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("secret", payload, StringComparison.OrdinalIgnoreCase);
    }
}
