
using System.ComponentModel.DataAnnotations;

namespace IntelliSE.Application.DTOs.Projects;

public class CreateProjectRequestDto
{
    [Required]
    [MaxLength(200)]
    [MinLength(2)]
    public string Name { get; set; } = string.Empty;

    [Required]
    [StringLength(10000, MinimumLength = 20)]
    public string Description { get; set; } = string.Empty;
}
