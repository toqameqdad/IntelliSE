
using IntelliSE.Application.DTOs.Auth;
using IntelliSE.Application.Interfaces;
using IntelliSE.Domain.Entities;
using IntelliSE.Domain.Enums;

namespace IntelliSE.Application.Services;

public class AuthService : IAuthService
{
    private readonly IUserRepository _userRepository;
    private readonly IPasswordHasher _passwordHasher;
    private readonly IJwtTokenGenerator _jwtTokenGenerator;

    public AuthService(IUserRepository userRepository, IPasswordHasher passwordHasher, IJwtTokenGenerator jwtTokenGenerator)
    {
        _userRepository = userRepository;
        _passwordHasher = passwordHasher;
        _jwtTokenGenerator = jwtTokenGenerator;
    }

    public async Task<LoginResponseDto> RegisterAsync(RegisterRequestDto request,CancellationToken cancellationToken = default)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var fullName = request.FullName.Trim();
        var nameParts = fullName.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries);

        if (nameParts.Length == 0)
        {
            throw new ArgumentException("Full name is required.", nameof(request));
        }

        var existingUser = await _userRepository.GetByEmailAsync(normalizedEmail,cancellationToken);

        if (existingUser is not null)
        {
            throw new InvalidOperationException("Email is already registered.");
        }

        var user = new User
        {
            FirstName = nameParts[0],
            LastName = nameParts.Length > 1 ? nameParts[1].Trim() : string.Empty,
            Email = normalizedEmail,
            Role = UserRole.RegisteredUser,
            IsActive = true,
            CreatedAtUtc = DateTime.UtcNow
        };

        user.PasswordHash = _passwordHasher.HashPassword(user,request.Password);

        await _userRepository.AddAsync(user, cancellationToken);
        await _userRepository.SaveChangesAsync(cancellationToken);

        var generatedToken = _jwtTokenGenerator.GenerateToken(user);

        return new LoginResponseDto
        {
            AccessToken = generatedToken.AccessToken,
            ExpiresAt = generatedToken.ExpiresAt,
            User = MapUser(user)
        };
    }

    public async Task<LoginResponseDto> LoginAsync(LoginRequestDto request,CancellationToken cancellationToken = default)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        var user = await _userRepository.GetByEmailAsync(
            normalizedEmail,
            cancellationToken);

        if (user is null ||!_passwordHasher.VerifyPassword(user, request.Password))
        {
            throw new UnauthorizedAccessException("Invalid email or password.");
        }

        if (!user.IsActive)
        {
            throw new UnauthorizedAccessException("Invalid email or password.");
        }

        var generatedToken = _jwtTokenGenerator.GenerateToken(user);

        return new LoginResponseDto
        {
            AccessToken = generatedToken.AccessToken,
            ExpiresAt = generatedToken.ExpiresAt,
            User = MapUser(user)
        };
    }

    private static AuthUserDto MapUser(User user)
    {
        return new AuthUserDto
        {
            Id = user.Id,
            FirstName = user.FirstName,
            LastName = user.LastName,
            Email = user.Email,
            Role = user.Role.ToString()
        };
    }
}
