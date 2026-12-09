# SahyogCity Database Restore & Verification Utility

[CmdletBinding()]
param(
    [Parameter(Position=0)]
    [string]$BackupFile = "",

    [Parameter(Position=1)]
    [string]$TargetDatabase = "sahyogcity_restore_verify_temp",

    [Parameter(Position=2)]
    [string]$User = "sahyog",

    [switch]$ValidateOnly,

    [switch]$ForceActiveRestore,

    [switch]$KeepTempDb
)

$RepoRoot = Split-Path -Parent $PSScriptRoot
$callerBackupFile = $null
if ($BackupFile -and (Test-Path $BackupFile)) {
    $callerBackupFile = [System.IO.Path]::GetFullPath($BackupFile)
}

Push-Location $RepoRoot
try {
    Write-Host ""
    Write-Host "====================================================" -ForegroundColor Cyan
    Write-Host "   SahyogCity - Database Restore Runner (Docker)    " -ForegroundColor Cyan
    Write-Host "====================================================" -ForegroundColor Cyan
    Write-Host ""

    # 1. Safety Guard: Never drop/overwrite active database without explicit authorization
    if ($TargetDatabase -eq "sahyogcity" -and (-not $ForceActiveRestore)) {
        Write-Host "====================================================" -ForegroundColor Red
        Write-Host "                   SAFETY BLOCKED                   " -ForegroundColor Red
        Write-Host "====================================================" -ForegroundColor Red
        Write-Host "Direct restore to the active production database 'sahyogcity'" -ForegroundColor Red
        Write-Host "is blocked by default to prevent accidental data loss or corruption." -ForegroundColor Red
        Write-Host "" -ForegroundColor Red
        Write-Host "Standard safe restore executes isolated test verification in a" -ForegroundColor Yellow
        Write-Host "temporary database ('sahyogcity_restore_verify_temp')." -ForegroundColor Yellow
        Write-Host "" -ForegroundColor Yellow
        Write-Host "To force an active database overwrite, specify -ForceActiveRestore." -ForegroundColor Yellow
        Write-Host "====================================================" -ForegroundColor Red
        exit 1
    }

    # 2. Check Docker & Postgres Container Health
    Write-Host "[1/6] Checking PostgreSQL container status..." -ForegroundColor DarkGray
    try {
        $postgresContainerId = & docker compose ps -q postgres
        if (-not $postgresContainerId) {
            Write-Host "ERROR: PostgreSQL service is not running in Docker Compose." -ForegroundColor Red
            Write-Host "Please start the stack with: docker compose up -d" -ForegroundColor Yellow
            exit 1
        }
    } catch {
        Write-Host "ERROR: Failed to communicate with Docker daemon" -ForegroundColor Red
        exit 1
    }

    # 3. Locate & Verify Source Backup File
    Write-Host "[2/6] Locating backup file..." -ForegroundColor DarkGray
    $resolvedBackupFile = $null

    if ($BackupFile) {
        if ($callerBackupFile) {
            $resolvedBackupFile = $callerBackupFile
        } elseif (Test-Path $BackupFile) {
            $resolvedBackupFile = [System.IO.Path]::GetFullPath($BackupFile)
        } else {
            Write-Host ("ERROR: Specified backup file does not exist: " + $BackupFile) -ForegroundColor Red
            exit 1
        }
    } else {
        $backupsDir = [System.IO.Path]::GetFullPath((Join-Path $RepoRoot "backups"))
        if (Test-Path $backupsDir) {
            $latestDump = Get-ChildItem -Path $backupsDir -Filter "*.dump" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
            if ($latestDump) {
                $resolvedBackupFile = $latestDump.FullName
                Write-Host ("Found latest backup: " + $resolvedBackupFile) -ForegroundColor DarkGray
            }
        }
    }

    if (-not $resolvedBackupFile -or (-not (Test-Path $resolvedBackupFile))) {
        Write-Host "ERROR: No backup (.dump) file found in backups/ directory." -ForegroundColor Red
        Write-Host "Please generate a backup first using: powershell scripts/backup-db.ps1" -ForegroundColor Yellow
        exit 1
    }

    $fileItem = Get-Item $resolvedBackupFile
    $fileSizeBytes = $fileItem.Length
    $fileSizeKb = [Math]::Round($fileSizeBytes / 1024, 2)
    $fileSizeMb = [Math]::Round($fileSizeBytes / (1024 * 1024), 2)

    if ($fileSizeBytes -le 0) {
        Write-Host "ERROR: Selected backup file is empty (0 bytes)." -ForegroundColor Red
        exit 1
    }

    # 4. Stage Backup File into Container
    Write-Host "[3/6] Staging backup file in container..." -ForegroundColor DarkGray
    $timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
    $containerStagingPath = "/tmp/restore_staging_" + $timestamp + ".dump"

    & docker compose cp $resolvedBackupFile ("postgres:" + $containerStagingPath)

    # 5. Prepare Target Database & Execute pg_restore
    Write-Host ("[4/6] Preparing target database '" + $TargetDatabase + "' and executing restore...") -ForegroundColor DarkGray

    if ($TargetDatabase -ne "sahyogcity") {
        # Drop existing temp db if leftover
        & docker compose exec -T postgres psql -U $User -d postgres -c ("DROP DATABASE IF EXISTS " + $TargetDatabase + ";") 2>&1 | Out-Null
        # Create fresh target db
        & docker compose exec -T postgres psql -U $User -d postgres -c ("CREATE DATABASE " + $TargetDatabase + ";") 2>&1 | Out-Null
    }

    # Execute pg_restore
    # --no-owner --no-privileges prevent permission warnings during restore
    $restoreOutput = & docker compose exec -T postgres pg_restore -U $User -d $TargetDatabase --no-owner --no-privileges $containerStagingPath 2>&1

    # 6. Verify Schema & Data Integrity in Restored Database
    Write-Host "[5/6] Verifying restored schema and integrity..." -ForegroundColor DarkGray

    # Query Table Count
    $tableCountRaw = & docker compose exec -T postgres psql -U $User -d $TargetDatabase -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';"
    $tableCount = 0
    if ($tableCountRaw) {
        [int]::TryParse($tableCountRaw.Trim(), [ref]$tableCount) | Out-Null
    }

    # Query PostGIS Version
    $postgisVersion = & docker compose exec -T postgres psql -U $User -d $TargetDatabase -t -A -c "SELECT extversion FROM pg_extension WHERE extname = 'postgis';"
    $postgisVersion = if ($postgisVersion) { $postgisVersion.Trim() } else { "Not installed" }

    # Query Applied Migrations Count
    $migrationsCountRaw = & docker compose exec -T postgres psql -U $User -d $TargetDatabase -t -A -c "SELECT count(*) FROM schema_migrations;" 2>$null
    $migrationsCount = 0
    if ($migrationsCountRaw) {
        [int]::TryParse($migrationsCountRaw.Trim(), [ref]$migrationsCount) | Out-Null
    }

    # Query Essential Tables Check
    $coreTables = @(
        "users",
        "roles",
        "departments",
        "wards",
        "categories",
        "complaints",
        "complaint_status_history",
        "complaint_media",
        "complaint_resolutions",
        "citizen_reviews",
        "complaint_conversations",
        "conversation_participants",
        "chat_messages",
        "complaint_ai_analyses",
        "notifications",
        "officers",
        "refresh_tokens",
        "sla_rules",
        "assignment_rules",
        "schema_migrations"
    )
    $coreTablesSqlList = "'" + ($coreTables -join "','") + "'"
    $foundTablesRaw = & docker compose exec -T postgres psql -U $User -d $TargetDatabase -t -A -c ("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN (" + $coreTablesSqlList + ");")
    $foundTables = if ($foundTablesRaw) { $foundTablesRaw.Trim() -split "`r?`n" } else { @() }
    $missingCoreTables = @()
    foreach ($tbl in $coreTables) {
        if ($foundTables -notcontains $tbl) {
            $missingCoreTables += $tbl
        }
    }

    # 7. Cleanup
    Write-Host "[6/6] Cleaning up staging resources..." -ForegroundColor DarkGray
    & docker compose exec -T postgres rm -f $containerStagingPath 2>&1 | Out-Null

    $isTemporaryDb = ($TargetDatabase -ne "sahyogcity")
    if ($isTemporaryDb -and (-not $KeepTempDb)) {
        & docker compose exec -T postgres psql -U $User -d postgres -c ("DROP DATABASE IF EXISTS " + $TargetDatabase + ";") 2>&1 | Out-Null
    }

    # 8. Report Results & Validate Minimum Requirements
    $sizeDisplay = [string]$fileSizeBytes + " bytes (" + [string]$fileSizeKb + " KB / " + [string]$fileSizeMb + " MB)"

    if ($tableCount -lt 10 -or $missingCoreTables.Count -gt 0 -or $migrationsCount -lt 10) {
        Write-Host ""
        Write-Host "====================================================" -ForegroundColor Red
        Write-Host "         RESTORE VERIFICATION FAILED                " -ForegroundColor Red
        Write-Host "====================================================" -ForegroundColor Red
        Write-Host ("  Target DB    : " + $TargetDatabase) -ForegroundColor Red
        Write-Host ("  Table Count  : " + $tableCount + " (Expected >= 10)") -ForegroundColor Red
        Write-Host ("  Migrations   : " + $migrationsCount + " (Expected >= 10)") -ForegroundColor Red
        Write-Host ("  Missing Core : " + ($missingCoreTables -join ", ")) -ForegroundColor Red
        Write-Host "====================================================" -ForegroundColor Red
        exit 1
    }

    Write-Host ""
    Write-Host "====================================================" -ForegroundColor Green
    Write-Host "       RESTORE VERIFICATION COMPLETED SUCCESSFULLY   " -ForegroundColor Green
    Write-Host "====================================================" -ForegroundColor Green
    Write-Host ("  Source Backup: " + $resolvedBackupFile) -ForegroundColor White
    Write-Host ("  Backup Size  : " + $sizeDisplay) -ForegroundColor White
    Write-Host ("  Tested DB    : " + $TargetDatabase) -ForegroundColor White
    Write-Host ("  Tables Found : " + $tableCount + " public tables verified") -ForegroundColor White
    Write-Host ("  Migrations   : " + $migrationsCount + " migrations verified") -ForegroundColor White
    Write-Host ("  PostGIS Ext  : Version " + $postgisVersion + " active") -ForegroundColor White
    Write-Host ("  Core Schemas : All core entities verified (" + ($coreTables.Count) + "/" + ($coreTables.Count) + ")") -ForegroundColor White
    if ($isTemporaryDb) {
        if ($KeepTempDb) {
            Write-Host "  Temp Cleanup : Preserved for inspection (-KeepTempDb)" -ForegroundColor Yellow
        } else {
            Write-Host "  Temp Cleanup : Temporary test database safely dropped" -ForegroundColor White
        }
        Write-Host "  Active DB    : 'sahyogcity' untouched and preserved" -ForegroundColor Green
    } else {
        Write-Host "  Active DB    : Restored directly to active 'sahyogcity'" -ForegroundColor Yellow
    }
    Write-Host "====================================================" -ForegroundColor Green
    Write-Host ""

    exit 0
} finally {
    Pop-Location
}
