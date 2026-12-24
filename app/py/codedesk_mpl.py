"""matplotlib 后端：把图交给 CodeDesk 的“图像”页，不弹窗口。

CodeDesk 运行 Python 时设置 MPLBACKEND=module://codedesk_mpl，matplotlib 会自动加载本文件。
- plt.show()       保存当前所有图，然后关闭它们，等同于看完窗口后关掉
- 忘了写 show()    程序结束时自动补上
- plt.pause()、交互模式、FuncAnimation   在同一张图上连续更新
- IPython 的 display(fig) 与 clear_output(wait=True)   《动手学深度学习》的训练曲线靠它们刷新
"""
import atexit
import itertools
import os
import sys
import time

import matplotlib
from matplotlib import font_manager
from matplotlib._pylab_helpers import Gcf
from matplotlib.backend_bases import FigureManagerBase, TimerBase
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

_DIR = os.environ.get("CODEDESK_FIG_DIR", ".")
_seq = itertools.count(1)
_timers = []


def _write(fig, live=False):
    """把图写成 PNG。每张图固定用一个文件名，重复写入就是刷新。"""
    slot = getattr(fig, "_codedesk_slot", None)
    if slot is None:
        slot = fig._codedesk_slot = next(_seq)
    path = os.path.join(_DIR, f"{slot:03d}.png")
    tmp = path + ".tmp"
    try:
        if live:  # 动画帧直接取画布内容，blit 模式下只有画布里才有动画对象
            import numpy as np
            from PIL import Image
            Image.fromarray(np.asarray(fig.canvas.buffer_rgba())).save(tmp, format="png", compress_level=1)
        else:
            FigureCanvasAgg.print_figure(fig.canvas, tmp, format="png", dpi=max(fig.dpi, 150), facecolor=fig.get_facecolor())
        os.replace(tmp, path)
    except PermissionError:
        pass  # Windows 上界面恰好在读这个文件，下一次刷新会补上
    fig._codedesk_shown = True


class _Timer(TimerBase):
    """没有窗口系统时的定时器，由 show() 和 pause() 里的循环驱动。"""

    def _timer_start(self):
        self._due = time.monotonic() + self.interval / 1000
        if self not in _timers:
            _timers.append(self)

    def _timer_stop(self):
        if self in _timers:
            _timers.remove(self)

    def _timer_set_interval(self):
        self._due = time.monotonic() + self.interval / 1000


def _spin(until=None):
    """依次触发到期的定时器。until 为 None 时一直跑到没有定时器为止。"""
    while _timers and (until is None or time.monotonic() < until):
        t = min(_timers, key=lambda x: x._due)
        wait = t._due - time.monotonic()
        if until is not None:
            wait = min(wait, until - time.monotonic())
        if wait > 0:
            time.sleep(wait)
        if time.monotonic() < t._due:
            continue
        for func, _args, _kw in t.callbacks:
            anim = getattr(func, "__self__", None)
            if until is None and getattr(anim, "_repeat", False) is True:
                anim._repeat = False  # 没有窗口可关，放完一遍就继续执行后面的代码
        t._due = time.monotonic() + t.interval / 1000
        t._on_timer()
        if t._single:
            t.stop()
        for m in Gcf.get_all_fig_managers():
            _write(m.canvas.figure, live=True)


class FigureCanvas(FigureCanvasAgg):
    def new_timer(self, interval=None, callbacks=None):
        return _Timer(interval=interval, callbacks=callbacks)

    def start_event_loop(self, timeout=0):  # plt.pause 走这里
        end = time.monotonic() + (timeout or 0)
        _spin(end)
        time.sleep(max(0, end - time.monotonic()))


class FigureManager(FigureManagerBase):
    def show(self):
        _write(self.canvas.figure)


FigureCanvas.manager_class = FigureManager


def show(*_args, block=None, **_kw):
    managers = Gcf.get_all_fig_managers()
    if block is None:
        block = not matplotlib.is_interactive()
    for m in managers:
        if block and hasattr(m.canvas.figure, "_codedesk_shown"):
            del m.canvas.figure._codedesk_shown
        m.canvas.draw()  # 触发 draw_event，FuncAnimation 在此时启动定时器
        _write(m.canvas.figure)
    if block:
        _spin()
        Gcf.destroy_all()


def _at_exit():
    for m in Gcf.get_all_fig_managers():
        fig = m.canvas.figure
        if fig.axes and not getattr(fig, "_codedesk_shown", False):
            _write(fig)


atexit.register(_at_exit)


def _chinese_font():
    """默认字体没有汉字，会画成方框。在字体列表末尾补一个系统里的中文字体，只在缺字时才用到它。"""
    rc = matplotlib.rcParams
    wanted = ("Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Heiti TC", "Noto Sans CJK SC", "Noto Sans CJK JP", "WenQuanYi Zen Hei", "SimHei", "Yu Gothic")
    if set(wanted) & {*rc["font.family"], *rc["font.sans-serif"]}:
        return
    have = {f.name for f in font_manager.fontManager.ttflist}
    found = next((n for n in wanted if n in have), None)
    if found:
        rc["font.family"] = [*rc["font.family"], found]


def _hook_ipython():
    """在普通脚本里，IPython 的 display(fig) 只会打印 Figure(...)。改为送到图像页。"""
    mod = sys.modules.get("IPython.display")
    if mod is None or getattr(mod, "_codedesk", False):
        return
    real, real_clear, state = mod.display, mod.clear_output, {"clear": False, "last": None}

    def display(*objs, **kw):
        rest = [o for o in objs if not isinstance(o, Figure)]
        for fig in objs:
            if isinstance(fig, Figure):
                if state["clear"] and state["last"] is not None:
                    fig._codedesk_slot = state["last"]
                state["clear"] = False
                _write(fig)
                state["last"] = fig._codedesk_slot
        if rest or not objs:
            real(*rest, **kw)

    def clear_output(wait=False):
        state["clear"] = True
        if state["last"] is None:
            real_clear(wait)

    mod.display, mod.clear_output, mod._codedesk = display, clear_output, True


_chinese_font()
_hook_ipython()
