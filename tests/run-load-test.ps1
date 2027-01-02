param(
  [string]$Url = "",
  [ValidateSet("smoke", "load", "stress", "spike")]
  [string]$Mode = "smoke",
  [string]$Phone = "",
  [string]$Password = "",
  [string]$SupabaseUrl = "",
  [string]$AnonKey = "",
  [switch]$NoRpc,
  [switch]$DiscardBodies,
  [switch]$RpcOnly,
  [string]$ReportPath = ""
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $projectRoot ".env.local"
$envMap = @{}

if (Test-Path $envFile) {
  Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
      $idx = $line.IndexOf("=")
      $k = $line.Substring(0, $idx).Trim()
      $v = $line.Substring($idx + 1).Trim().Trim('"').Trim("'")
      $envMap[$k] = $v
    }
  }
}

$k6Exe = (Get-Command k6 -ErrorAction SilentlyContinue).Source
if (-not $k6Exe -and (Test-Path "C:\Program Files\k6\k6.exe")) {
  $k6Exe = "C:\Program Files\k6\k6.exe"
}
if (-not $k6Exe) {
  Write-Error "k6 is not installed. Run: winget install k6 --source winget"
  exit 1
}

$targetUrl = if ($Url) { $Url } elseif ($envMap["NEXT_PUBLIC_SITE_URL"]) { $envMap["NEXT_PUBLIC_SITE_URL"] } else { "https://ammar-rizk.com" }

$env:BASE_URL = $targetUrl
$env:MODE = $Mode

if ($DiscardBodies) {
  $env:DISCARD_BODIES = "1"
} elseif (-not $env:DISCARD_BODIES) {
  Remove-Item Env:DISCARD_BODIES -ErrorAction SilentlyContinue
}

if ($RpcOnly) {
  $env:RPC_ONLY = "1"
} elseif (-not $env:RPC_ONLY) {
  Remove-Item Env:RPC_ONLY -ErrorAction SilentlyContinue
}

if (-not $NoRpc -and $Phone -and $Password) {
  $env:SUPABASE_URL = if ($SupabaseUrl) { $SupabaseUrl } elseif ($env:SUPABASE_URL) { $env:SUPABASE_URL } else { $envMap["NEXT_PUBLIC_SUPABASE_URL"] }
  $env:SUPABASE_ANON_KEY = if ($AnonKey) { $AnonKey } elseif ($env:SUPABASE_ANON_KEY) { $env:SUPABASE_ANON_KEY } else { $envMap["NEXT_PUBLIC_SUPABASE_ANON_KEY"] }
  $env:TEST_PHONE = $Phone
  $env:TEST_PASSWORD = $Password
} else {
  Remove-Item Env:TEST_PHONE -ErrorAction SilentlyContinue
  Remove-Item Env:TEST_PASSWORD -ErrorAction SilentlyContinue
}

if ($ReportPath) {
  $env:REPORT_PATH = $ReportPath
} else {
  Remove-Item Env:REPORT_PATH -ErrorAction SilentlyContinue
}

Write-Host "Running k6 ($Mode) against $targetUrl ..." -ForegroundColor Cyan
& $k6Exe run (Join-Path $PSScriptRoot "load-test.js")
exit $LASTEXITCODE
