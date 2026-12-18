param([switch]$NoCliCheck, [switch]$PrepareOnly, [ValidateSet('shell','claude','codex','cmd')][string]$Cli)
. "$PSScriptRoot\common.ps1"
try {
    if (-not (Test-Path $EnvFile)) { throw 'Once Kur.bat dosyasini acin / Run Kur.bat first' }
    $settings = Read-Settings
    $defaults = @{
        TERMINAL_ENABLED = 'true'
        TERMINAL_URL = 'http://127.0.0.1:7681'
        TERMINAL_CREDENTIAL = ('tududi:' + (New-Secret))
        TERMINAL_ALLOWED_EMAILS = $settings['TUDUDI_USER_EMAIL']
        TERMINAL_UPLOAD_DIR = (Join-Path $Root 'terminal-uploads')
        TERMINAL_UPLOAD_HOST_DIR = (Join-Path $Root 'terminal-uploads')
        TERMINAL_CLI = 'shell'
        TERMINAL_WORKDIR = (Join-Path $env:USERPROFILE 'Documents\Tududi-Terminal')
    }
    foreach ($key in $defaults.Keys) {
        if (-not $settings[$key]) { Write-Setting $key $defaults[$key] }
    }
    $settings = Read-Settings
    foreach ($key in $settings.Keys) { [Environment]::SetEnvironmentVariable($key, $settings[$key], 'Process') }
    if ($Cli) { $env:TERMINAL_CLI = $Cli }
    if ($env:TERMINAL_CLI -notin @('shell','claude','codex','cmd')) { throw 'CLI: shell, claude veya codex secin / Choose shell, claude or codex' }
    if ($env:TERMINAL_CLI -eq 'cmd' -and -not $NoCliCheck) { throw 'cmd yalniz CI icin / cmd is for CI only' }

    New-Item -ItemType Directory -Force -Path $env:TERMINAL_WORKDIR, $env:TERMINAL_UPLOAD_DIR, $env:TERMINAL_UPLOAD_HOST_DIR | Out-Null
    if (-not $PrepareOnly -and $env:TERMINAL_CLI -ne 'shell' -and -not $NoCliCheck -and -not (Get-Command $env:TERMINAL_CLI -ErrorAction SilentlyContinue)) {
        Write-Host 'CLI kurun, sonra Terminal.bat dosyasini tekrar acin / Install the CLI, then open Terminal.bat again'
        Write-Host 'Claude Code: irm https://claude.ai/install.ps1 | iex'
        Write-Host 'Codex: npm install -g @openai/codex'
        exit 1
    }
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $bin = Join-Path $PSScriptRoot 'bin'
    New-Item -ItemType Directory -Force $bin | Out-Null
    $ttyd = Join-Path $bin 'ttyd.exe'
    if (-not (Test-Path $ttyd)) {
        Write-Host 'Terminal indiriliyor / Downloading Terminal'
        Invoke-WebRequest 'https://github.com/tsl0922/ttyd/releases/download/1.7.7/ttyd.win32.exe' -OutFile $ttyd -UseBasicParsing
    }
    if ((Get-FileHash $ttyd -Algorithm SHA256).Hash.ToLowerInvariant() -ne 'e33a27501b10b96981335bcba938b1145c7f52551a343e72160f00ab71832b37') {
        Remove-Item $ttyd -Force
        throw 'Terminal dosyasi dogrulanamadi / Terminal checksum mismatch'
    }
    if ($PrepareOnly) { return }
    Write-Host 'Terminal hazir; pencereyi acik tutun / Terminal ready; keep this window open'
    & $ttyd -i 127.0.0.1 -p 7681 -W -c $env:TERMINAL_CREDENTIAL -t fontSize=14 -t disableLeaveAlert=true powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\run-cli.ps1"
    exit $LASTEXITCODE
} catch { Write-Host $_.Exception.Message; exit 1 }
