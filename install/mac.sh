#!/bin/bash
# 在 Mac 上安装或更新 CodeDesk。用法：bash install/mac.sh
# 程序装到 ~/Applications/CodeDesk.app，代码、进度和工具链放在 ~/CodeDesk。
# 不需要管理员密码，不改 shell 配置。再次运行就是更新，代码和进度会保留。
set -euo pipefail
src="$(cd "$(dirname "$0")/.." && pwd)"
home="${CODEDESK_HOME:-$HOME/CodeDesk}"
dest="$HOME/Applications/CodeDesk.app"
say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf '\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || die '这个脚本只用于 macOS。Windows 请运行 install\windows.ps1'
# 终端若在 Rosetta 下运行，uname 会报 x86_64，所以问硬件
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ]; then plat=mac-arm64; else plat=mac-x64; fi
if pgrep -f "$dest/Contents/MacOS/CodeDesk" >/dev/null; then die 'CodeDesk 正在运行，请先退出（Cmd+Q），再执行一次。'; fi

mkdir -p "$home/toolchains" "$HOME/Applications"
tmp="$(mktemp -d "$home/.install.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT

# get 名称 → 下载、校验，输出文件路径
get() {
  local url sum file
  read -r url sum < <(awk -v p="$plat" -v n="$1" '($1==p||$1=="all")&&$2==n{print $3,$4}' "$src/install/packages.txt")
  [ -n "${url:-}" ] || die "packages.txt 里没有 $plat 的 $1"
  file="$tmp/$1.pkg"
  echo "下载 $1" >&2
  curl -fL --retry 3 --connect-timeout 20 -sS -o "$file" "$url" || die "下载失败：$url"
  [ "$(shasum -a 256 "$file" | cut -d' ' -f1)" = "$sum" ] || die "校验不一致，已停止：$1"
  echo "$file"
}
unpack() { mkdir -p "$2"; tar -xf "$1" -C "$2"; rm -f "$1"; }

say "1/4 组装程序（$plat）"
f="$(get electron)"; ditto -x -k "$f" "$tmp/e"; rm -f "$f"
app="$tmp/e/Electron.app"; res="$app/Contents/Resources"
rm -f "$res/default_app.asar"
mkdir -p "$res/app/node_modules/node-pty" "$res/app/ui/vendor/monaco" "$res/app/ui/vendor/xterm"
cp -R "$src/app/main" "$src/app/py" "$src/app/package.json" "$res/app/"
for x in "$src"/app/ui/*; do [ "$(basename "$x")" = vendor ] || cp -R "$x" "$res/app/ui/"; done
for n in node-pty monaco xterm addon-fit; do f="$(get $n)"; unpack "$f" "$tmp/$n"; done
cp -R "$tmp/node-pty/package/lib" "$tmp/node-pty/package/package.json" "$tmp/node-pty/package/LICENSE" "$res/app/node_modules/node-pty/"
mkdir -p "$res/app/node_modules/node-pty/prebuilds"
cp -R "$tmp/node-pty/package/prebuilds/darwin-${plat#mac-}" "$res/app/node_modules/node-pty/prebuilds/"
chmod +x "$res/app/node_modules/node-pty/prebuilds/darwin-${plat#mac-}/spawn-helper"
cp -R "$tmp/monaco/package/min/vs" "$res/app/ui/vendor/monaco/vs"
cp "$tmp/xterm/package/lib/xterm.js" "$tmp/xterm/package/css/xterm.css" "$tmp/addon-fit/package/lib/addon-fit.js" "$res/app/ui/vendor/xterm/"
for n in pyright pdfjs; do f="$(get $n)"; unpack "$f" "$tmp/$n"; done
rm -f "$tmp/pyright/package/dist/"*.map; mv "$tmp/pyright/package" "$res/app/node_modules/pyright"
pj="$res/app/ui/vendor/pdfjs"; mkdir -p "$pj/build" "$pj/web"
for x in cmaps standard_fonts wasm iccs LICENSE web/images web/pdf_viewer.css web/pdf_viewer.mjs build/pdf.min.mjs build/pdf.worker.min.mjs; do cp -R "$tmp/pdfjs/package/$x" "$pj/$x"; done
f="$(get fsrs)"; unpack "$f" "$tmp/fsrs"; mkdir -p "$res/app/ui/vendor/fsrs"; cp "$tmp/fsrs/package/dist/index.umd.js" "$tmp/fsrs/package/LICENSE" "$res/app/ui/vendor/fsrs/"
f="$(get debugpy)"; unpack "$f" "$res/app/pylib"
f="$(get bpy-stubs)"; unpack "$f" "$res/app/stubs"
cp "$src/app/ui/icon.icns" "$res/codedesk.icns"
mv "$app/Contents/MacOS/Electron" "$app/Contents/MacOS/CodeDesk"
ver="$(plutil -extract version raw -o - "$src/app/package.json" 2>/dev/null || sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$src/app/package.json")"
for kv in CFBundleName=CodeDesk CFBundleDisplayName=CodeDesk CFBundleExecutable=CodeDesk CFBundleIdentifier=local.codedesk.app CFBundleIconFile=codedesk.icns "CFBundleShortVersionString=$ver" "CFBundleVersion=$ver"; do
  plutil -replace "${kv%%=*}" -string "${kv#*=}" "$app/Contents/Info.plist"
done
# 改过包内容后原签名失效，Apple 芯片要求至少有本机临时签名才能启动
codesign --force --deep --sign - "$app" 2>/dev/null
codesign --verify --deep "$app" || die '签名没有通过验证'
rm -rf "$dest"; mv "$app" "$dest"

say '2/4 C 和 C++'
if xcode-select -p >/dev/null 2>&1; then clang --version | head -1
else
  xcode-select --install >/dev/null 2>&1 || true
  echo '已请系统弹出“命令行开发者工具”的安装窗口，请点安装。C、C++ 和 Rust 都要用到它，装完后在软件的“环境”页点重新检测。'
fi

say '3/4 Rust 和 Python'
rust=''
for r in "$home/toolchains/rust/bin/rustc" "$HOME/.cargo/bin/rustc" /opt/homebrew/bin/rustc /usr/local/bin/rustc; do
  if [ -x "$r" ] && v="$("$r" --version 2>/dev/null)"; then
    minor="$(echo "$v" | sed -n 's/^rustc 1\.\([0-9]*\).*/\1/p')"
    if [ "${minor:-0}" -ge 85 ]; then rust="$v"; break; fi   # 2024 edition 需要 1.85
  fi
