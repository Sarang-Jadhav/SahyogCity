# SahyogCity Database Backup Utility

[CmdletBinding()]
param(
    [Parameter(Position=0)]
    [string]$BackupDir = "backups",

    [Parameter(Position=1)]
    [string]$Database = "sahyogcity",

    [Parameter(Position=2)]
    [string]$User = "sahyog",

    [Parameter(Position=3)]
    [string]$Prefix = "sahyogcity_backup"
)

$RepoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $RepoRoot
try {
    Write-Host ""
    Write-Host "====================================================" -ForegroundColor Cyan
    Write-Host "    SahyogCity - Database Backup Runner (Docker)    " -ForegroundColor Cyan
    Write-Host "====================================================" -ForegroundColor Cyan
    Write-Host ""

    # 1. Verify Docker and Postgres Container Health
    Write-Host "[1/5] Checking PostgreSQL container status..." -ForegroundColor DarkGray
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

    # 2. Prepare Local Target Directory and Timestamp
    Write-Host "[2/5] Preparing backup destination..." -ForegroundColor DarkGray
    if ([System.IO.Path]::IsPathRooted($BackupDir)) {
        $resolvedBackupDir = [System.IO.Path]::GetFullPath($BackupDir)
    } else {
        $resolvedBackupDir = [System.IO.Path]::GetFullPath((Join-Path $RepoRoot $BackupDir))
    }
    if (-not (Test-Path $resolvedBackupDir)) {
        New-Item -ItemType Directory -Path $resolvedBackupDir -Force | Out-Null
    }

    $timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
    $dumpFileName = $Prefix + "_" + $timestamp + ".dump"
    $localDumpPath = Join-Path $resolvedBackupDir $dumpFileName
    $containerStagingPath = "/tmp/" + $Prefix + "_" + $timestamp + ".dump"

    # 3. Execute pg_dump Inside Container to Staging File
    Write-Host "[3/5] Exporting database (custom compressed format)..." -ForegroundColor DarkGray
    & docker compose exec -T postgres pg_dump -U $User -d $Database -Fc -f $containerStagingPath

    if ($LASTEXITCODE -ne 0) {
        Write-Host "ERROR: pg_dump execution failed inside postgres container." -ForegroundColor Red
        & docker compose exec -T postgres rm -f $containerStagingPath 2>$null | Out-Null
        exit 1
    }

    # 4. Verify Archive Integrity Inside Container
    Write-Host "[4/5] Validating archive table of contents inside container..." -ForegroundColor DarkGray
    $tocCheck = & docker compose exec -T postgres pg_restore -l $containerStagingPath 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Host "ERROR: pg_restore validation failed on container staging dump." -ForegroundColor Red
        & docker compose exec -T postgres rm -f $containerStagingPath 2>$null | Out-Null
        exit 1
    }

    # 5. Copy Binary Dump to Host and Clean Up Container Staging
    Write-Host "[5/5] Transferring backup to host destination..." -ForegroundColor DarkGray
    & docker compose cp ("postgres:" + $containerStagingPath) $localDumpPath

    # Clean up container staging file
    & docker compose exec -T postgres rm -f $containerStagingPath 2>$null | Out-Null

    if (-not (Test-Path $localDumpPath)) {
        Write-Host "ERROR: Backup file was not found on host after transfer." -ForegroundColor Red
        exit 1
    }

    $fileItem = Get-Item $localDumpPath
    $fileSizeBytes = $fileItem.Length
    $fileSizeKb = [Math]::Round($fileSizeBytes / 1024, 2)
    $fileSizeMb = [Math]::Round($fileSizeBytes / (1024 * 1024), 2)

    if ($fileSizeBytes -le 0) {
        Write-Host "ERROR: Backup file on host is empty." -ForegroundColor Red
        exit 1
    }

    $sizeDisplay = [string]$fileSizeBytes + " bytes (" + [string]$fileSizeKb + " KB / " + [string]$fileSizeMb + " MB)"

    Write-Host ""
    Write-Host "====================================================" -ForegroundColor Green
    Write-Host "       DATABASE BACKUP CREATED SUCCESSFULLY         " -ForegroundColor Green
    Write-Host "====================================================" -ForegroundColor Green
    Write-Host ("  Database   : " + $Database) -ForegroundColor White
    Write-Host ("  User       : " + $User) -ForegroundColor White
    Write-Host "  Format     : PostgreSQL Custom Binary (-Fc)" -ForegroundColor White
    Write-Host ("  Timestamp  : " + $timestamp) -ForegroundColor White
    Write-Host ("  File Path  : " + $localDumpPath) -ForegroundColor White
    Write-Host ("  Size       : " + $sizeDisplay) -ForegroundColor White
    Write-Host "  Integrity  : VERIFIED (TOC checked via pg_restore)" -ForegroundColor White
    Write-Host "====================================================" -ForegroundColor Green
    Write-Host ""

    exit 0
} finally {
    Pop-Location
}
