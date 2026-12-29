# Long-lived companion of NOVA AI for what Electron cannot reach: media
# sessions, volume, microphone mute, theme and fullscreen state.
# Reads one JSON command per line from stdin, writes one JSON message per line.
# Runs in Windows PowerShell 5.1, so the C# below keeps to version 5.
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
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessageTimeout(IntPtr w, uint msg, IntPtr wp, string lp, uint flags, uint ms, out IntPtr result);
    /// A game, video or presentation covers the screen.
    public static bool Fullscreen() {
      int s; return SHQueryUserNotificationState(out s) == 0 && (s == 2 || s == 3 || s == 4);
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

$themeKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$mixer = $false
function Send-State {
  $state = @{ t = 'state'; volume = -1; muted = $false; mic = -1; dark = $false; fullscreen = $false; media = $null }
  try { $state.volume = [Math]::Round([Nova.Sound]::Volume(), 3); $state.muted = [Nova.Sound]::Muted(); $state.mic = [Nova.Sound]::Mic() } catch { }
  try { $state.dark = (Get-ItemProperty $themeKey).AppsUseLightTheme -eq 0 } catch { }
  try { $state.fullscreen = [Nova.Shell]::Fullscreen() } catch { }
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
    'mixer' { $script:mixer = [bool]$c.v }
    'dark' {
      $light = if ($c.v) { 0 } else { 1 }
      Set-ItemProperty $themeKey AppsUseLightTheme $light -Type DWord
      Set-ItemProperty $themeKey SystemUsesLightTheme $light -Type DWord
      [Nova.Shell]::ThemeChanged()
    }
  }
}

[Nova.Input]::Start()
Send @{ t = 'ready'; media = [bool]$manager }
while (-not [Nova.Input]::Closed) {
  $line = $null
  while ([Nova.Input]::Lines.TryDequeue([ref]$line)) {
    try { Invoke-Command2 (ConvertFrom-Json $line) } catch { Send @{ t = 'log'; text = "$line : $($_.Exception.Message)" } }
  }
  Send-State
  $null = [Nova.Input]::Arrived.WaitOne($(if ($quiet) { 2000 } else { 1000 }))
}
