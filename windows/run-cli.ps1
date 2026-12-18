. "$PSScriptRoot\common.ps1"
try {
    # Each ttyd connection inherits a potentially old PATH: refresh both registry scopes.
    $paths = @([Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User'), $env:Path)
    $localBin = Join-Path $env:USERPROFILE '.local\bin'
    if (Test-Path -LiteralPath $localBin -PathType Container) { $paths += $localBin }
    $seen = @{}
    $entries = foreach ($value in $paths) {
        foreach ($entry in ([Environment]::ExpandEnvironmentVariables([string]$value) -split ';')) {
            $entry = $entry.Trim().Trim('"')
            if ($entry -and -not $seen.ContainsKey($entry)) { $seen[$entry] = $true; $entry }
        }
    }
    $env:Path = $entries -join ';'

    Set-Location $env:TERMINAL_WORKDIR
    if ($env:TERMINAL_CLI -eq 'cmd') { & cmd.exe /c echo ok; exit $LASTEXITCODE }
    if (-not $env:TERMINAL_CLI -or $env:TERMINAL_CLI -eq 'shell') {
        Write-Host 'Terminal hazır. Kullanmak istediğiniz yapay zekâ aracını yazın: claude (Claude Code) veya codex (Codex).'
        Write-Host "Claude'da /login ile hesabınızı bağlayabilir, hesaplar arasında geçebilirsiniz."
        Write-Host 'Terminal ready. Type your preferred AI tool: claude (Claude Code) or codex (Codex).'
        Write-Host 'Kaldığınız Claude sohbetine dönmek için: claude --continue'
        Write-Host 'To continue your last Claude conversation: claude --continue'
        Write-Host 'In Claude, use /login to connect or switch accounts.'
        if (-not (Get-Command claude -ErrorAction SilentlyContinue)) {
            Write-Host 'Claude Code kur / Install Claude Code: irm https://claude.ai/install.ps1 | iex'
            if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
                Write-Host 'Claude Code için Git for Windows gerekli / Claude Code needs Git for Windows: winget install --id Git.Git -e'
            }
        }
        if (-not (Get-Command codex -ErrorAction SilentlyContinue)) {
            Write-Host 'Codex kur / Install Codex: npm install -g @openai/codex'
        }
        $shellCommand = Get-Command pwsh -ErrorAction SilentlyContinue
        if ($shellCommand) { & $shellCommand.Source -NoLogo -NoExit }
        else { & powershell.exe -NoLogo -NoExit }
        exit $LASTEXITCODE
    }
    $cli = $env:TERMINAL_CLI
    if ($cli -notin @('claude','codex')) { throw 'Gecersiz CLI / Invalid CLI' }
    $state = Join-Path $env:LOCALAPPDATA 'tududi-terminal'
    New-Item -ItemType Directory -Force $state | Out-Null
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $key = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes((Get-Location).Path.ToLowerInvariant() + ':' + $cli))).Replace('-', '') }
    finally { $sha.Dispose() }
    $idFile = Join-Path $state ($key + '.id')
    $id = ''
    if (Test-Path $idFile) { $id = [IO.File]::ReadAllText($idFile).Trim() }
    if (-not $id -and $cli -eq 'codex' -and $env:TERMINAL_CODEX_SESSION_ID) {
        $id = $env:TERMINAL_CODEX_SESSION_ID
        [IO.File]::WriteAllText($idFile, $id)
    }
    if ($id -and $id -notmatch '^[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$') { throw 'Kayitli konusma kimligi gecersiz / Invalid saved conversation ID' }
    if ($id -and $cli -eq 'codex') {
        $oldTranscript = Join-Path $state ($key + '.first-run.txt')
        if (Test-Path $oldTranscript) { Remove-Item $oldTranscript -Force }
    }
    while ($true) {
        if ($cli -eq 'claude') {
            if (-not $id) {
                $id = [guid]::NewGuid().ToString()
                [IO.File]::WriteAllText($idFile, $id)
            }
            $configDir = Join-Path $env:USERPROFILE '.claude'
            if ($env:CLAUDE_CONFIG_DIR) { $configDir = $env:CLAUDE_CONFIG_DIR }
            $chat = Get-ChildItem (Join-Path $configDir 'projects') -Filter "$id.jsonl" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($chat) { & claude --resume $id } else { & claude --session-id $id }
        } elseif ($id) {
            & codex resume $id
        } else {
            # Codex cannot preassign an interactive UUID. Capture its exit-time resume instruction.
            $transcript = Join-Path $state ($key + '.first-run.txt')
            if (-not (Test-Path $transcript)) {
                Start-Transcript -Path $transcript | Out-Null
                try { & codex --no-alt-screen } finally { Stop-Transcript | Out-Null }
            }
            $text = [IO.File]::ReadAllText($transcript) -replace '\x1b\[[0-?]*[ -/]*[@-~]', ''
            $ids = [regex]::Matches($text, 'codex resume ([a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12})')
            if ($ids.Count -gt 0) { $id = $ids[$ids.Count - 1].Groups[1].Value }
            else {
                Write-Host 'Codex resume ile konusmayi bulun; /status kimligini girin / Find the chat using codex resume; enter its /status UUID'
                $id = Read-Host 'Konusma UUID / Conversation UUID'
            }
            if ($id -notmatch '^[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$') { throw 'Gecersiz UUID / Invalid UUID' }
            [IO.File]::WriteAllText($idFile, $id)
            Remove-Item $transcript -Force
        }
        Write-Host 'Program kapandi; ayni konusma 3 saniye sonra acilacak (Ctrl+C: durdur) / CLI exited; resuming in 3 seconds (Ctrl+C: stop)'
        Start-Sleep -Seconds 3
    }
} catch { Write-Host $_.Exception.Message; exit 1 }
