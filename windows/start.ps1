param([switch]$NoBrowser)
. "$PSScriptRoot\common.ps1"
$server = $null
$terminal = $null
try {
    if (-not (Test-Path $EnvFile)) { throw 'Once Kur.bat dosyasini acin / Run Kur.bat first' }
    $settings = Read-Settings
    $port = '3002'
    if ($settings['PORT']) { $port = $settings['PORT'] }
    if ($env:PORT) { $port = $env:PORT }
    if ($port -notmatch '^\d+$') { throw 'Gecersiz PORT / Invalid PORT' }
    if ($settings['TERMINAL_ENABLED'] -eq 'true') {
        $terminal = Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\terminal.ps1`" -NoCliCheck" -WorkingDirectory $Root -NoNewWindow -PassThru
    }
    # No redirected output: server logs stay in this console, including startup failures.
    $server = Start-Process -FilePath (Get-Command node).Source -ArgumentList 'backend/cmd/start.js' -WorkingDirectory $Root -NoNewWindow -PassThru
    $ready = $false
    $deadline = [DateTime]::UtcNow.AddSeconds(90)
    while ([DateTime]::UtcNow -lt $deadline) {
        if ($server.HasExited) { throw 'Sunucu kapandi / Server exited during startup' }
        try {
            $response = Invoke-WebRequest "http://127.0.0.1:$port/api/health" -UseBasicParsing -TimeoutSec 1
            if ($response.StatusCode -eq 200) { $ready = $true; break }
        } catch { }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'Sunucu 90 saniyede hazir olmadi / Server was not ready within 90 seconds' }
    Write-Host "Hazir / Ready: http://localhost:$port (Ctrl+C: durdur / stop)"
    if (-not $NoBrowser) { Start-Process "http://localhost:$port" }
    while (-not $server.HasExited) {
        if ($terminal -and $terminal.HasExited) { throw 'Terminal kapandi / Terminal exited' }
        Start-Sleep -Milliseconds 250
    }
    exit $server.ExitCode
} catch { Write-Host $_.Exception.Message; exit 1 }
finally {
    if ($terminal -and -not $terminal.HasExited) { & taskkill.exe /PID $terminal.Id /T /F | Out-Null }
    if ($server -and -not $server.HasExited) { & taskkill.exe /PID $server.Id /T /F | Out-Null }
}
