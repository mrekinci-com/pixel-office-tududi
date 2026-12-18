param([string]$Email, [string]$Password, [switch]$NonInteractive, [switch]$SkipInstall)
. "$PSScriptRoot\common.ps1"
try {
    $node = Get-Command node -ErrorAction SilentlyContinue
    $major = 0
    if ($node) { $major = [int]((& node --version).TrimStart('v').Split('.')[0]) }
    if ($major -lt 20) {
        Write-Host 'Node.js 20+ gerekli (22 LTS onerilir) / Node.js 20+ required (22 LTS recommended): https://nodejs.org'
        if ($NonInteractive) { throw 'Once Node.js kurun / Install Node.js first' }
        $answer = Read-Host 'winget ile kurulsun mu? (E/H) / Install with winget? (Y/N)'
        if ($answer -match '^[eEyY]$') {
            & winget install OpenJS.NodeJS.LTS
            if ($LASTEXITCODE -ne 0) { throw 'Node.js kurulumu basarisiz / Node.js installation failed' }
            Write-Host 'Bu pencereyi kapatip Kur.bat dosyasini tekrar acin / Close this window and run Kur.bat again'
            exit 0
        }
        throw 'Once Node.js kurun / Install Node.js first'
    }
    # Parse existing settings before dependencies are installed, using simple key lines.
    $existing = @{}
    if (Test-Path $EnvFile) {
        Get-Content $EnvFile -Encoding UTF8 | ForEach-Object {
            if ($_ -match '^([A-Z_]+)=(.*)$') { $existing[$Matches[1]] = $Matches[2].Trim().Trim([char]34, [char]39) }
        }
    }
    $newAccount = $false
    if (-not (Test-Path $EnvFile)) {
        $newAccount = $true
        if (-not $Email) {
            if ($NonInteractive) { throw '-Email gerekli / -Email required' }
            $Email = Read-Host 'E-posta / E-mail'
        }
        if ($Email -notmatch '^[^\s@]+@[^\s@]+\.[^\s@]+$') { throw 'Gecersiz e-posta / Invalid e-mail' }
        if (-not $Password) {
            if ($NonInteractive) { throw '-Password gerekli (yalniz CI) / -Password required (CI only)' }
            $secure = Read-Host 'Parola (en az 8 karakter) / Password (at least 8 characters)' -AsSecureString
            $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
            try { $Password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
            finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
        }
        if ($Password.Length -lt 8) { throw 'Parola en az 8 karakter olmali / Password must have at least 8 characters' }
        # Validate before creating .env; an interrupted prompt must not save example credentials.
        Get-SettingQuote $Password | Out-Null
        Get-SettingQuote $Email | Out-Null
        Copy-Item (Join-Path $Root '.env.example') $EnvFile
        # Only the e-mail is kept (terminal allowlist default). The password never goes into .env:
        # the account is created once below, and a password changed in the app stays changed.
        Write-Setting 'TUDUDI_USER_EMAIL' $Email
        Write-Setting 'TUDUDI_SESSION_SECRET' (New-Secret)
    }
    if (-not $existing.ContainsKey('TERMINAL_AI_HOME')) { Write-Setting 'TERMINAL_AI_HOME' $env:USERPROFILE }
    # An older setup may have stored the password in plain text; drop it (the account already exists).
    Remove-Setting 'TUDUDI_USER_PASSWORD'
    if (-not $existing.ContainsKey('PORT')) {
        $port = '3002'
        if ($env:PORT) { $port = $env:PORT }
        Write-Setting 'PORT' $port
    }
    if (-not $SkipInstall) { Invoke-Npm -Arguments @('ci') }
    Invoke-Npm -Arguments @('run', 'build:native')
    if ($newAccount) {
        # Database and first account, once. The password only lives in this process's environment.
        $env:TUDUDI_USER_EMAIL = $Email
        $env:TUDUDI_USER_PASSWORD = $Password
        $env:TUDUDI_USER_LANGUAGE = 'en'
        if ((Get-UICulture).TwoLetterISOLanguageName -eq 'tr') { $env:TUDUDI_USER_LANGUAGE = 'tr' }
        $env:TUDUDI_USER_TIMEZONE = 'UTC'
        try {
            $systemZone = & node -e "console.log(Intl.DateTimeFormat().resolvedOptions().timeZone)"
            if ($LASTEXITCODE -eq 0 -and $systemZone) { $env:TUDUDI_USER_TIMEZONE = $systemZone.Trim() }
        } catch { $env:TUDUDI_USER_TIMEZONE = 'UTC' }
        try {
            & node (Join-Path $Root 'backend/cmd/start.js') --setup-only
            if ($LASTEXITCODE -ne 0) { throw 'Hesap olusturulamadi / Could not create the account' }
        } finally {
            Remove-Item Env:TUDUDI_USER_PASSWORD -ErrorAction SilentlyContinue
            Remove-Item Env:TUDUDI_USER_LANGUAGE -ErrorAction SilentlyContinue
            Remove-Item Env:TUDUDI_USER_TIMEZONE -ErrorAction SilentlyContinue
            $Password = $null
        }
    }
    & "$PSScriptRoot\terminal.ps1" -PrepareOnly
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw 'Terminal setup failed' }
    Write-Host 'Kurulum tamamlandi. Baslat.bat dosyasini acin / Setup complete. Open Baslat.bat'
} catch { Write-Host $_.Exception.Message; exit 1 }
