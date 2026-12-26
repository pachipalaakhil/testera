$ErrorActionPreference = 'Stop'

$configPath = Join-Path $PSScriptRoot '.env.local'
if (-not (Test-Path -LiteralPath $configPath)) { throw 'Missing tests/k6/.env.local.' }
$seenNames = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)

foreach ($line in Get-Content -LiteralPath $configPath) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith('#')) { continue }
    $parts = $trimmed -split '=', 2
    if ($parts.Count -ne 2) { throw 'Invalid .env.local line; expected KEY=value.' }
    $name = $parts[0].Trim()
    $value = $parts[1].Trim().Trim('"').Trim("'")
    if ($name -notmatch '^[A-Z][A-Z0-9_]*$') { throw 'Invalid environment variable name in .env.local.' }
    if (-not $seenNames.Add($name)) { throw "Duplicate $name entry in .env.local; remove stale duplicate settings before running." }
    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
}

if ($env:TARGET_ENV -ne 'production' -or $env:ALLOW_PRODUCTION -ne 'YES') {
    throw 'The 500-user run requires explicit production scope.'
}
if ($env:VUS -ne '500') { throw 'This runner is scoped to exactly 500 VUs.' }
if ($env:RUN_ID -notmatch '^[0-9]{6}$' -or $env:RUN_ID -eq '000000') { throw 'Set a fresh six-digit RUN_ID.' }
if (-not $env:SUPABASE_URL -or -not $env:SUPABASE_ANON_KEY) { throw 'Set the Supabase URL and anon key locally.' }
if (-not $env:USER_FILE -or -not (Test-Path -LiteralPath $env:USER_FILE)) { throw 'The 500-account fixture path is missing or invalid.' }
if ([double]$env:START_STAGGER_SECONDS -ne 0.2) { throw 'The approved full-workflow profile is 5 starts per second (0.2 seconds apart).' }

$k6 = 'C:\Users\AkhilPachipala\k6-v2.4.0-windows-amd64\k6.exe'
if (-not (Test-Path -LiteralPath $k6)) { throw 'The expected k6 executable was not found.' }
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (Test-Path -LiteralPath (Join-Path $repoRoot "reports\k6-$env:RUN_ID-summary.json")) { throw 'This RUN_ID already has a summary file; choose a fresh six-digit RUN_ID.' }
Push-Location $repoRoot
try {
    & $k6 run `
        --env "SUPABASE_URL=$env:SUPABASE_URL" `
        --env "SUPABASE_ANON_KEY=$env:SUPABASE_ANON_KEY" `
        --env "EXAM_SLUG=$env:EXAM_SLUG" `
        --env "USER_FILE=$env:USER_FILE" `
        --env "RUN_ID=$env:RUN_ID" `
        --env "TARGET_ENV=$env:TARGET_ENV" `
        --env "ALLOW_PRODUCTION=$env:ALLOW_PRODUCTION" `
        --env "VUS=$env:VUS" `
        --env "MAX_DURATION=$env:MAX_DURATION" `
        --env "START_STAGGER_SECONDS=$env:START_STAGGER_SECONDS" `
        (Join-Path $PSScriptRoot 'testera-500-exam-workflow.js')
    $code = $LASTEXITCODE
}
finally { Pop-Location }
exit $code
