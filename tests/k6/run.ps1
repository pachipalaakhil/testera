$ErrorActionPreference = 'Stop'

$configPath = Join-Path $PSScriptRoot '.env.local'
if (-not (Test-Path -LiteralPath $configPath)) {
    throw "Missing $configPath. Copy .env.local.example to .env.local and fill it locally."
}

foreach ($line in Get-Content -LiteralPath $configPath) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith('#')) { continue }
    $parts = $trimmed -split '=', 2
    if ($parts.Count -ne 2) { throw 'Invalid .env.local line; expected KEY=value.' }
    $name = $parts[0].Trim()
    $value = $parts[1].Trim().Trim('"').Trim("'")
    if ($name -notmatch '^[A-Z][A-Z0-9_]*$') { throw 'Invalid environment variable name in .env.local.' }
    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
}

if ($env:TARGET_ENV -ne 'production' -or $env:ALLOW_PRODUCTION -ne 'YES') {
    throw 'This approved run is scoped to production and requires ALLOW_PRODUCTION=YES.'
}
if ($env:VUS -ne '10') { throw 'This run is approved for exactly 10 VUs.' }
if ($env:RUN_ID -notmatch '^(?!000000)\d{6}$') { throw 'Set RUN_ID to a fresh, non-zero six-digit value.' }
if (-not $env:SUPABASE_URL -or -not $env:SUPABASE_ANON_KEY) {
    throw 'Set SUPABASE_URL and SUPABASE_ANON_KEY in .env.local.'
}

$k6 = 'C:\Users\AkhilPachipala\k6-v2.4.0-windows-amd64\k6.exe'
if (-not (Test-Path -LiteralPath $k6)) { throw 'The expected k6 executable was not found.' }
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Push-Location $repoRoot
try {
& $k6 run (Join-Path $PSScriptRoot 'testera-500-exam-workflow.js')
exit $LASTEXITCODE
}
finally {
    Pop-Location
}
