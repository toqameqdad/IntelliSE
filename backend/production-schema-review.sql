/*
  Review-only SQL Server script for the two post-20261213022047 schema migrations.
  Intended baseline: InitialCreate, AddSystemAdminSeed, and
  RotateSystemAdminPasswordHash are already recorded in __EFMigrationsHistory.
  Inspect that history and the live schema before considering execution.
  This script makes no user/account changes and contains no credentials.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.__EFMigrationsHistory', N'U') IS NULL
    THROW 51000, 'EF migration history table is missing. Stop and inspect the database baseline.', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = N'20261122010015_InitialCreate')
   OR NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = N'20261122022053_AddSystemAdminSeed')
   OR NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = N'20261213022047_RotateSystemAdminPasswordHash')
    THROW 51005, 'Expected baseline migration history is not present. Stop and inspect the database baseline.', 1;

IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = N'20261216004924_RequirementsWorkflow')
BEGIN
    IF OBJECT_ID(N'dbo.Projects', N'U') IS NULL OR OBJECT_ID(N'dbo.Requirements', N'U') IS NULL OR OBJECT_ID(N'dbo.Users', N'U') IS NULL
        THROW 51001, 'Expected baseline tables are missing. Stop and inspect the database baseline.', 1;

    IF COL_LENGTH(N'dbo.Projects', N'WorkflowState') IS NULL
        ALTER TABLE dbo.Projects ADD WorkflowState nvarchar(40) NOT NULL CONSTRAINT DF_Projects_WorkflowState DEFAULT N'RequirementsDraft';
    IF COL_LENGTH(N'dbo.Projects', N'AnalysisFindingsJson') IS NULL
        ALTER TABLE dbo.Projects ADD AnalysisFindingsJson nvarchar(max) NOT NULL CONSTRAINT DF_Projects_AnalysisFindingsJson DEFAULT N'{}';
    IF COL_LENGTH(N'dbo.Requirements', N'RequirementCode') IS NULL
        ALTER TABLE dbo.Requirements ADD RequirementCode nvarchar(32) NOT NULL CONSTRAINT DF_Requirements_RequirementCode DEFAULT N'';
    IF COL_LENGTH(N'dbo.Requirements', N'Source') IS NULL
        ALTER TABLE dbo.Requirements ADD Source nvarchar(1000) NOT NULL CONSTRAINT DF_Requirements_Source DEFAULT N'User';
    IF COL_LENGTH(N'dbo.Requirements', N'Status') IS NULL
        ALTER TABLE dbo.Requirements ADD Status nvarchar(32) NOT NULL CONSTRAINT DF_Requirements_Status DEFAULT N'Draft';

    ;WITH Ranked AS (
        SELECT Id, ProjectId, Type,
            ROW_NUMBER() OVER (PARTITION BY ProjectId, Type ORDER BY Id) AS RowNumber
        FROM dbo.Requirements
    )
    UPDATE r
       SET RequirementCode = CASE WHEN r.Type = 1 THEN N'FR-' ELSE N'NFR-' END +
           CASE WHEN ranked.RowNumber < 1000
                THEN RIGHT(N'000' + CONVERT(nvarchar(10), ranked.RowNumber), 3)
                ELSE CONVERT(nvarchar(10), ranked.RowNumber) END
      FROM dbo.Requirements AS r
      INNER JOIN Ranked AS ranked ON ranked.Id = r.Id
     WHERE r.RequirementCode = N'';

    IF EXISTS (SELECT 1 FROM dbo.Requirements WHERE RequirementCode = N'')
        THROW 51002, 'RequirementCode backfill is incomplete. Stop and inspect existing rows.', 1;
    IF EXISTS (SELECT ProjectId, RequirementCode FROM dbo.Requirements GROUP BY ProjectId, RequirementCode HAVING COUNT(*) > 1)
        THROW 51003, 'Requirement codes are not unique within a project. Stop and inspect existing rows.', 1;

    IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Requirements') AND name = N'IX_Requirements_ProjectId')
        DROP INDEX IX_Requirements_ProjectId ON dbo.Requirements;
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Requirements') AND name = N'IX_Requirements_ProjectId_RequirementCode')
        CREATE UNIQUE INDEX IX_Requirements_ProjectId_RequirementCode ON dbo.Requirements(ProjectId, RequirementCode);

    IF OBJECT_ID(N'dbo.ClarificationRounds', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.ClarificationRounds (
            Id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_ClarificationRounds PRIMARY KEY,
            ProjectId int NOT NULL,
            RoundNumber int NOT NULL,
            Status nvarchar(32) NOT NULL,
            CreatedAtUtc datetime2 NOT NULL,
            CompletedAtUtc datetime2 NULL,
            CONSTRAINT FK_ClarificationRounds_Projects_ProjectId FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE
        );
    END;
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.ClarificationRounds') AND name = N'IX_ClarificationRounds_ProjectId_RoundNumber')
        CREATE UNIQUE INDEX IX_ClarificationRounds_ProjectId_RoundNumber ON dbo.ClarificationRounds(ProjectId, RoundNumber);

    IF OBJECT_ID(N'dbo.RequirementVersions', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.RequirementVersions (
            Id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_RequirementVersions PRIMARY KEY,
            ProjectId int NOT NULL,
            VersionNumber int NOT NULL,
            SnapshotJson nvarchar(max) NOT NULL,
            ApprovedByUserId int NOT NULL,
            ApprovedAtUtc datetime2 NOT NULL,
            CONSTRAINT FK_RequirementVersions_Projects_ProjectId FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE,
            CONSTRAINT FK_RequirementVersions_Users_ApprovedByUserId FOREIGN KEY (ApprovedByUserId) REFERENCES dbo.Users(Id)
        );
    END;
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.RequirementVersions') AND name = N'IX_RequirementVersions_ProjectId_VersionNumber')
        CREATE UNIQUE INDEX IX_RequirementVersions_ProjectId_VersionNumber ON dbo.RequirementVersions(ProjectId, VersionNumber);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.RequirementVersions') AND name = N'IX_RequirementVersions_ApprovedByUserId')
        CREATE INDEX IX_RequirementVersions_ApprovedByUserId ON dbo.RequirementVersions(ApprovedByUserId);

    IF OBJECT_ID(N'dbo.ClarificationQuestions', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.ClarificationQuestions (
            Id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_ClarificationQuestions PRIMARY KEY,
            ClarificationRoundId int NOT NULL,
            Question nvarchar(2000) NOT NULL,
            Reason nvarchar(2000) NOT NULL,
            RelatedArea nvarchar(64) NOT NULL,
            Answer nvarchar(4000) NULL,
            CreatedAtUtc datetime2 NOT NULL,
            AnsweredAtUtc datetime2 NULL,
            CONSTRAINT FK_ClarificationQuestions_ClarificationRounds_ClarificationRoundId FOREIGN KEY (ClarificationRoundId) REFERENCES dbo.ClarificationRounds(Id) ON DELETE CASCADE
        );
    END;
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.ClarificationQuestions') AND name = N'IX_ClarificationQuestions_ClarificationRoundId')
        CREATE INDEX IX_ClarificationQuestions_ClarificationRoundId ON dbo.ClarificationQuestions(ClarificationRoundId);

    INSERT INTO dbo.__EFMigrationsHistory (MigrationId, ProductVersion)
    VALUES (N'20261216004924_RequirementsWorkflow', N'10.0.16');
END;

IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId = N'20261217070325_AddSrsPersistence')
BEGIN
    IF OBJECT_ID(N'dbo.Projects', N'U') IS NULL OR OBJECT_ID(N'dbo.Users', N'U') IS NULL
        THROW 51004, 'Expected project/user tables are missing. Stop and inspect the database baseline.', 1;

    IF OBJECT_ID(N'dbo.SrsDocuments', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.SrsDocuments (
            Id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_SrsDocuments PRIMARY KEY,
            ProjectId int NOT NULL,
            DraftContent nvarchar(max) NOT NULL,
            RequirementsVersionNumber int NOT NULL,
            CreatedAtUtc datetime2 NOT NULL,
            UpdatedAtUtc datetime2 NOT NULL,
            RowVersion rowversion NOT NULL,
            CONSTRAINT FK_SrsDocuments_Projects_ProjectId FOREIGN KEY (ProjectId) REFERENCES dbo.Projects(Id) ON DELETE CASCADE
        );
    END;
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.SrsDocuments') AND name = N'IX_SrsDocuments_ProjectId')
        CREATE UNIQUE INDEX IX_SrsDocuments_ProjectId ON dbo.SrsDocuments(ProjectId);

    IF OBJECT_ID(N'dbo.SrsVersions', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.SrsVersions (
            Id int IDENTITY(1,1) NOT NULL CONSTRAINT PK_SrsVersions PRIMARY KEY,
            SrsDocumentId int NOT NULL,
            VersionNumber int NOT NULL,
            RequirementsVersionNumber int NOT NULL,
            Content nvarchar(max) NOT NULL,
            ApprovedByUserId int NOT NULL,
            ApprovedAtUtc datetime2 NOT NULL,
            CONSTRAINT FK_SrsVersions_SrsDocuments_SrsDocumentId FOREIGN KEY (SrsDocumentId) REFERENCES dbo.SrsDocuments(Id) ON DELETE CASCADE,
            CONSTRAINT FK_SrsVersions_Users_ApprovedByUserId FOREIGN KEY (ApprovedByUserId) REFERENCES dbo.Users(Id)
        );
    END;
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.SrsVersions') AND name = N'IX_SrsVersions_ApprovedByUserId')
        CREATE INDEX IX_SrsVersions_ApprovedByUserId ON dbo.SrsVersions(ApprovedByUserId);
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.SrsVersions') AND name = N'IX_SrsVersions_SrsDocumentId_VersionNumber')
        CREATE UNIQUE INDEX IX_SrsVersions_SrsDocumentId_VersionNumber ON dbo.SrsVersions(SrsDocumentId, VersionNumber);

    INSERT INTO dbo.__EFMigrationsHistory (MigrationId, ProductVersion)
    VALUES (N'20261217070325_AddSrsPersistence', N'10.0.16');
END;

COMMIT TRANSACTION;
