# Long-running helper for SKMic: reads one command per line on stdin, answers one JSON line on stdout.
# Commands: get | mute | unmute | toggle | vol <0-100>. They act on the Windows default recording device (every app hears the change).
$ErrorActionPreference = 'Stop'
$src = @"
using System;
using System.Runtime.InteropServices;
namespace SKMic {
  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr p); int UnregisterControlChangeNotify(IntPtr p); int GetChannelCount(out uint n);
    int SetMasterVolumeLevel(float l, ref Guid g); int SetMasterVolumeLevelScalar(float l, ref Guid g);
    int GetMasterVolumeLevel(out float l); int GetMasterVolumeLevelScalar(out float l);
    int SetChannelVolumeLevel(uint c, float l, ref Guid g); int SetChannelVolumeLevelScalar(uint c, float l, ref Guid g);
    int GetChannelVolumeLevel(uint c, out float l); int GetChannelVolumeLevelScalar(uint c, out float l);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice { int Activate(ref Guid iid, uint ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator { int EnumAudioEndpoints(int f, int s, out IntPtr d); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev); }
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
  public static class Mic {
    static IAudioEndpointVolume Ep() {
      var en = (IMMDeviceEnumerator)(new MMDeviceEnumerator()); IMMDevice dev; Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(1, 0, out dev));
      Guid iid = typeof(IAudioEndpointVolume).GUID; object o; Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o)); return (IAudioEndpointVolume)o;
    }
    public static string Get() { var e = Ep(); bool m; float v; e.GetMute(out m); e.GetMasterVolumeLevelScalar(out v); return "{\"ok\":true,\"muted\":" + (m ? "true" : "false") + ",\"vol\":" + Math.Round(v * 100) + "}"; }
    public static string Mute(int mode) { var e = Ep(); bool m; e.GetMute(out m); Guid g = Guid.Empty; bool n = mode == 2 ? !m : mode == 1; e.SetMute(n, ref g); return Get(); }
    public static string Vol(int p) { var e = Ep(); Guid g = Guid.Empty; e.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, p)) / 100f, ref g); return Get(); }
  }
}
"@
try { Add-Type -TypeDefinition $src } catch { Write-Output ('{"ok":false,"error":"' + ($_.Exception.Message -replace '["\\\r\n]', ' ').Substring(0, [Math]::Min(120, $_.Exception.Message.Length)) + '"}'); exit 1 }
Write-Output '{"ok":true,"ready":true}'
while (($line = [Console]::In.ReadLine()) -ne $null) {
  $p = $line.Trim().Split(' ')
  try {
    switch ($p[0]) {
      'get' { $r = [SKMic.Mic]::Get() }
      'mute' { $r = [SKMic.Mic]::Mute(1) }
      'unmute' { $r = [SKMic.Mic]::Mute(0) }
      'toggle' { $r = [SKMic.Mic]::Mute(2) }
      'vol' { $r = [SKMic.Mic]::Vol([int]$p[1]) }
      default { $r = '{"ok":false,"error":"unknown command"}' }
    }
  } catch { $r = '{"ok":false,"error":"' + (($_.Exception.Message -replace '["\\\r\n]', ' ')) + '"}' }
  Write-Output $r
}
