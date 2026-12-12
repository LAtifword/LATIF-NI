$ErrorActionPreference = 'Stop'
$build = Join-Path $PSScriptRoot 'build'
$version = (Get-Content (Join-Path $PSScriptRoot '../package.json') -Raw | ConvertFrom-Json).version
$installer = Join-Path $build "LATIF-Proposal-Studio-${version}-Windows-Setup.exe"
$installed = Join-Path $env:LOCALAPPDATA 'Programs\LATIF Proposal Studio'
$registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LATIFProposalStudio'
if (Test-Path $installed) { throw 'The install smoke test requires a clean Windows profile.' }

$setup = Start-Process $installer -ArgumentList '/S' -Wait -PassThru
if ($setup.ExitCode -ne 0) { throw "Installer returned $($setup.ExitCode)." }
try {
    foreach ($file in 'Studio.html', 'Afterlight.lmf.html', 'Afterlight-Proposal.pdf', 'THIRD-PARTY-NOTICES.txt') {
        $source = Get-FileHash (Join-Path $build "payload/$file")
        $copy = Get-FileHash (Join-Path $installed $file)
        if ($source.Hash -ne $copy.Hash) { throw "Installed file mismatch: $file" }
    }
    if ((Get-ItemProperty $registry).DisplayVersion -ne $version) { throw 'Incorrect installed version.' }
    $shortcut = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\LATIF Proposal Studio\LATIF Proposal Studio.lnk'
    if (!(Test-Path $shortcut)) { throw 'Start menu shortcut is missing.' }

    $edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
    if (!(Test-Path $edge)) { throw 'Microsoft Edge is required for the installed dashboard smoke test.' }
    $profile = Join-Path $env:RUNNER_TEMP 'latif-edge-smoke'
    $dom = Join-Path $env:RUNNER_TEMP 'latif-studio-dom.html'
    $studioUrl = ([uri](Join-Path $installed 'Studio.html')).AbsoluteUri
    $process = Start-Process $edge -ArgumentList @(
        '--headless=new', '--no-first-run', '--disable-background-networking',
        "--user-data-dir=`"$profile`"", '--dump-dom', '--virtual-time-budget=3500', $studioUrl
    ) -RedirectStandardOutput $dom -Wait -PassThru
    if ($process.ExitCode -ne 0 -or !(Select-String -Path $dom -SimpleMatch '12 tables · 72 seats' -Quiet)) {
        throw 'The installed dashboard did not initialize from its local HTML file.'
    }
    Set-Content (Join-Path $installed 'user-project.txt') 'Preserve this file on uninstall.'
} finally {
    $uninstaller = Join-Path $installed 'Uninstall.exe'
    if (Test-Path $uninstaller) {
        $remove = Start-Process $uninstaller -ArgumentList '/S' -Wait -PassThru
        if ($remove.ExitCode -ne 0) { throw "Uninstaller returned $($remove.ExitCode)." }
    }
}
if ((Test-Path $registry) -or (Test-Path $shortcut) -or (Test-Path (Join-Path $installed 'Studio.html'))) {
    throw 'Uninstaller left recorded app files or entries behind.'
}
if (!(Test-Path (Join-Path $installed 'user-project.txt'))) { throw 'Uninstaller removed a user file.' }
Write-Output 'Windows installer, local dashboard initialization, and uninstall passed.'
