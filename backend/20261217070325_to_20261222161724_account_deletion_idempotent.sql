-- Applies 20261222161724_AccountDeletionApprovalReferences after
-- 20261217070325_AddSrsPersistence. Existing approval IDs are retained.
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.__EFMigrationsHistory', N'U') IS NULL
    THROW 51000, N'EF migration history is missing. Stop and verify the database baseline.', 1;

BEGIN TRANSACTION;

DECLARE @lockResult int;
EXEC @lockResult = sys.sp_getapplock
    @Resource = N'__EFMigrationsLock',
    @LockMode = N'Exclusive',
    @LockOwner = N'Transaction',
    @LockTimeout = 60000;
IF @lockResult < 0
    THROW 51001, N'Could not acquire the EF migration lock.', 1;

DECLARE @currentMigration nvarchar(150) = N'20261222161724_AccountDeletionApprovalReferences';
DECLARE @previousMigration nvarchar(150) = N'20261217070325_AddSrsPersistence';

IF EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = @currentMigration)
BEGIN
    IF COL_LENGTH(N'dbo.SrsVersions', N'ApprovedByUserId') IS NULL
       OR COL_LENGTH(N'dbo.RequirementVersions', N'ApprovedByUserId') IS NULL
       OR EXISTS (
            SELECT 1
            FROM sys.columns c
            WHERE c.object_id IN (OBJECT_ID(N'dbo.SrsVersions'), OBJECT_ID(N'dbo.RequirementVersions'))
              AND c.name = N'ApprovedByUserId'
              AND c.is_nullable = 0
       )
        THROW 51002, N'Migration history says the account-deletion migration ran, but the approval columns are not nullable.', 1;
END
ELSE
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = @previousMigration)
        THROW 51003, N'The immediately preceding AddSrsPersistence migration is not recorded. Stop and verify the database baseline.', 1;

    IF EXISTS (
        SELECT 1 FROM dbo.__EFMigrationsHistory
        WHERE MigrationId > @currentMigration
    )
        THROW 51004, N'A later EF migration is already recorded. Apply this migration through the current schema process.', 1;

    IF COL_LENGTH(N'dbo.SrsVersions', N'ApprovedByUserId') IS NULL
       OR COL_LENGTH(N'dbo.RequirementVersions', N'ApprovedByUserId') IS NULL
        THROW 51005, N'An expected approval-reference column is missing. Stop and inspect the schema.', 1;

    IF EXISTS (
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID(N'dbo.SrsVersions')
          AND name = N'ApprovedByUserId' AND is_nullable = 0
    )
        ALTER TABLE dbo.SrsVersions ALTER COLUMN ApprovedByUserId int NULL;

    IF EXISTS (
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID(N'dbo.RequirementVersions')
          AND name = N'ApprovedByUserId' AND is_nullable = 0
    )
        ALTER TABLE dbo.RequirementVersions ALTER COLUMN ApprovedByUserId int NULL;

    INSERT INTO dbo.__EFMigrationsHistory (MigrationId, ProductVersion)
    VALUES (@currentMigration, N'10.0.16');
END;

COMMIT TRANSACTION;
GO
