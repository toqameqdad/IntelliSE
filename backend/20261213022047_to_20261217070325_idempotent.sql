SET XACT_ABORT ON;

IF DB_NAME() <> N'db87358'
    THROW 51000, N'This script is intended only for database db87358. Stop and verify the selected database.', 1;

IF OBJECT_ID(N'dbo.__EFMigrationsHistory', N'U') IS NULL
    THROW 51001, N'EF migration history table is missing. Stop and inspect the database baseline.', 1;

EXEC sys.sp_executesql N'
IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = N''20261122010015_InitialCreate'')
   OR NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = N''20261122022053_AddSystemAdminSeed'')
   OR NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = N''20261213022047_RotateSystemAdminPasswordHash'')
    THROW 51002, N''Expected baseline migrations are missing from db87358. Stop and inspect the database baseline.'', 1;
';

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    ALTER TABLE [Projects] ADD [WorkflowState] nvarchar(40) NOT NULL DEFAULT N'RequirementsDraft';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    ALTER TABLE [Projects] ADD [AnalysisFindingsJson] nvarchar(max) NOT NULL DEFAULT N'{}';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    ALTER TABLE [Requirements] ADD [RequirementCode] nvarchar(32) NOT NULL DEFAULT N'';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    ALTER TABLE [Requirements] ADD [Source] nvarchar(1000) NOT NULL DEFAULT N'User';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    ALTER TABLE [Requirements] ADD [Status] nvarchar(32) NOT NULL DEFAULT N'Draft';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    EXEC sys.sp_executesql N'
        WITH Ranked AS (
            SELECT Id, ProjectId, Type,
                ROW_NUMBER() OVER (PARTITION BY ProjectId, Type ORDER BY Id) AS RowNumber
            FROM Requirements
        )
        UPDATE r
        SET RequirementCode = CASE WHEN r.Type = 1 THEN ''FR-'' ELSE ''NFR-'' END
            + CASE WHEN Ranked.RowNumber < 1000
                THEN RIGHT(''000'' + CAST(Ranked.RowNumber AS varchar(10)), 3)
                ELSE CAST(Ranked.RowNumber AS varchar(10))
              END
        FROM Requirements AS r
        INNER JOIN Ranked ON Ranked.Id = r.Id;
    ';

    EXEC sys.sp_executesql N'
        IF EXISTS (
            SELECT 1
            FROM Requirements
            GROUP BY ProjectId, RequirementCode
            HAVING COUNT_BIG(*) > 1
        )
            THROW 51003, N''RequirementCode backfill produced duplicate codes within a project. The unique index was not created.'', 1;
    ';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    DROP INDEX [IX_Requirements_ProjectId] ON [Requirements];
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Requirements_ProjectId_RequirementCode] ON [Requirements] ([ProjectId], [RequirementCode]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    CREATE TABLE [ClarificationRounds] (
        [Id] int NOT NULL IDENTITY,
        [ProjectId] int NOT NULL,
        [RoundNumber] int NOT NULL,
        [Status] nvarchar(32) NOT NULL,
        [CreatedAtUtc] datetime2 NOT NULL,
        [CompletedAtUtc] datetime2 NULL,
        CONSTRAINT [PK_ClarificationRounds] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ClarificationRounds_Projects_ProjectId] FOREIGN KEY ([ProjectId]) REFERENCES [Projects] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    CREATE UNIQUE INDEX [IX_ClarificationRounds_ProjectId_RoundNumber] ON [ClarificationRounds] ([ProjectId], [RoundNumber]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    CREATE TABLE [RequirementVersions] (
        [Id] int NOT NULL IDENTITY,
        [ProjectId] int NOT NULL,
        [VersionNumber] int NOT NULL,
        [SnapshotJson] nvarchar(max) NOT NULL,
        [ApprovedByUserId] int NOT NULL,
        [ApprovedAtUtc] datetime2 NOT NULL,
        CONSTRAINT [PK_RequirementVersions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_RequirementVersions_Projects_ProjectId] FOREIGN KEY ([ProjectId]) REFERENCES [Projects] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_RequirementVersions_Users_ApprovedByUserId] FOREIGN KEY ([ApprovedByUserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    CREATE UNIQUE INDEX [IX_RequirementVersions_ProjectId_VersionNumber] ON [RequirementVersions] ([ProjectId], [VersionNumber]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    CREATE INDEX [IX_RequirementVersions_ApprovedByUserId] ON [RequirementVersions] ([ApprovedByUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    CREATE TABLE [ClarificationQuestions] (
        [Id] int NOT NULL IDENTITY,
        [ClarificationRoundId] int NOT NULL,
        [Question] nvarchar(2000) NOT NULL,
        [Reason] nvarchar(2000) NOT NULL,
        [RelatedArea] nvarchar(64) NOT NULL,
        [Answer] nvarchar(4000) NULL,
        [CreatedAtUtc] datetime2 NOT NULL,
        [AnsweredAtUtc] datetime2 NULL,
        CONSTRAINT [PK_ClarificationQuestions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ClarificationQuestions_ClarificationRounds_ClarificationRoundId] FOREIGN KEY ([ClarificationRoundId]) REFERENCES [ClarificationRounds] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    CREATE INDEX [IX_ClarificationQuestions_ClarificationRoundId] ON [ClarificationQuestions] ([ClarificationRoundId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261216004924_RequirementsWorkflow'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261216004924_RequirementsWorkflow', N'10.0.16');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261217070325_AddSrsPersistence'
)
BEGIN
    CREATE TABLE [SrsDocuments] (
        [Id] int NOT NULL IDENTITY,
        [ProjectId] int NOT NULL,
        [DraftContent] nvarchar(max) NOT NULL,
        [RequirementsVersionNumber] int NOT NULL,
        [CreatedAtUtc] datetime2 NOT NULL,
        [UpdatedAtUtc] datetime2 NOT NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_SrsDocuments] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_SrsDocuments_Projects_ProjectId] FOREIGN KEY ([ProjectId]) REFERENCES [Projects] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261217070325_AddSrsPersistence'
)
BEGIN
    CREATE TABLE [SrsVersions] (
        [Id] int NOT NULL IDENTITY,
        [SrsDocumentId] int NOT NULL,
        [VersionNumber] int NOT NULL,
        [RequirementsVersionNumber] int NOT NULL,
        [Content] nvarchar(max) NOT NULL,
        [ApprovedByUserId] int NOT NULL,
        [ApprovedAtUtc] datetime2 NOT NULL,
        CONSTRAINT [PK_SrsVersions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_SrsVersions_SrsDocuments_SrsDocumentId] FOREIGN KEY ([SrsDocumentId]) REFERENCES [SrsDocuments] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_SrsVersions_Users_ApprovedByUserId] FOREIGN KEY ([ApprovedByUserId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261217070325_AddSrsPersistence'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SrsDocuments_ProjectId] ON [SrsDocuments] ([ProjectId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261217070325_AddSrsPersistence'
)
BEGIN
    CREATE INDEX [IX_SrsVersions_ApprovedByUserId] ON [SrsVersions] ([ApprovedByUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261217070325_AddSrsPersistence'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SrsVersions_SrsDocumentId_VersionNumber] ON [SrsVersions] ([SrsDocumentId], [VersionNumber]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261217070325_AddSrsPersistence'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261217070325_AddSrsPersistence', N'10.0.16');
END;

COMMIT;
GO
