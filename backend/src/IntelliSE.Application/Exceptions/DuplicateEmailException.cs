namespace IntelliSE.Application.Exceptions;

public sealed class DuplicateEmailException : Exception
{
    public DuplicateEmailException() : base("Email is already registered.")
    {
    }
}
