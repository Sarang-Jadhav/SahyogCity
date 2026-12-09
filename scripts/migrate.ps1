# SahyogCity — Database Migration Helper Script
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 status
#   powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 up
#   powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 down
#   powershell -ExecutionPolicy Bypass -File scripts/migrate.ps1 create <name>

param(
    [Parameter(Position=0)]
    [string]$Command = "status",

    [Parameter(Position=1)]
    [string]$Name = ""
)

$RepoRoot = Split-Path -Parent $PSScriptRoot

Write-Host ""
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "    SahyogCity -- Database Migration Runner         " -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan
$RepoRoot = Split-Path -Parent $PSScriptRoot

Write-Host ""

$validCommands = @("status", "up", "down", "create")
if ($validCommands -notcontains $Command.ToLower()) {
    Write-Host "Unknown command: $Command" -ForegroundColor Red
    Write-Host "Supported commands: status, up, down, create" -ForegroundColor Yellow
    exit 1
}

Push-Location $RepoRoot
try {
    # Check if backend container is running
    $backendRunning = & docker compose ps -q backend
    if ($backendRunning) {
        Write-Host "[Mode] Executing via Docker backend container..." -ForegroundColor DarkGray
        if ($Command.ToLower() -eq "create" -and $Name) {
            & docker compose exec -T backend npm run "migrate:$Command" $Name
        } else {
            & docker compose exec -T backend npm run "migrate:$Command"
        }
    } else {
        Write-Host "[Mode] Backend container not running. Executing locally via Node..." -ForegroundColor DarkGray
        $migrateScript = Join-Path $RepoRoot "server\src\db\migrate.js"
        if ($Command.ToLower() -eq "create" -and $Name) {
            & node $migrateScript $Command $Name
        } else {
            & node $migrateScript $Command
        }
    }
    $scriptExitCode = $LASTEXITCODE
} finally {
    Pop-Location
}

exit $scriptExitCode