done
if [ -n "$rust" ]; then echo "已有 $rust"; else
  mkdir -p "$tmp/rust"
  for n in rustc cargo rust-std rustfmt; do
    f="$(get $n)"; unpack "$f" "$tmp/r-$n"
    for m in "$tmp/r-$n"/*/*/manifest.in; do d="$(dirname "$m")"; rm "$m"; cp -R "$d/." "$tmp/rust/"; done
    rm -rf "$tmp/r-$n"
  done
  rm -rf "$tmp/rust/share/doc" "$home/toolchains/rust"; mv "$tmp/rust" "$home/toolchains/rust"
  "$home/toolchains/rust/bin/rustc" --version
fi
py=''
for p in "$home/toolchains/python/bin/python3" /opt/homebrew/bin/python3 /usr/local/bin/python3 /Library/Frameworks/Python.framework/Versions/3.1[0-4]/bin/python3 "$HOME"/.pyenv/versions/3.1[0-4]*/bin/python3 "$HOME"/{miniconda3,anaconda3,miniforge3}/bin/python3; do
  if [ -x "$p" ] && "$p" -c 'import sys;sys.exit(not (3,10)<=sys.version_info[:2]<=(3,14))' 2>/dev/null; then py="$p"; break; fi
done
if [ -n "$py" ]; then echo "已有 $("$py" --version)：$py"; else
  f="$(get python)"; unpack "$f" "$tmp/py"; rm -rf "$home/toolchains/python"; mv "$tmp/py/python" "$home/toolchains/python"
  "$home/toolchains/python/bin/python3" --version
fi

# 智能提示用的组件。version 里记着校验值，升级时才重新下载
sum_of() { awk -v p="$plat" -v n="$1" '($1==p||$1=="all")&&$2==n{print $4}' "$src/install/packages.txt"; }
have() { [ "$(cat "$home/toolchains/$1/version" 2>/dev/null)" = "$(sum_of "$1")" ]; }
if ! have rust-src; then
  f="$(get rust-src)"; unpack "$f" "$tmp/rs"; rm -rf "$home/toolchains/rust-src"; mkdir -p "$home/toolchains/rust-src"
  mv "$tmp"/rs/*/rust-src/lib/rustlib/src/rust/library "$home/toolchains/rust-src/library"; sum_of rust-src > "$home/toolchains/rust-src/version"
fi
if ! have rust-analyzer; then
  f="$(get rust-analyzer)"; rm -rf "$home/toolchains/rust-analyzer"; mkdir -p "$home/toolchains/rust-analyzer/bin"
  gunzip -c "$f" > "$home/toolchains/rust-analyzer/bin/rust-analyzer"; chmod +x "$home/toolchains/rust-analyzer/bin/rust-analyzer"; rm -f "$f"
  "$home/toolchains/rust-analyzer/bin/rust-analyzer" --version && sum_of rust-analyzer > "$home/toolchains/rust-analyzer/version"
fi

if ! have codelldb; then
  f="$(get codelldb)"; ditto -x -k "$f" "$tmp/lldb"; rm -rf "$f" "$home/toolchains/codelldb"
  mv "$tmp/lldb/extension" "$home/toolchains/codelldb"; chmod +x "$home/toolchains/codelldb"/{adapter/codelldb,bin/*,lldb/bin/*}
  sum_of codelldb > "$home/toolchains/codelldb/version"
fi

say '4/4 自检'
rm -f "$home/data/selftest.json"
CODEDESK_HOME="$home" "$dest/Contents/MacOS/CodeDesk" --selftest >/dev/null 2>&1 & pid=$!
for _ in $(seq 180); do kill -0 $pid 2>/dev/null || break; sleep 1; done
kill $pid 2>/dev/null || true
if [ -f "$home/data/selftest.json" ]; then cat "$home/data/selftest.json"; echo; else echo '自检没有生成结果，请打开软件，在“环境”页点“全部自检”。'; fi
say "完成。程序：$dest"
echo "代码和进度：$home"
echo 'PyTorch 在软件的“环境”页点“安装 PyTorch”，会用上 Apple 芯片的 GPU。'
