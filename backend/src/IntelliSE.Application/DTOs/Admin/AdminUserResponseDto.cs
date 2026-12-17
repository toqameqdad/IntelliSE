namespace IntelliSE.Application.DTOs.Admin;

public sealed class AdminUserResponseDto
{
    public int Id { get; init; }
    public string FullName { get; init; } = string.Empty;
    public string Email { get; init; } = string.Empty;
    public string Role { get; init; } = string.Empty;
    public string Status { get; init; } = string.Empty;
    public int ProjectCount { get; init; }
    public DateTime CreatedAtUtc { get; init; }
}
