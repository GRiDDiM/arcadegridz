// Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training.
using System.Text.Json;
using ArcadeGridz.App.Models;
using ArcadeGridz.App.Services;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;

namespace ArcadeGridz.App;

/// <summary>
/// Guest game lock, matching the website (2026-12-01): guests may play only the games in
/// arcadegridz.com/game-access.json "guestGames"; every other site game needs a GRiDDiM sign-in
/// (the server refuses its code without the ag_play session the site mints for signed-in players).
/// Locked tiles get a SIGN IN badge, the details panel says SIGN IN TO PLAY, and PLAY / TRAILER open a
/// native "sign in to play" card instead of letting the site show its own popup inside the app.
/// No game-access.json (or no guestGames list) = nothing is locked, same as the site.
/// </summary>
public sealed partial class MainWindow
{
    static readonly HttpClient accessHttp = new() { Timeout = TimeSpan.FromSeconds(8) };
    HashSet<string>? guestGames;          // null = no lock configured
    DateTime accessLoadedAt = DateTime.MinValue;
    GameEntry? lockGame;
    bool lockTrailer;
    int lockIndex;

    async Task EnsureGameAccessAsync()
    {
        if (DateTime.UtcNow - accessLoadedAt < TimeSpan.FromMinutes(5)) return;
        try
        {
            using var response = await accessHttp.GetAsync($"https://arcadegridz.com/game-access.json?t={DateTime.UtcNow.Ticks / TimeSpan.TicksPerMinute}");
            if (response.StatusCode == System.Net.HttpStatusCode.NotFound) { guestGames = null; accessLoadedAt = DateTime.UtcNow; return; }
            if (!response.IsSuccessStatusCode) return; // keep whatever we had
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            guestGames = doc.RootElement.TryGetProperty("guestGames", out var list) && list.ValueKind == JsonValueKind.Array
                ? list.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!).ToHashSet(StringComparer.OrdinalIgnoreCase)
                : null;
            accessLoadedAt = DateTime.UtcNow;
            StartupLog.Write("lock", guestGames is null ? "no guest lock" : $"guest games={guestGames.Count}");
        }
        catch (Exception ex) { StartupLog.Exception("Game access", ex); }
    }

    bool IsGuestLocked(GameEntry g) =>
        account is null && guestGames is not null && g.Playable
        && g.Runtime.Type.Equals("web", StringComparison.OrdinalIgnoreCase)
        && !IsAddCard(g) && !IsAlbum(g) && !IsLibraryItem(g) && !LocalLibraryService.IsLocal(g)
        && !guestGames.Contains(g.Id);

    void ApplyGuestLocks()
    {
        foreach (var g in all) g.SignInLocked = IsGuestLocked(g);
    }

    /// <summary>Sign-in state changed: re-mark locks and redraw the tiles, keeping the selected game.</summary>
    void RefreshGuestLocks()
    {
        ApplyGuestLocks();
        var keep = (GameGrid.SelectedItem as GameEntry)?.Id;
        ApplyFilter();
        if (keep is not null)
        {
            var i = visible.ToList().FindIndex(g => g.Id == keep);
            if (i >= 0) GameGrid.SelectedIndex = i;
        }
        if (account is not null && LockLayer.Visibility == Visibility.Visible) CloseLockPrompt();
    }

    void ShowLockPrompt(GameEntry g, bool trailer)
    {
        audio?.Play("error");
        lockGame = g;
        lockTrailer = trailer;
        LockTitle.Text = g.Name.ToUpperInvariant();
        LockBody.Text = $"Sign in with GRiDDiM to {(trailer ? "watch this trailer" : "play this game")}. It's free, and guests can still play the open games.";
        LockLayer.Visibility = Visibility.Visible;
        lockIndex = 0;
        PadFocus(LockSignInButton);
        StartupLog.Write("lock", $"prompt id={g.Id} trailer={trailer}");
    }

    void CloseLockPrompt()
    {
        if (LockLayer.Visibility != Visibility.Visible) return;
        LockLayer.Visibility = Visibility.Collapsed;
        lockGame = null;
        SetLauncherFocus(LauncherFocus.Play);
    }

    async void LockSignIn_Click(object sender, RoutedEventArgs e)
    {
        audio?.Play("select");
        LockLayer.Visibility = Visibility.Collapsed;
        await BeginSignInAsync();
    }

    void LockLater_Click(object sender, RoutedEventArgs e) { audio?.Play("back"); CloseLockPrompt(); }
    void LockLayer_Tapped(object sender, TappedRoutedEventArgs e) => CloseLockPrompt();
    void LockCard_Tapped(object sender, TappedRoutedEventArgs e) => e.Handled = true;

    void HandleLockAction(PadAction action)
    {
        switch (action)
        {
            case PadAction.Left or PadAction.Right or PadAction.Up or PadAction.Down:
                lockIndex = 1 - lockIndex;
                PadFocus(lockIndex == 0 ? LockSignInButton : LockLaterButton);
                break;
            case PadAction.A:
                if (lockIndex == 0) LockSignIn_Click(this, new RoutedEventArgs()); else LockLater_Click(this, new RoutedEventArgs());
                break;
            case PadAction.B: audio?.Play("back"); CloseLockPrompt(); break;
        }
    }
}
