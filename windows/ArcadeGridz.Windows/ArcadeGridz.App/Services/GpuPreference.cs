// Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training.
using Microsoft.Win32;

namespace ArcadeGridz.App.Services;

/// <summary>Always use the strongest graphics card: the games' WebView2 GPU process gets Chromium's
/// high-performance switch, and this exe gets the Windows "High performance" graphics preference
/// for its current path (so it follows renames / Program Files moves automatically).</summary>
public static class GpuPreference
{
    // Every WebView2 environment on AppPaths.WebView must pass identical arguments, so build them here only.
    public static string BrowserArgs(bool disableGpu) => disableGpu ? "--disable-gpu" : "--force_high_performance_gpu";

    public static void ApplyWindowsPreference()
    {
        try
        {
            var exe = Environment.ProcessPath;
            if (string.IsNullOrEmpty(exe)) return;
            using var key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\DirectX\UserGpuPreferences", true);
            if (key.GetValue(exe) is string current && current.Contains("GpuPreference=")) return; // respect a choice the user already made
            key.SetValue(exe, "GpuPreference=2;");
            StartupLog.Write("gpu", "Windows graphics preference set to High performance for " + exe);
        }
        catch (Exception ex) { StartupLog.Exception("Set GPU preference", ex); }
    }
}
