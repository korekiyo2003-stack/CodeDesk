#!/bin/bash
# 一条命令安装或更新 CodeDesk（Mac）：
#   curl -fsSL https://raw.githubusercontent.com/korekiyo2003-stack/CodeDesk/main/install/get.sh | bash
# 取得最新源码到临时文件夹，运行 install/mac.sh，结束后删除临时文件夹。
set -euo pipefail
main() {
  [ "$(uname -s)" = Darwin ] || { echo '这条命令只用于 macOS，其他系统见 README。' >&2; exit 1; }
  local tmp; tmp="$(mktemp -d)"
  # 路径在此处写入 trap，函数返回后仍能清理
  # shellcheck disable=SC2064
  trap "rm -rf '$tmp'" EXIT
  echo '下载 CodeDesk 源码'
  curl -fsSL --retry 3 https://codeload.github.com/korekiyo2003-stack/CodeDesk/tar.gz/refs/heads/main -o "$tmp/src.tgz"
  mkdir "$tmp/src"; tar -xzf "$tmp/src.tgz" -C "$tmp/src" --strip-components 1
  bash "$tmp/src/install/mac.sh" </dev/null
}
# 整个文件下载完才会执行到这一行，网络中断时不会只跑一半
main
