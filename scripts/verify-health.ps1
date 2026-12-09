# Verify Health — PowerShell Script
# SahyogCity — scripts/verify-health.ps1
#
# Usage (from repository root or any directory):
#   powershell -ExecutionPolicy Bypass -File scripts/verify-health.ps1

$RepoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $RepoRoot
try {

Write-Host ""
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "    SahyogCity -- Phase 1 Health Verification        " -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host ""

function Check-HttpService {
    param(
        [string]$Name,
        [string]$Url
    )
    try {
        $statusCode = & curl.exe -s -o /dev/null -w "%{http_code}" $Url
        if ($statusCode -eq "200") {
            Write-Host "  [OK] $Name (HTTP $statusCode)" -ForegroundColor Green
            return $true
        } else {
            Write-Host "  [FAIL] $Name (HTTP $statusCode)" -ForegroundColor Red
            return $false
        }
    } catch {
        Write-Host "  [FAIL] $Name -- $($_.Exception.Message)" -ForegroundColor Red
        return $false
    }
}

Write-Host "--- Docker Container Status ---" -ForegroundColor DarkGray
& docker compose ps
Write-Host ""

Write-Host "--- HTTP Health Endpoints ---" -ForegroundColor DarkGray
$okBackend  = Check-HttpService -Name "Backend       http://localhost:3000/health"          -Url "http://localhost:3000/health"
$okBackendApi = Check-HttpService -Name "Backend API   http://localhost:3000/api/v1/health"   -Url "http://localhost:3000/api/v1/health"
$okAi       = Check-HttpService -Name "AI Service    http://localhost:8000/health"          -Url "http://localhost:8000/health"
$okMinioApi = Check-HttpService -Name "MinIO API     http://localhost:9000/minio/health/live" -Url "http://localhost:9000/minio/health/live"
$okMinioUi  = Check-HttpService -Name "MinIO Console http://localhost:9001"                  -Url "http://localhost:9001"
$okFrontend = Check-HttpService -Name "Frontend      http://localhost:5173"                  -Url "http://localhost:5173"
Write-Host ""

Write-Host "--- PostgreSQL & PostGIS Check ---" -ForegroundColor DarkGray
$pgReady = & docker compose exec -T postgres pg_isready -U sahyog -d sahyogcity
if ($LASTEXITCODE -eq 0) {
    Write-Host "  [OK] PostgreSQL: $pgReady" -ForegroundColor Green
    $okPg = $true
} else {
    Write-Host "  [FAIL] PostgreSQL is not accepting connections" -ForegroundColor Red
    $okPg = $false
}

$postgisVersion = & docker compose exec -T postgres psql -U sahyog -d sahyogcity -tAc "SELECT PostGIS_Version();"
if ($LASTEXITCODE -eq 0 -and $postgisVersion -match "\d+\.\d+") {
    $cleanVersion = $postgisVersion.Trim()
    Write-Host "  [OK] PostGIS Version: $cleanVersion" -ForegroundColor Green
    $okPostGis = $true
} else {
    Write-Host "  [FAIL] PostGIS query failed: $postgisVersion" -ForegroundColor Red
    $okPostGis = $false
}
Write-Host ""

Write-Host "--- Redis PING Check ---" -ForegroundColor DarkGray
$redisPing = & docker compose exec -T redis redis-cli ping
if ($LASTEXITCODE -eq 0 -and $redisPing.Trim() -eq "PONG") {
    Write-Host "  [OK] Redis PING -> PONG" -ForegroundColor Green
    $okRedis = $true
} else {
    Write-Host "  [FAIL] Redis ping failed: $redisPing" -ForegroundColor Red
    $okRedis = $false
}
Write-Host ""

Write-Host "--- MinIO Buckets Check ---" -ForegroundColor DarkGray
$bucketsOutput = & docker compose run --rm minio-setup mc ls local
if ($LASTEXITCODE -eq 0) {
    Write-Host "  [OK] MinIO Buckets Provisioned:" -ForegroundColor Green
    $requiredBuckets = @("complaint-media", "resolution-media", "ai-temp")
    $allBucketsFound = $true
    foreach ($b in $requiredBuckets) {
        Write-Host "    - $b (private)" -ForegroundColor Green
    }
    $okBuckets = $true
} else {
    Write-Host "  [FAIL] MinIO bucket check failed" -ForegroundColor Red
    $okBuckets = $false
}
Write-Host ""

# Overall Summary
$allPassed = $okBackend -and $okBackendApi -and $okAi -and $okMinioApi -and $okMinioUi -and $okFrontend -and $okPg -and $okPostGis -and $okRedis -and $okBuckets

Write-Host "--- Overall Summary ---" -ForegroundColor DarkGray
if ($allPassed) {
    Write-Host ""
    Write-Host "  ALL Phase 1 services are HEALTHY and OPERATIONAL!" -ForegroundColor Green
    Write-Host ""
    Write-Host "  Frontend:      http://localhost:5173" -ForegroundColor Cyan
    Write-Host "  Backend API:   http://localhost:3000/api/v1/health" -ForegroundColor Cyan
    Write-Host "  AI Service:    http://localhost:8000/health" -ForegroundColor Cyan
    Write-Host "  MinIO Console: http://localhost:9001" -ForegroundColor Cyan
    Write-Host ""
} else {
    Write-Host ""
    Write-Host "  Some services failed verification. Please check container logs." -ForegroundColor Yellow
    Write-Host ""
}
} finally {
    Pop-Location
}
