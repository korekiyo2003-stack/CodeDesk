# 在 Windows 上安装或更新 CodeDesk。
# 用法：powershell -ExecutionPolicy Bypass -File install\windows.ps1 [-Dir D:\Apps\CodeDesk]
# 全部内容都在 -Dir 指定的一个文件夹里，不写注册表，不改系统 PATH，不需要管理员权限。
# 再次运行就是更新，workspace、data、toolchains 会保留。
param([string]$Dir, [switch]$NoShortcut)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$src = Split-Path $PSScriptRoot -Parent
if (-not $Dir) { $Dir = if (Test-Path 'D:\') { 'D:\Apps\CodeDesk' } else { "$env:LOCALAPPDATA\CodeDesk" } }
$Dir = [IO.Path]::GetFullPath($Dir); $exe = "$Dir\CodeDesk.exe"; $tc = "$Dir\toolchains"; $tmp = "$Dir\.install"
if (-not [Environment]::Is64BitOperatingSystem) { throw '需要 64 位 Windows 10 或更新版本' }
if ((Test-Path $Dir) -and (Get-ChildItem $Dir -Force | Select-Object -First 1) -and -not (Test-Path $exe) -and -not (Test-Path $tmp)) { throw "$Dir 里已有别的文件，请换一个空文件夹" }
if (Get-Process CodeDesk -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) { throw 'CodeDesk 正在运行，请先关闭窗口，再执行一次' }
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
New-Item -ItemType Directory -Force $tmp, $tc | Out-Null
$tar = "$env:SystemRoot\System32\tar.exe"; $curl = "$env:SystemRoot\System32\curl.exe"
$list = Get-Content "$PSScriptRoot\packages.txt" -Encoding UTF8 | Where-Object { $_ -match '^(all|win-x64) ' } | ForEach-Object { $a = $_ -split ' '; [pscustomobject]@{ n = $a[1]; url = $a[2]; sum = $a[3] } }

function Get-Pkg($n, $ext = 'pkg') {
  $p = $list | Where-Object n -eq $n; $f = "$tmp\$n.$ext"
  Write-Host "下载 $n"
  & $curl -fL --retry 3 --connect-timeout 20 -sS -o $f $p.url
  if ($LASTEXITCODE) { throw "下载失败：$($p.url)" }
  if ((Get-FileHash $f -Algorithm SHA256).Hash -ne $p.sum) { throw "校验不一致，已停止：$n" }
  $f
}
function Expand-Pkg($n, $to) {
  $f = Get-Pkg $n; New-Item -ItemType Directory -Force $to | Out-Null
  & $tar -xf $f -C $to; if ($LASTEXITCODE) { throw "解压失败：$n" }
  Remove-Item $f
}
# robocopy 返回 8 以上才是出错
function Copy-Tree($from, $to, [string[]]$opt) { robocopy $from $to /E /NFL /NDL /NJH /NJS /NP @opt | Out-Null; if ($LASTEXITCODE -ge 8) { throw "复制失败：$from" }; $global:LASTEXITCODE = 0 }

try {
  Write-Host '1/4 组装程序'
  Expand-Pkg electron "$tmp\e"
  Remove-Item "$tmp\e\resources\default_app.asar" -ErrorAction SilentlyContinue
  Rename-Item "$tmp\e\electron.exe" 'CodeDesk.exe'
  $app = "$tmp\e\resources\app"
  Copy-Tree "$src\app" $app @('/XD', 'node_modules', 'vendor', 'pylib', 'stubs')
  foreach ($n in 'node-pty', 'monaco', 'xterm', 'addon-fit') { Expand-Pkg $n "$tmp\$n" }
  $np = "$app\node_modules\node-pty"
  Copy-Tree "$tmp\node-pty\package\lib" "$np\lib"
  Copy-Tree "$tmp\node-pty\package\prebuilds\win32-x64" "$np\prebuilds\win32-x64" @('/XF', '*.pdb')
  Copy-Item "$tmp\node-pty\package\package.json", "$tmp\node-pty\package\LICENSE" $np
  Copy-Tree "$tmp\monaco\package\min\vs" "$app\ui\vendor\monaco\vs"
  New-Item -ItemType Directory -Force "$app\ui\vendor\xterm" | Out-Null
  Copy-Item "$tmp\xterm\package\lib\xterm.js", "$tmp\xterm\package\css\xterm.css", "$tmp\addon-fit\package\lib\addon-fit.js" "$app\ui\vendor\xterm"
  foreach ($n in 'pyright', 'pdfjs') { Expand-Pkg $n "$tmp\$n" }
  Copy-Tree "$tmp\pyright\package" "$app\node_modules\pyright" @('/XF', '*.map')
  $pj = "$app\ui\vendor\pdfjs"; $from = "$tmp\pdfjs\package"
  foreach ($x in 'cmaps', 'standard_fonts', 'wasm', 'iccs', 'web\images') { Copy-Tree "$from\$x" "$pj\$x" }
  New-Item -ItemType Directory -Force "$pj\build" | Out-Null
  Copy-Item "$from\LICENSE" $pj; Copy-Item "$from\web\pdf_viewer.css", "$from\web\pdf_viewer.mjs" "$pj\web"; Copy-Item "$from\build\pdf.min.mjs", "$from\build\pdf.worker.min.mjs" "$pj\build"
  Expand-Pkg fsrs "$tmp\fsrs"; New-Item -ItemType Directory -Force "$app\ui\vendor\fsrs" | Out-Null; Copy-Item "$tmp\fsrs\package\dist\index.umd.js", "$tmp\fsrs\package\LICENSE" "$app\ui\vendor\fsrs"
  Expand-Pkg debugpy "$app\pylib"; Expand-Pkg bpy-stubs "$app\stubs"
  if (Test-Path "$Dir\resources\app") { Remove-Item "$Dir\resources\app" -Recurse -Force }
  Copy-Tree "$tmp\e" $Dir
  Copy-Item "$src\app\使用说明.md" $Dir

  Write-Host '2/4 C 和 C++'
  if (-not (Test-Path "$tc\w64devkit\bin\g++.exe")) {
    $f = Get-Pkg w64devkit 'exe'
    $p = Start-Process $f -ArgumentList '-y', "-o`"$tc`"" -PassThru -Wait -WindowStyle Hidden; if ($p.ExitCode) { throw 'w64devkit 解压失败' }
    foreach ($x in 'src', 'lib32') { if (Test-Path "$tc\w64devkit\$x") { Remove-Item "$tc\w64devkit\$x" -Recurse -Force } }
  }
  # Rust 链接时会找 libgcc_eh，w64devkit 已把它并进 libgcc，放一个空库即可
  $eh = "$tc\w64devkit\lib\libgcc_eh.a"; if (-not (Test-Path $eh)) { [IO.File]::WriteAllText($eh, "!<arch>`n") }
  & "$tc\w64devkit\bin\gcc.exe" --version | Select-Object -First 1

  Write-Host '3/4 Rust 和 Python'
  if (-not (Test-Path "$tc\rust\bin\rustc.exe")) {
    foreach ($n in 'rustc', 'cargo', 'rust-std', 'rust-mingw', 'rustfmt') {
      Expand-Pkg $n "$tmp\r"
      Get-ChildItem "$tmp\r\*\*\manifest.in" | ForEach-Object { Copy-Tree $_.DirectoryName "$tmp\rust" @('/XF', 'manifest.in', '/XD', 'doc') }
      Remove-Item "$tmp\r" -Recurse -Force
    }
    Move-Item "$tmp\rust" "$tc\rust"
  }
  & "$tc\rust\bin\rustc.exe" --version
  # 智能提示用的组件。version 里记着校验值，升级时才重新下载
  function Test-Have($n) { $v = "$tc\$n\version"; (Test-Path $v) -and ((Get-Content $v -Raw).Trim() -eq ($list | Where-Object n -eq $n).sum) }
  function Set-Tool($n, $from, $to) { if (Test-Path "$tc\$n") { Remove-Item "$tc\$n" -Recurse -Force }; Copy-Tree $from ("$tc\$n\$to".TrimEnd('\')) @('/XF', '*.pdb'); [IO.File]::WriteAllText("$tc\$n\version", ($list | Where-Object n -eq $n).sum) }
  if (-not (Test-Have 'rust-src')) { Expand-Pkg rust-src "$tmp\rs"; Set-Tool rust-src (Get-Item "$tmp\rs\*\rust-src\lib\rustlib\src\rust\library").FullName 'library' }
  if (-not (Test-Have 'rust-analyzer')) { Expand-Pkg rust-analyzer "$tmp\ra"; Set-Tool rust-analyzer "$tmp\ra" 'bin' }
  if (-not (Test-Have 'clangd')) { Expand-Pkg clangd "$tmp\cl"; Set-Tool clangd (Get-Item "$tmp\cl\clangd_*").FullName '' }
  if (-not (Test-Have 'codelldb')) { Expand-Pkg codelldb "$tmp\db"; Set-Tool codelldb "$tmp\db\extension" '' }
  & "$tc\rust-analyzer\bin\rust-analyzer.exe" --version
  & "$tc\clangd\bin\clangd.exe" --version | Select-Object -First 1
  $py = Get-Command python -All -ErrorAction SilentlyContinue | Where-Object { $_.Source -notmatch 'WindowsApps' } | ForEach-Object { $_.Source } |
    Where-Object { (& $_ --version 2>&1) -match '^Python 3\.1[0-4]\.' } | Select-Object -First 1
  if ($py) { Write-Host "已有 $py" }
  elseif (-not (Test-Path "$tc\python\python.exe")) { Expand-Pkg python "$tmp\py"; Move-Item "$tmp\py\python" "$tc\python" }
} finally { if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force } }

if (-not $NoShortcut) {
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut("$([Environment]::GetFolderPath('Desktop'))\CodeDesk.lnk")
  $s.TargetPath = $exe; $s.WorkingDirectory = $Dir; $s.IconLocation = "$Dir\resources\app\ui\icon.ico"; $s.Save()
}
Write-Host '4/4 自检'
$r = "$Dir\data\selftest.json"; if (Test-Path $r) { Remove-Item $r }
$p = Start-Process $exe -ArgumentList '--selftest' -PassThru
if (-not $p.WaitForExit(180000)) { $p.Kill() }
if (Test-Path $r) { Get-Content $r -Raw -Encoding UTF8 } else { Write-Host '自检没有生成结果，请打开软件，在“环境”页点“全部自检”' }
Write-Host "完成。程序：$exe"
Write-Host 'PyTorch 在软件的“环境”页点“安装 PyTorch”，会按显卡自动选择版本。'
