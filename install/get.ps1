# CodeDesk one-line installer / updater for Windows. ASCII only, because it runs through "irm | iex".
#   irm https://raw.githubusercontent.com/korekiyo2003-stack/CodeDesk/main/install/get.ps1 | iex
# Optional target folder: $env:CODEDESK_DIR = 'D:\Apps\CodeDesk'
& {
  $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('codedesk-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory $tmp | Out-Null
  try {
    Invoke-WebRequest -UseBasicParsing 'https://codeload.github.com/korekiyo2003-stack/CodeDesk/zip/refs/heads/main' -OutFile "$tmp/src.zip"
    Expand-Archive "$tmp/src.zip" "$tmp/src"
    $script = (Get-ChildItem "$tmp/src/*/install/windows.ps1").FullName
    $opt = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $script)
    if ($env:CODEDESK_DIR) { $opt += @('-Dir', $env:CODEDESK_DIR) }
    & powershell.exe @opt
  } finally { Remove-Item $tmp -Recurse -Force }
}
