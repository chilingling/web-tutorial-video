# 桌面录制的 Windows 辅助进程，由 desktop-win.mjs 启动并常驻：编译 desktop-win.cs，然后逐行读取 JSON 请求、逐行输出 JSON 结果。
# 请求 {"id": 1, "op": "Glide", "args": [x, y, ms]}：op 是 TvWin 的静态方法名，或下面单独处理的 chromePid、policies。
# 启动方式是 -EncodedCommand 加 ScriptBlock，不受执行策略限制；$TvCsPath 由启动命令设置。
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

function Send-Line($obj) {
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
}

function Inner-Message($err) {
  $e = $err.Exception
  while ($e.InnerException) { $e = $e.InnerException }
  $e.Message
}

try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
  $refs = @(
    [System.Windows.Automation.AutomationElement].Assembly.Location,
    [System.Windows.Automation.ControlType].Assembly.Location,
    [System.Windows.Rect].Assembly.Location
  )
  Add-Type -TypeDefinition ([IO.File]::ReadAllText($TvCsPath)) -ReferencedAssemblies $refs
  $aware = [TvWin]::Init()
} catch {
  Send-Line @{ ready = $false; error = (Inner-Message $_); languageMode = $ExecutionContext.SessionState.LanguageMode.ToString() }
  exit 1
}
Send-Line @{ ready = $true; dpiAware = $aware }

# 录制用 Chrome 的主进程：命令行里带本次的用户目录，并且不是 --type= 子进程
function Get-ChromePid($dir) {
  $p = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($dir) -and -not $_.CommandLine.Contains('--type=') } |
    Select-Object -First 1
  if ($p) { [int]$p.ProcessId } else { 0 }
}

# 会挡住桌面录制的 Chrome 策略。只读取策略名、取值和扩展 ID
function Get-ChromePolicies {
  $out = @{}
  foreach ($hive in 'HKLM', 'HKCU') {
    $key = "${hive}:\Software\Policies\Google\Chrome"
    if (-not (Test-Path $key)) { continue }
    $p = Get-ItemProperty $key
    $e = @{}
    foreach ($n in 'DeveloperToolsAvailability', 'RemoteDebuggingAllowed', 'ExtensionDeveloperModeSettings') {
      if ($null -ne $p.$n) { $e[$n] = $p.$n }
    }
    foreach ($list in 'ExtensionInstallForcelist', 'ExtensionInstallBlocklist', 'ExtensionInstallAllowlist') {
      $lk = Join-Path $key $list
      if (Test-Path $lk) {
        $lp = Get-ItemProperty $lk
        $e[$list] = @($lp.PSObject.Properties | Where-Object { $_.Name -match '^\d+$' } | ForEach-Object { ([string]$_.Value -split ';')[0] })
      }
    }
    if ($p.ExtensionSettings) {
      try {
        $j = $p.ExtensionSettings | ConvertFrom-Json
        $s = @{}
        foreach ($prop in $j.PSObject.Properties) { $s[$prop.Name] = [string]$prop.Value.installation_mode }
        $e['ExtensionSettings'] = $s
      } catch {}
    }
    $out[$hive] = $e
  }
  $out
}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $id = $null
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $a = @($req.args)
    if ($req.op -eq 'chromePid') { $v = Get-ChromePid $a[0] }
    elseif ($req.op -eq 'policies') { $v = Get-ChromePolicies }
    else {
      $m = [TvWin].GetMethod($req.op)
      if (-not $m) { throw "未定义的操作 $($req.op)" }
      $ps = $m.GetParameters()
      $conv = New-Object 'object[]' $ps.Count
      for ($i = 0; $i -lt $ps.Count; $i++) { $conv[$i] = [Convert]::ChangeType($a[$i], $ps[$i].ParameterType) }
      $v = $m.Invoke($null, $conv)
    }
    Send-Line @{ id = $id; ok = $true; v = $v }
  } catch {
    Send-Line @{ id = $id; ok = $false; error = (Inner-Message $_) }
  }
}
