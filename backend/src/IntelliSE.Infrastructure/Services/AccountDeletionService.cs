using System.Data;
using IntelliSE.Domain.Enums;
using IntelliSE.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace IntelliSE.Infrastructure.Services;

public enum AccountDeletionResult { Deleted, NotFound, LastAdministrator }

public sealed class AccountDeletionService(IntelliSEDbContext db)
{
    public async Task<AccountDeletionResult> DeleteAsync(int userId, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        // Serialize deletion decisions across app instances so two administrators cannot
        // both observe each other as the remaining administrator before either delete commits.
        await db.Database.ExecuteSqlRawAsync(
            "DECLARE @result int; EXEC @result = sys.sp_getapplock @Resource = {0}, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 60000; IF @result < 0 THROW 51020, 'Could not acquire the account deletion lock.', 1;",
            ["IntelliSE.AccountDeletion"] ,
            cancellationToken);
        var user = await db.Users.SingleOrDefaultAsync(x => x.Id == userId, cancellationToken);
        if (user is null) return AccountDeletionResult.NotFound;

        if (user.Role == UserRole.Admin &&
            !await db.Users.AnyAsync(x => x.Id != userId && x.Role == UserRole.Admin, cancellationToken))
            return AccountDeletionResult.LastAdministrator;

        // Approval history on projects owned by other accounts is retained with an empty approver reference.
        await db.RequirementVersions.Where(x => x.ApprovedByUserId == userId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.ApprovedByUserId, (int?)null), cancellationToken);
        await db.SrsVersions.Where(x => x.ApprovedByUserId == userId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.ApprovedByUserId, (int?)null), cancellationToken);

        var projects = await db.Projects.Where(x => x.UserId == userId).ToListAsync(cancellationToken);
        db.Projects.RemoveRange(projects);
        await db.SaveChangesAsync(cancellationToken);
        db.Users.Remove(user);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return AccountDeletionResult.Deleted;
    }
}
