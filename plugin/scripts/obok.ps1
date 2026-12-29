# Ustawia Windows Terminal na lewej, a Chrome na prawej polowie ekranu. -Proba tylko pokazuje, co by zrobil.
param([switch]$Proba)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Okno {
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int s, bool r);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[void][Okno]::SetProcessDPIAware()
$t = Get-Process WindowsTerminal -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
$c = Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $t) { 'Nie znalazlem okna Windows Terminal.'; exit 1 }
if (-not $c) { 'Najpierw otworz Chrome.'; exit 1 }
$e = [System.Windows.Forms.Screen]::FromHandle($t.MainWindowHandle).WorkingArea
$pol = [int]($e.Width / 2)
if ($Proba) { "terminal $($t.Id), chrome $($c.Id), ekran $($e.Width)x$($e.Height), polowa $pol"; exit 0 }
foreach ($o in @(@($t, $e.X), @($c, ($e.X + $pol)))) {
  [void][Okno]::ShowWindow($o[0].MainWindowHandle, 9)
  [void][Okno]::MoveWindow($o[0].MainWindowHandle, $o[1], $e.Y, $pol, $e.Height, $true)
}
'Terminal po lewej, Chrome po prawej.'
