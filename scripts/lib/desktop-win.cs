// 桌面录制的 Windows 系统接口，由 desktop-win.ps1 用 Add-Type 编译（Windows PowerShell 5.1 的编译器只支持 C# 5）。
// 对外的坐标一律是 DIP（物理像素 ÷ 缩放比例），与网页 screenX 的单位相同；进程设为 Per-Monitor V2 感知，
// Win32 与 UI Automation 拿到的都是物理像素，在这里换算。接多台显示器时只用主显示器：缩放比例取主显示器的 DPI，
// SendInput 的绝对坐标映射到主显示器，ddagrab 录主显示器对应的 DXGI 输出。
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

// DXGI 接口只声明用到的方法；前四个占位方法是 IDXGIObject 的，保持虚函数表顺序
[ComImport, Guid("7b7166ec-21c7-44ae-b21a-c9ae321ae369"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDXGIFactory {
  void SetPrivateData(); void SetPrivateDataInterface(); void GetPrivateData(); void GetParent();
  [PreserveSig] int EnumAdapters(uint index, out IDXGIAdapter adapter);
}

[ComImport, Guid("2411e7e1-12ac-4ccf-bd14-9798e8534dc0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDXGIAdapter {
  void SetPrivateData(); void SetPrivateDataInterface(); void GetPrivateData(); void GetParent();
  [PreserveSig] int EnumOutputs(uint index, out IDXGIOutput output);
}

[ComImport, Guid("ae02eedb-c735-4690-8d52-5a8dc20213aa"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDXGIOutput {
  void SetPrivateData(); void SetPrivateDataInterface(); void GetPrivateData(); void GetParent();
  [PreserveSig] int GetDesc(out DXGI_OUTPUT_DESC desc);
}

[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
struct DXGI_OUTPUT_DESC {
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
  public int L, T, R, B;
  public int AttachedToDesktop;
  public int Rotation;
  public IntPtr Monitor;
}

public static class TvWin {
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L; public int T; public int R; public int B; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit)] struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public INPUTUNION u; }
  delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr ctx);
  [DllImport("user32.dll")] static extern uint GetDpiForSystem();
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(POINT pt, uint flags);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint dpiX, out uint dpiY);
  [DllImport("dxgi.dll")] static extern int CreateDXGIFactory1(ref Guid iid, out IntPtr factory);
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint action, uint param, ref RECT r, uint winIni);
  [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr h, int index, StringBuilder info, int len, out int needed);
  [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr lParam);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int len);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hwnd);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out RECT r, int size);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);

  /** 辅助进程启动时调用一次：进程 DPI 感知必须在任何依赖 DPI 的调用之前设置 */
  public static bool Init() {
    bool ok = false;
    try { ok = SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
    if (!ok) ok = SetProcessDPIAware();
    Aware();
    return ok;
  }

  static void Aware() {
    try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
  }

  /** 主显示器的缩放比例。系统 DPI 是登录时的值，登录后改过缩放比例就和实际不符，只在 GetDpiForMonitor 不可用时使用 */
  static double Scale() {
    try {
      uint dx, dy;
      if (GetDpiForMonitor(MonitorFromPoint(new POINT(), 1), 0, out dx, out dy) == 0) return dx / 96.0;
    } catch (DllNotFoundException) { } catch (EntryPointNotFoundException) { }
    return GetDpiForSystem() / 96.0;
  }
  static int Px(double dip) { return (int)Math.Round(dip * Scale()); }
  static double Dip(double px) { return px / Scale(); }
  static double[] DipRect(System.Windows.Rect r) { return new double[] { Dip(r.X), Dip(r.Y), Dip(r.Width), Dip(r.Height) }; }

  /** 屏幕宽、高、工作区（去掉任务栏）上沿、下沿（DIP），缩放比例，显示器数量 */
  public static double[] Screen() {
    Aware();
    RECT wa = new RECT();
    SystemParametersInfo(0x0030, 0, ref wa, 0);
    return new double[] { Dip(GetSystemMetrics(0)), Dip(GetSystemMetrics(1)), Dip(wa.T), Dip(wa.B), Scale(), GetSystemMetrics(80) };
  }

  /** 主显示器在 DXGI 适配器 0 上的输出序号，即 ddagrab 的 output_idx（ffmpeg 默认在适配器 0 上建设备）。
   *  主显示器左上角是虚拟桌面原点，据此识别。适配器 0 上没有主显示器时返回 -1 */
  public static int PrimaryOutput() {
    Guid iid = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
    IntPtr p;
    if (CreateDXGIFactory1(ref iid, out p) != 0) return -1;
    IDXGIFactory f = (IDXGIFactory)Marshal.GetObjectForIUnknown(p);
    Marshal.Release(p);
    try {
      IDXGIAdapter a;
      if (f.EnumAdapters(0, out a) != 0) return -1;
      try {
        for (uint i = 0; ; i++) {
          IDXGIOutput o;
          if (a.EnumOutputs(i, out o) != 0) return -1;
          try {
            DXGI_OUTPUT_DESC d;
            if (o.GetDesc(out d) == 0 && d.AttachedToDesktop != 0 && d.L == 0 && d.T == 0) return (int)i;
          } finally { Marshal.ReleaseComObject(o); }
        }
      } finally { Marshal.ReleaseComObject(a); }
    } finally { Marshal.ReleaseComObject(f); }
  }

  /** 输入桌面不是 Default（锁屏、UAC 安全桌面）或打不开（非交互会话）时视为锁定 */
  public static bool Locked() {
    IntPtr h = OpenInputDesktop(0, false, 0x0001);
    if (h == IntPtr.Zero) return true;
    StringBuilder name = new StringBuilder(256);
    int needed;
    bool ok = GetUserObjectInformation(h, 2, name, name.Capacity * 2, out needed);
    CloseDesktop(h);
    return !ok || !string.Equals(name.ToString(), "Default", StringComparison.OrdinalIgnoreCase);
  }

  /** 防止系统睡眠和关闭显示器，随辅助进程退出失效。屏幕保护程序不受它控制 */
  public static bool KeepAwake() { return SetThreadExecutionState(0x80000000 | 0x1 | 0x2) != 0; }

  // ---------- 鼠标与键盘 ----------

  static void Send(INPUT[] a) {
    if (SendInput((uint)a.Length, a, Marshal.SizeOf(typeof(INPUT))) != a.Length)
      throw new InvalidOperationException("SendInput 被拒绝（错误码 " + Marshal.GetLastWin32Error() + "）：桌面已锁定，或目标窗口以管理员身份运行");
  }

  static INPUT Mouse(double x, double y, uint flags) {
    int w = GetSystemMetrics(0), h = GetSystemMetrics(1);
    INPUT i = new INPUT();
    i.type = 0;
    i.u.mi.dx = (int)Math.Round(Px(x) * 65535.0 / (w - 1));
    i.u.mi.dy = (int)Math.Round(Px(y) * 65535.0 / (h - 1));
    i.u.mi.dwFlags = flags | 0x0001 | 0x8000;
    return i;
  }

  public static double[] Where() {
    Aware();
    POINT p;
    GetCursorPos(out p);
    return new double[] { Dip(p.X), Dip(p.Y) };
  }

  public static bool Jump(double x, double y) {
    Aware();
    Send(new INPUT[] { Mouse(x, y, 0) });
    return true;
  }

  /** 缓动移动，曲线与 macOS 实现相同。光标在副屏上时从主显示器边缘出发：绝对坐标只映射到主显示器 */
  public static bool Glide(double x, double y, int ms) {
    Aware();
    double[] from = Where();
    from[0] = Math.Min(Math.Max(from[0], 0), Dip(GetSystemMetrics(0) - 1));
    from[1] = Math.Min(Math.Max(from[1], 0), Dip(GetSystemMetrics(1) - 1));
    int steps = Math.Max(2, (int)Math.Round(ms / 16.0));
    for (int i = 1; i <= steps; i++) {
      double k = (double)i / steps;
      double e = k < 0.5 ? 4 * k * k * k : 1 - Math.Pow(-2 * k + 2, 3) / 2;
      Send(new INPUT[] { Mouse(from[0] + (x - from[0]) * e, from[1] + (y - from[1]) * e, 0) });
      Thread.Sleep(Math.Max(1, ms / steps));
    }
    return true;
  }

  public static bool Click(double x, double y) {
    Aware();
    Send(new INPUT[] { Mouse(x, y, 0x0002) });
    Thread.Sleep(60);
    Send(new INPUT[] { Mouse(x, y, 0x0004) });
    return true;
  }

  public static bool Dbl(double x, double y) {
    Click(x, y);
    Thread.Sleep(90);
    return Click(x, y);
  }

  static INPUT KeyInput(ushort vk, ushort scan, uint flags) {
    INPUT i = new INPUT();
    i.type = 1;
    i.u.ki.wVk = vk;
    i.u.ki.wScan = scan;
    i.u.ki.dwFlags = flags;
    return i;
  }

  // Delete、方向键等属于扩展键，不带 KEYEVENTF_EXTENDEDKEY 会被当成小键盘上的键
  static uint Ext(int vk) { return (vk >= 0x21 && vk <= 0x2E) ? 0x0001u : 0u; }

  /** 按一次 vk；mods 是逗号分隔的修饰键虚拟键码，先按下、最后松开 */
  public static bool Key(int vk, string mods) {
    List<int> m = new List<int>();
    foreach (string s in (mods ?? "").Split(',')) if (s.Length > 0) m.Add(int.Parse(s));
    foreach (int k in m) { Send(new INPUT[] { KeyInput((ushort)k, 0, 0) }); Thread.Sleep(20); }
    Send(new INPUT[] { KeyInput((ushort)vk, 0, Ext(vk)) });
    Thread.Sleep(30);
    Send(new INPUT[] { KeyInput((ushort)vk, 0, Ext(vk) | 0x0002) });
    for (int j = m.Count - 1; j >= 0; j--) { Thread.Sleep(20); Send(new INPUT[] { KeyInput((ushort)m[j], 0, 0x0002) }); }
    return true;
  }

  /** 逐字输入。KEYEVENTF_UNICODE 直接送字符，不经过键盘布局 */
  public static bool Text(string s, int delayMs) {
    foreach (char c in s) {
      Send(new INPUT[] { KeyInput(0, c, 0x0004), KeyInput(0, c, 0x0004 | 0x0002) });
      Thread.Sleep(delayMs);
    }
    return true;
  }

  // ---------- 窗口 ----------

  static string ClassOf(IntPtr h) {
    StringBuilder sb = new StringBuilder(256);
    GetClassName(h, sb, sb.Capacity);
    return sb.ToString();
  }

  static uint PidOf(IntPtr h) {
    uint p;
    GetWindowThreadProcessId(h, out p);
    return p;
  }

  /** 可见顶层窗口里类名为 cls、满足 match、面积最大的一个 */
  static IntPtr Largest(string cls, Func<IntPtr, bool> match) {
    IntPtr best = IntPtr.Zero;
    long area = 0;
    EnumWindows(delegate (IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h) || ClassOf(h) != cls || !match(h)) return true;
      RECT r;
      GetWindowRect(h, out r);
      long a = (long)(r.R - r.L) * (r.B - r.T);
      if (a > area) { area = a; best = h; }
      return true;
    }, IntPtr.Zero);
    return best;
  }

  /** 进程 pid 的浏览器主窗口：有标题、没有 owner 的 Chrome_WidgetWin_1 */
  static IntPtr Browser(int pid) {
    IntPtr h = Largest("Chrome_WidgetWin_1", delegate (IntPtr w) {
      return PidOf(w) == pid && GetWindow(w, 4) == IntPtr.Zero && GetWindowTextLength(w) != 0;
    });
    if (h == IntPtr.Zero) throw new InvalidOperationException("找不到录制用 Chrome 的主窗口");
    return h;
  }

  /** 后台进程不能直接抢前台：先挂到当前前台窗口的输入队列上再切换 */
  public static bool Front(int pid) {
    Aware();
    IntPtr h = Browser(pid);
    if (IsIconic(h)) ShowWindow(h, 9);
    uint dummy;
    uint fg = GetWindowThreadProcessId(GetForegroundWindow(), out dummy);
    uint me = GetCurrentThreadId();
    bool attached = fg != 0 && fg != me && AttachThreadInput(me, fg, true);
    BringWindowToTop(h);
    bool ok = SetForegroundWindow(h);
    if (attached) AttachThreadInput(me, fg, false);
    return ok;
  }

  /** 窗口边界与可见边框的差（左、上、右、下，DIP）。Windows 10/11 的窗口四周有不可见的缩放边框 */
  public static double[] Insets(int pid) {
    Aware();
    IntPtr h = Browser(pid);
    RECT w, v;
    GetWindowRect(h, out w);
    if (DwmGetWindowAttribute(h, 9, out v, Marshal.SizeOf(typeof(RECT))) != 0) return new double[] { 0, 0, 0, 0 };
    return new double[] { Dip(v.L - w.L), Dip(v.T - w.T), Dip(w.R - v.R), Dip(w.B - v.B) };
  }

  // ---------- 地址栏 ----------

  static readonly Dictionary<int, AutomationElement> omni = new Dictionary<int, AutomationElement>();

  static AutomationElement Omni(int pid) {
    AutomationElement e;
    if (omni.TryGetValue(pid, out e)) {
      try { if (!e.Current.BoundingRectangle.IsEmpty) return e; } catch (ElementNotAvailableException) { }
    }
    AutomationElement win = AutomationElement.FromHandle(Browser(pid));
    Condition edit = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit);
    Condition named = new OrCondition(
      new PropertyCondition(AutomationElement.NameProperty, "地址和搜索栏"),
      new PropertyCondition(AutomationElement.NameProperty, "Address and search bar"));
    e = win.FindFirst(TreeScope.Descendants, new AndCondition(edit, named));
    if (e == null) e = win.FindFirst(TreeScope.Descendants, edit);
    if (e == null) throw new InvalidOperationException("找不到 Chrome 的地址栏");
    omni[pid] = e;
    return e;
  }

  public static double[] Omnibox(int pid) {
    Aware();
    return DipRect(Omni(pid).Current.BoundingRectangle);
  }

  public static string OmniboxValue(int pid) {
    return ((ValuePattern)Omni(pid).GetCurrentPattern(ValuePattern.Pattern)).Current.Value;
  }

  public static bool SetOmnibox(int pid, string value) {
    ((ValuePattern)Omni(pid).GetCurrentPattern(ValuePattern.Pattern)).SetValue(value);
    return true;
  }

  // ---------- 文件夹对话框（「加载未打包的扩展程序」弹出） ----------

  /** 对话框窗口不属于浏览器主进程 pid，按 owner 关联：owner 是 pid 的浏览器主窗口 */
  static IntPtr DialogHwnd(int pid) {
    return Largest("#32770", delegate (IntPtr h) {
      IntPtr owner = GetWindow(h, 4);
      return owner != IntPtr.Zero && PidOf(owner) == pid;
    });
  }

  public static double[] DialogRect(int pid) {
    Aware();
    IntPtr h = DialogHwnd(pid);
    if (h == IntPtr.Zero) return null;
    RECT r;
    GetWindowRect(h, out r);
    return new double[] { Dip(r.L), Dip(r.T), Dip(r.R - r.L), Dip(r.B - r.T) };
  }

  /** 对话框缩到 maxW×maxH 以内，放到 (x, y, boxW, boxH) 区域中间。返回调整后的位置和大小 */
  public static double[] FitDialog(int pid, double x, double y, double boxW, double boxH, double maxW, double maxH) {
    Aware();
    IntPtr h = DialogHwnd(pid);
    if (h == IntPtr.Zero) return null;
    RECT r;
    GetWindowRect(h, out r);
    double w = Math.Min(Dip(r.R - r.L), maxW), hh = Math.Min(Dip(r.B - r.T), maxH);
    SetWindowPos(h, IntPtr.Zero, Px(x + (boxW - w) / 2), Px(y + (boxH - hh) / 2), Px(w), Px(hh), 0x0004 | 0x0010);
    Thread.Sleep(200);
    return DialogRect(pid);
  }

  /** 在「文件夹」输入框里填入路径。找不到按名称匹配的输入框时，用对话框打开后获得焦点的输入框 */
  public static bool SetDialogFolder(int pid, string path) {
    IntPtr h = DialogHwnd(pid);
    if (h == IntPtr.Zero) return false;
    AutomationElement dlg = AutomationElement.FromHandle(h);
    AutomationElement box = null;
    foreach (AutomationElement e in dlg.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit))) {
      string n = e.Current.Name ?? "";
      if (n.StartsWith("文件夹") || n.StartsWith("Folder")) { box = e; break; }
    }
    if (box == null) {
      AutomationElement f = AutomationElement.FocusedElement;
      if (f != null && f.Current.ProcessId == PidOf(h) && f.Current.ControlType == ControlType.Edit) box = f;
    }
    if (box == null) return false;
    ((ValuePattern)box.GetCurrentPattern(ValuePattern.Pattern)).SetValue(path);
    return true;
  }

  /** 按钮中心所在的矩形（DIP）和匹配到的名称序号；names 用 | 分隔，依次尝试 */
  public static double[] DialogButton(int pid, string names) {
    Aware();
    IntPtr h = DialogHwnd(pid);
    if (h == IntPtr.Zero) return null;
    AutomationElement dlg = AutomationElement.FromHandle(h);
    string[] list = names.Split('|');
    for (int i = 0; i < list.Length; i++) {
      AutomationElement b = dlg.FindFirst(TreeScope.Descendants, new AndCondition(
        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
        new PropertyCondition(AutomationElement.NameProperty, list[i])));
      if (b == null) continue;
      double[] r = DipRect(b.Current.BoundingRectangle);
      return new double[] { r[0], r[1], r[2], r[3], i };
    }
    return null;
  }
}
