$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$OutputEncoding = [Console]::OutputEncoding
$Root = Split-Path $PSScriptRoot -Parent
Set-Location $Root
$EnvFile = Join-Path $Root '.env'
function Read-Settings {
    $values = @{}
    if (Test-Path $EnvFile) {
        # Use dotenv itself: identical quoting/escaping rules to the server.
        $json = & node (Join-Path $Root 'scripts/read-env.js')
        if ($LASTEXITCODE -ne 0) { throw 'Ayarlar okunamadi / Cannot read settings' }
        $object = $json | ConvertFrom-Json
        $object.PSObject.Properties | ForEach-Object { $values[$_.Name] = [string]$_.Value }
    }
    return $values
}
function New-Secret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}
function Get-SettingQuote([string]$Value) {
    if ($Value -match '[\r\n\x00]') { throw 'Gecersiz ayar / Invalid setting (control character)' }
    foreach ($code in @(39, 96, 34)) {
        $quote = [string][char]$code
        if (-not $Value.Contains($quote)) { return $quote }
    }
    throw 'Uc tirnak turunu birlikte kullanmayin / Do not combine all three quote types in one setting'
}
function Write-Setting([string]$Name, [string]$Value) {
    $quote = Get-SettingQuote $Value
    $text = ''
    if (Test-Path $EnvFile) { $text = [IO.File]::ReadAllText($EnvFile) }
    $line = $Name + '=' + $quote + $Value + $quote
    $pattern = '(?m)^' + [regex]::Escape($Name) + '=.*$'
    if ([regex]::IsMatch($text, $pattern)) {
        $text = [regex]::Replace($text, $pattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $line })
    } else { $text += "`n$line`n" }
    [IO.File]::WriteAllText($EnvFile, $text, (New-Object Text.UTF8Encoding($false)))
}
function Remove-Setting([string]$Name) {
    if (-not (Test-Path $EnvFile)) { return }
    $text = [IO.File]::ReadAllText($EnvFile)
    $pattern = '(?m)^' + [regex]::Escape($Name) + '=.*(\r?\n)?'
    if ([regex]::IsMatch($text, $pattern)) {
        [IO.File]::WriteAllText($EnvFile, [regex]::Replace($text, $pattern, ''), (New-Object Text.UTF8Encoding($false)))
    }
}
function Invoke-Npm([string[]]$Arguments) {
    & npm.cmd @Arguments
    if ($LASTEXITCODE -ne 0) { throw 'npm basarisiz / npm failed' }
}
