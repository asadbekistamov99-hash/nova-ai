# Long-lived companion of NOVA AI for what Electron cannot reach: media
# sessions, volume, microphone mute, theme and fullscreen state.
# Reads one JSON command per line from stdin, writes one JSON message per line.
# Runs in Windows PowerShell 5.1, so the C# below keeps to version 5.
# With -Restore it only puts back how Windows looked before NOVA AI, and ends.
param([int]$Owner, [string]$Data, [switch]$Restore)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }

Add-Type -TypeDefinition @'
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Nova {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnumerator { }

  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int flow, int state, out IDeviceCollection list);
    [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IDevice device);
  }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDeviceCollection {
    [PreserveSig] int GetCount(out int count);
    [PreserveSig] int Item(int index, out IDevice device);
  }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevice {
    [PreserveSig] int Activate(ref Guid iid, int context, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
  }
  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IEndpointVolume {
    [PreserveSig] int RegisterControlChangeNotify(IntPtr n);
    [PreserveSig] int UnregisterControlChangeNotify(IntPtr n);
    [PreserveSig] int GetChannelCount(out int count);
    [PreserveSig] int SetMasterVolumeLevel(float level, ref Guid context);
    [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid context);
    [PreserveSig] int GetMasterVolumeLevel(out float level);
    [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
    [PreserveSig] int SetChannelVolumeLevel(int channel, float level, ref Guid context);
    [PreserveSig] int SetChannelVolumeLevelScalar(int channel, float level, ref Guid context);
    [PreserveSig] int GetChannelVolumeLevel(int channel, out float level);
    [PreserveSig] int GetChannelVolumeLevelScalar(int channel, out float level);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISessionManager {
    [PreserveSig] int GetAudioSessionControl(IntPtr id, int flags, out IntPtr control);
    [PreserveSig] int GetSimpleAudioVolume(IntPtr id, int flags, out IntPtr volume);
    [PreserveSig] int GetSessionEnumerator(out ISessionEnumerator list);
  }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISessionEnumerator {
    [PreserveSig] int GetCount(out int count);
    [PreserveSig] int GetSession(int index, [MarshalAs(UnmanagedType.IUnknown)] out object session);
  }
  [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISessionControl {
    [PreserveSig] int GetState(out int state);
    [PreserveSig] int GetDisplayName(out IntPtr name);
    [PreserveSig] int SetDisplayName(IntPtr name, IntPtr context);
    [PreserveSig] int GetIconPath(out IntPtr path);
    [PreserveSig] int SetIconPath(IntPtr path, IntPtr context);
    [PreserveSig] int GetGroupingParam(out Guid group);
    [PreserveSig] int SetGroupingParam(IntPtr group, IntPtr context);
    [PreserveSig] int RegisterAudioSessionNotification(IntPtr n);
    [PreserveSig] int UnregisterAudioSessionNotification(IntPtr n);
    [PreserveSig] int GetSessionIdentifier(out IntPtr id);
    [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr id);
    [PreserveSig] int GetProcessId(out int pid);
    [PreserveSig] int IsSystemSoundsSession();
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleVolume {
    [PreserveSig] int SetMasterVolume(float level, ref Guid context);
    [PreserveSig] int GetMasterVolume(out float level);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }

  public class AppVolume { public int Pid; public double Volume; public bool Muted; }

  public static class Sound {
    const int Render = 0, Capture = 1, Active = 1, All = 23;
    static Guid none = Guid.Empty;

    static IDeviceEnumerator Devices() { return (IDeviceEnumerator)new DeviceEnumerator(); }
    static T Get<T>(IDevice device) where T : class {
      Guid iid = typeof(T).GUID; object o;
      return device.Activate(ref iid, All, IntPtr.Zero, out o) == 0 ? o as T : null;
    }
    static IDevice Speaker() {
      IDevice d;
      return Devices().GetDefaultAudioEndpoint(Render, 1, out d) == 0 ? d : null;
    }
    static List<IEndpointVolume> Mics() {
      var found = new List<IEndpointVolume>(); IDeviceCollection list; int n;
      if (Devices().EnumAudioEndpoints(Capture, Active, out list) != 0 || list.GetCount(out n) != 0) return found;
      for (int i = 0; i < n; i++) {
        IDevice d; if (list.Item(i, out d) != 0) continue;
        var v = Get<IEndpointVolume>(d); if (v != null) found.Add(v);
      }
      return found;
    }
    /// Volume 0..1, or -1 when the computer has no speaker.
    public static double Volume() {
      var d = Speaker(); if (d == null) return -1;
      var v = Get<IEndpointVolume>(d); float level;
      return v != null && v.GetMasterVolumeLevelScalar(out level) == 0 ? level : -1;
    }
    public static bool Muted() {
      var d = Speaker(); if (d == null) return false;
      var v = Get<IEndpointVolume>(d); bool m;
      return v != null && v.GetMute(out m) == 0 && m;
    }
    public static void SetVolume(double level) {
      var d = Speaker(); if (d == null) return;
      var v = Get<IEndpointVolume>(d);
      if (v != null) v.SetMasterVolumeLevelScalar((float)Math.Max(0, Math.Min(1, level)), ref none);
    }
    public static void SetMuted(bool on) {
      var d = Speaker(); if (d == null) return;
      var v = Get<IEndpointVolume>(d); if (v != null) v.SetMute(on, ref none);
    }
    /// -1 no microphone, 0 on, 1 muted (every microphone).
    public static int Mic() {
      var mics = Mics(); if (mics.Count == 0) return -1;
      foreach (var v in mics) { bool m; if (v.GetMute(out m) == 0 && !m) return 0; }
      return 1;
    }
    public static void SetMic(bool muted) { foreach (var v in Mics()) v.SetMute(muted, ref none); }

    static List<KeyValuePair<int, ISimpleVolume>> Sessions() {
      var found = new List<KeyValuePair<int, ISimpleVolume>>();
      var d = Speaker(); if (d == null) return found;
      var m = Get<ISessionManager>(d); ISessionEnumerator list; int n;
      if (m == null || m.GetSessionEnumerator(out list) != 0 || list.GetCount(out n) != 0) return found;
      for (int i = 0; i < n; i++) {
        object s; if (list.GetSession(i, out s) != 0) continue;
        var c = s as ISessionControl; var v = s as ISimpleVolume; int pid, state;
        if (c == null || v == null || c.IsSystemSoundsSession() == 0) continue;
        if (c.GetState(out state) != 0 || state == 2 || c.GetProcessId(out pid) != 0) continue;
        found.Add(new KeyValuePair<int, ISimpleVolume>(pid, v));
      }
      return found;
    }
    public static AppVolume[] Apps() {
      var found = new List<AppVolume>();
      foreach (var s in Sessions()) {
        float level; bool muted;
        if (s.Value.GetMasterVolume(out level) == 0 && s.Value.GetMute(out muted) == 0)
          found.Add(new AppVolume { Pid = s.Key, Volume = level, Muted = muted });
      }
      return found.ToArray();
    }
    public static void SetApp(int pid, double level) {
      foreach (var s in Sessions()) if (s.Key == pid) s.Value.SetMasterVolume((float)Math.Max(0, Math.Min(1, level)), ref none);
    }
  }

  public static class Shell {
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out int pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder name, int max);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out Box box);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr w, uint flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [StructLayout(LayoutKind.Sequential)] struct Box { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct MonitorInfo { public int Size; public Box All, Work; public uint Flags; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessageTimeout(IntPtr w, uint msg, IntPtr wp, string lp, uint flags, uint ms, out IntPtr result);
    /// The desktop, the taskbar and their helpers: as large as the screen, but nothing the notch should make room for.
    static bool OfWindows(string kind) {
      switch (kind) {
        case "": case "Progman": case "WorkerW": case "Shell_TrayWnd": case "Shell_SecondaryTrayWnd": case "Windows.UI.Core.CoreWindow":
        case "XamlExplorerHostIslandWindow": case "MultitaskingViewFrame": case "ForegroundStaging": case "TaskListThumbnailWnd": return true;
        default: return false;
      }
    }
    /// 2: a game, video or presentation covers the main screen. 1: the desktop is in front. 3: NOVA AI itself. 0: any other window.
    /// Windows' own "busy" answer is not enough, it is also given on the plain desktop.
    public static int Front(int owner) {
      int state; if (SHQueryUserNotificationState(out state) == 0 && state == 3) return 2; // a game that has the screen for itself
      IntPtr w = GetForegroundWindow(); if (w == IntPtr.Zero) return 1;
      int pid; GetWindowThreadProcessId(w, out pid); if (pid == owner) return 3;
      var name = new StringBuilder(128); GetClassName(w, name, 128);
      if (OfWindows(name.ToString())) return 1;
      Box b; var m = new MonitorInfo(); m.Size = Marshal.SizeOf(typeof(MonitorInfo));
      if (!GetWindowRect(w, out b) || !GetMonitorInfo(MonitorFromWindow(w, 2), ref m) || (m.Flags & 1) == 0) return 0;
      return b.Left <= m.All.Left && b.Top <= m.All.Top && b.Right >= m.All.Right && b.Bottom >= m.All.Bottom ? 2 : 0;
    }
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SystemParametersInfo(uint action, uint p, string value, uint flags);
    [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")] static extern bool SystemParametersValue(uint action, uint p, IntPtr value, uint flags);
    [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")] static extern bool SystemParametersRead(uint action, uint p, out int value, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr LoadImage(IntPtr module, string name, uint type, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern bool SetSystemCursor(IntPtr cursor, uint id);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string kind, string title);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern IntPtr SetWindowLongPtr(IntPtr w, int index, IntPtr value);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int cx, int cy, uint flags);

    public static bool Wallpaper(string file) { return SystemParametersInfo(20, 0, file, 3); }
    public static int MouseSpeed() { int v; return SystemParametersRead(112, 0, out v, 0) ? v : 0; }
    public static void SetMouseSpeed(int v) { SystemParametersValue(113, 0, (IntPtr)v, 3); }
    /// For this session only: Windows' own pointers are not overwritten. Takes .cur and .ani.
    public static void Cursor(uint id, string file, int size) {
      IntPtr c = LoadImage(IntPtr.Zero, file, 2, size, size, 0x10);
      if (c != IntPtr.Zero) SetSystemCursor(c, id); // Windows owns the handle from here on
    }
    public static void ResetCursor() { SystemParametersValue(87, 0, IntPtr.Zero, 0); }
    /// Belongs to the desktop: under every window, and still there after Win+D.
    public static void PinToDesktop(long w) {
      SetWindowLongPtr((IntPtr)w, -8, FindWindow("Progman", null));
      SetWindowPos((IntPtr)w, (IntPtr)1, 0, 0, 0, 0, 0x13);
    }
    public static void ThemeChanged() {
      IntPtr r; SendMessageTimeout((IntPtr)0xffff, 0x1A, IntPtr.Zero, "ImmersiveColorSet", 2, 500, out r);
    }
  }

  public static class Input {
    public static readonly ConcurrentQueue<string> Lines = new ConcurrentQueue<string>();
    public static readonly AutoResetEvent Arrived = new AutoResetEvent(false);
    public static volatile bool Closed;
    public static void Start() {
      var t = new Thread(delegate() {
        var r = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8);
        string line;
        while ((line = r.ReadLine()) != null) { Lines.Enqueue(line); Arrived.Set(); }
        Closed = true; Arrived.Set();
      });
      t.IsBackground = true; t.Start();
    }
  }
}
'@

function Send($message) { [Console]::Out.WriteLine((ConvertTo-Json $message -Compress -Depth 5)); [Console]::Out.Flush() }

# --- how Windows looked before NOVA AI changed it, for the day the app is removed
$themeKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$desktopKey = 'HKCU:\Control Panel\Desktop'
function Test-Ours([string]$picture) { [bool]$Data -and $picture.StartsWith($Data.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase) }
function Get-Before {
  try { $b = Get-Content -LiteralPath (Join-Path $Data 'before.json') -Raw -Encoding UTF8 | ConvertFrom-Json; if ($b) { return $b } } catch { }
  New-Object PSObject
}
function Save-Before([string]$name, $value) {
  if (-not $Data) { return }
  try {
    $b = Get-Before
    $b | Add-Member -NotePropertyName $name -NotePropertyValue $value -Force
    [IO.File]::WriteAllText((Join-Path $Data 'before.json'), (ConvertTo-Json $b -Depth 4))
  } catch { }
}
function Restore-Look {
  # The pointers first: they are only replaced for this session, Windows still has its own.
  try { [Nova.Shell]::ResetCursor() } catch { }
  $b = Get-Before
  try {
    # A picture chosen in Windows since then stays.
    if (Test-Ours (Get-ItemProperty $desktopKey).WallPaper) {
      $copy = Join-Path $Data 'previous-wallpaper.jpg'
      $plain = Join-Path $env:SystemRoot 'Web\Wallpaper\Windows\img0.jpg'
      $known = $null -ne $b.wallpaper
      $picture = if ($known -and $b.wallpaper -eq '') { '' } # a plain colour
        elseif ($known -and $b.wallpaper -notlike '*\TranscodedWallpaper' -and (Test-Path -LiteralPath $b.wallpaper)) { $b.wallpaper }
        elseif (Test-Path -LiteralPath $copy) { $copy }
        elseif (Test-Path -LiteralPath $plain) { $plain }
        else { '' }
      $null = [Nova.Shell]::Wallpaper($picture)
    }
  } catch { }
  try { if ($b.speed -and [Nova.Shell]::MouseSpeed() -eq $b.speed.set) { [Nova.Shell]::SetMouseSpeed([int]$b.speed.was) } } catch { }
  try {
    if ($b.theme -and (Get-ItemProperty $themeKey).AppsUseLightTheme -eq $b.theme.set) {
      Set-ItemProperty $themeKey AppsUseLightTheme ([int]$b.theme.apps) -Type DWord
      Set-ItemProperty $themeKey SystemUsesLightTheme ([int]$b.theme.system) -Type DWord
      [Nova.Shell]::ThemeChanged()
    }
  } catch { }
  try { Remove-Item -LiteralPath (Join-Path $Data 'before.json') -Force -ErrorAction SilentlyContinue } catch { }
}
if ($Restore) { Restore-Look; exit }

# --- media sessions (Windows 10 1809 and later)
$manager = $null
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  } | Select-Object -First 1
  function Await($operation, $type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
    if ($task.Wait(2000)) { $task.Result }
  }
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $manager = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  $toStream = [System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
} catch { Send @{ t = 'log'; text = "media: $($_.Exception.Message)" } }

$script:track = ''
$script:artTries = 0
function Get-Media {
  if (-not $manager) { return $null }
  $session = $manager.GetCurrentSession()
  if (-not $session) { $script:track = ''; return $null }
  $p = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  if (-not $p -or -not $p.Title) { return $null }
  $info = $session.GetPlaybackInfo()
  $line = $session.GetTimelineProperties()
  $playing = "$($info.PlaybackStatus)" -eq 'Playing'
  $position = $line.Position.TotalSeconds
  $length = $line.EndTime.TotalSeconds
  if ($playing -and $line.LastUpdatedTime.Year -gt 2000) {
    $position += ([DateTimeOffset]::Now - $line.LastUpdatedTime).TotalSeconds
    if ($length -gt 0) { $position = [Math]::Min($position, $length) }
  }
  $key = "$($p.Title)|$($p.Artist)|$($session.SourceAppUserModelId)"
  if ($key -ne $script:track) { $script:track = $key; $script:artTries = 0; Send @{ t = 'art'; data = $null } }
  # Players often add the cover a moment after the title.
  if ($script:artTries -ge 0 -and $script:artTries -lt 5) {
    $script:artTries++
    try {
      if ($p.Thumbnail) {
        $source = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        $stream = $toStream.Invoke($null, @($source))
        $memory = New-Object System.IO.MemoryStream
        $stream.CopyTo($memory)
        if ($memory.Length -gt 0 -and $memory.Length -lt 4MB) {
          Send @{ t = 'art'; data = [Convert]::ToBase64String($memory.ToArray()) }
          $script:artTries = -1
        }
        $stream.Dispose()
      }
    } catch { }
  }
  @{ title = $p.Title; artist = $p.Artist; app = $session.SourceAppUserModelId; playing = $playing
     position = [Math]::Round($position, 1); length = [Math]::Round($length, 1); canSeek = [bool]$info.Controls.IsPlaybackPositionEnabled }
}

$mixer = $false
function Send-State {
  $state = @{ t = 'state'; volume = -1; muted = $false; mic = -1; dark = $false; fullscreen = $false; desktop = $false; media = $null }
  try { $state.volume = [Math]::Round([Nova.Sound]::Volume(), 3); $state.muted = [Nova.Sound]::Muted(); $state.mic = [Nova.Sound]::Mic() } catch { }
  try { $state.dark = (Get-ItemProperty $themeKey).AppsUseLightTheme -eq 0 } catch { }
  try { $front = [Nova.Shell]::Front($Owner); $state.fullscreen = $front -eq 2; if ($front -ne 3) { $script:desktop = $front -eq 1 }; $state.desktop = $script:desktop } catch { }
  try { $state.media = Get-Media } catch { }
  if ($mixer) {
    $state.apps = @([Nova.Sound]::Apps() | ForEach-Object {
      $process = Get-Process -Id $_.Pid -ErrorAction SilentlyContinue
      if ($process) { @{ pid = $_.Pid; name = $process.ProcessName; volume = [Math]::Round($_.Volume, 3); muted = $_.Muted } }
    })
  }
  Send $state
  $script:quiet = -not $mixer -and -not ($state.media -and $state.media.playing)
}

function Invoke-Command2($c) {
  $session = if ($manager) { $manager.GetCurrentSession() }
  switch ($c.c) {
    'toggle' { if ($session) { $null = Await ($session.TryTogglePlayPauseAsync()) ([bool]) } }
    'next' { if ($session) { $null = Await ($session.TrySkipNextAsync()) ([bool]) } }
    'previous' { if ($session) { $null = Await ($session.TrySkipPreviousAsync()) ([bool]) } }
    'seek' { if ($session) { $null = Await ($session.TryChangePlaybackPositionAsync([long]([double]$c.v * 10000000))) ([bool]) } }
    'volume' { [Nova.Sound]::SetVolume([double]$c.v) }
    'mute' { [Nova.Sound]::SetMuted([bool]$c.v) }
    'mic' { [Nova.Sound]::SetMic([bool]$c.v) }
    'app' { [Nova.Sound]::SetApp([int]$c.pid, [double]$c.v) }
    'watch' { $script:watch = [bool]$c.v }
    'pin' { [Nova.Shell]::PinToDesktop([long]$c.v) }
    'speed' {
      $now = [Nova.Shell]::MouseSpeed()
      $was = (Get-Before).speed
      $was = if ($was -and $was.set -eq $now) { $was.was } else { $now }
      Save-Before 'speed' @{ was = $was; set = [int]$c.v }
      [Nova.Shell]::SetMouseSpeed([int]$c.v)
    }
    'cursor' {
      [Nova.Shell]::ResetCursor()
      $script:cursor = [bool]$c.files
      if ($c.files) { foreach ($f in $c.files.PSObject.Properties) { [Nova.Shell]::Cursor([uint32]$f.Name, $f.Value, [int]$c.size) } }
    }
    'wallpaper' {
      $ok = $false
      try {
        # The picture that was there before NOVA AI's first one can be brought back.
        $now = [string](Get-ItemProperty $desktopKey).WallPaper
        if (-not (Test-Ours $now)) { Save-Before 'wallpaper' $now }
        $copy = Join-Path $env:APPDATA 'Microsoft\Windows\Themes\TranscodedWallpaper'
        if ($c.path -ne $c.backup -and $now -and $now -ne $c.backup -and -not $now.StartsWith($c.folder) -and (Test-Path -LiteralPath $copy)) { Copy-Item -LiteralPath $copy $c.backup -Force }
        $ok = [Nova.Shell]::Wallpaper($c.path)
      } catch { Send @{ t = 'log'; text = "wallpaper: $($_.Exception.Message)" } }
      Send @{ t = 'wallpaper'; ok = $ok }
    }
    'mixer' { $script:mixer = [bool]$c.v }
    'dark' {
      $light = if ($c.v) { 0 } else { 1 }
      $now = Get-ItemProperty $themeKey
      $was = (Get-Before).theme
      $was = if ($was -and $was.set -eq $now.AppsUseLightTheme) { $was } else { @{ apps = [int]($now.AppsUseLightTheme -ne 0); system = [int]($now.SystemUsesLightTheme -ne 0) } }
      Save-Before 'theme' @{ apps = $was.apps; system = $was.system; set = $light }
      Set-ItemProperty $themeKey AppsUseLightTheme $light -Type DWord
      Set-ItemProperty $themeKey SystemUsesLightTheme $light -Type DWord
      [Nova.Shell]::ThemeChanged()
    }
  }
}

[Nova.Input]::Start()
$watch = $true
$desktop = $true
$cursor = $false
$speed = try { [Nova.Shell]::MouseSpeed() } catch { 0 }
Send @{ t = 'ready'; media = [bool]$manager; mouseSpeed = $speed }
try { while (-not [Nova.Input]::Closed) {
  $line = $null
  while ([Nova.Input]::Lines.TryDequeue([ref]$line)) {
    try { Invoke-Command2 (ConvertFrom-Json $line) } catch { Send @{ t = 'log'; text = "$line : $($_.Exception.Message)" } }
  }
  if ($watch -and -not [Nova.Input]::Closed) { Send-State }
  $null = [Nova.Input]::Arrived.WaitOne($(if (-not $watch) { 60000 } elseif ($quiet) { 2000 } else { 1000 }))
} } finally { if ($cursor) { [Nova.Shell]::ResetCursor() } }
