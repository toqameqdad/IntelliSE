using System.ComponentModel.DataAnnotations;

namespace IntelliSE.Application.DTOs.Auth;

public sealed class DeleteAccountRequestDto
{
    [Required]
    public string CurrentPassword { get; set; } = string.Empty;
}
