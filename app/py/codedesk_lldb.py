"""加载到 CodeLLDB 里的小命令：列出当前栈帧能看到的变量，以及它们声明在哪个文件的哪一行。

C 和 C++ 的局部变量在执行到声明之前，内存里是随机内容。界面靠行号把这些变量标成“还没有赋值”，
也用文件名把标准库里的全局变量排除掉。
"""
import json

import lldb


def show(debugger, command, exe_ctx, result, internal_dict):
    frame = exe_ctx.frame
    folder = frame.GetLineEntry().GetFileSpec().GetDirectory()
    rows = []
    for value in frame.GetVariables(True, True, True, True):
        place = value.GetDeclaration()
        if place.GetFileSpec().GetDirectory() != folder:
            continue
        rows.append({
            "name": value.GetName(),
            "line": place.GetLine(),
            "file": place.GetFileSpec().GetFilename(),
            "param": value.GetValueType() == lldb.eValueTypeVariableArgument,
        })
    result.AppendMessage(f"CODEDESK-VARS {json.dumps(rows)} CODEDESK-END")


def __lldb_init_module(debugger, internal_dict):
    debugger.HandleCommand(f"command script add -o -f {__name__}.show codedesk_vars")
