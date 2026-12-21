// Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training.
using ArcadeGridz.App.Models;
using ArcadeGridz.App.Services;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Windows.ApplicationModel.DataTransfer;

namespace ArcadeGridz.App;

/// <summary>
/// SHARE button in the game details panel (next to PLAY / TRAILER). Opens a native card with share targets;
/// each one opens the network's share page in the system browser (never inside the app), COPY LINK uses the clipboard.
/// The shared link is the game's public page, arcadegridz.com/games/{id}, which carries its own preview card (og: tags).
/// Only ArcadeGridz catalog web games can be shared (not the player's own PC games, ROMs, albums or the ADD card).
/// Pad: Up/Down pick, A select, B close.
/// </summary>
public sealed partial class MainWindow
{
    const string ShareBase = "https://arcadegridz.com/games/";
    GameEntry? shareGame;
    int shareIndex;
    readonly List<Button> shareButtons = [];

    static readonly (string Id, string Label, string Glyph)[] ShareTargetList =
    [
        ("copy", "COPY LINK", ""),
        ("x", "POST ON X", ""),
        ("bluesky", "BLUESKY", ""),
        ("facebook", "FACEBOOK", ""),
        ("reddit", "REDDIT", ""),
        ("email", "EMAIL", ""),
    ];

    static bool CanShare(GameEntry g) =>
        g.Playable && !IsAddCard(g) && !IsAlbum(g) && !IsLibraryItem(g) && !LocalLibraryService.IsLocal(g)
        && g.Runtime.Type.Equals("web", StringComparison.OrdinalIgnoreCase)
        && System.Text.RegularExpressions.Regex.IsMatch(g.Id, "^[a-z0-9-]+$");

    void SyncShareButton()
    {
        var show = GameGrid.SelectedItem is GameEntry g && CanShare(g);
        ShareButton.Visibility = show ? Visibility.Visible : Visibility.Collapsed;
        if (!show && launcherFocus == LauncherFocus.Share) SetLauncherFocus(LauncherFocus.Play);
    }

    static string ShareLink(GameEntry g, string target) =>
        $"{ShareBase}{g.Id}?utm_source=agapp&utm_medium=share&utm_campaign={target}";

    void Share_Click(object sender, RoutedEventArgs e) => OpenShare();

    void OpenShare()
    {
        if (GameGrid.SelectedItem is not GameEntry g || !CanShare(g)) { audio?.Play("error"); return; }
        audio?.Play("open");
        shareGame = g;
        ShareGameName.Text = g.Name.ToUpperInvariant();
        ShareStatus.Text = "";
        if (shareButtons.Count == 0)
        {
            foreach (var (id, label, glyph) in ShareTargetList)
            {
                var content = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 18 };
                content.Children.Add(new FontIcon { Glyph = glyph, FontFamily = (Microsoft.UI.Xaml.Media.FontFamily)Application.Current.Resources["AgIcons"], FontSize = 18 });
                content.Children.Add(new TextBlock { Text = label, VerticalAlignment = VerticalAlignment.Center });
                var button = new Button { Content = content, Tag = id, HorizontalAlignment = HorizontalAlignment.Stretch, HorizontalContentAlignment = HorizontalAlignment.Left, MinHeight = 52, Margin = new Thickness(0), IsTabStop = false };
                button.Click += (_, _) => ShareTo(id);
                shareButtons.Add(button);
                ShareTargets.Children.Add(button);
            }
            try { ThemeService.Apply(ShareLayer); } catch (Exception ex) { StartupLog.Exception("Share theme", ex); }
        }
        ShareLayer.Visibility = Visibility.Visible;
        shareIndex = 0;
        FocusShare();
    }

    void CloseShare()
    {
        if (ShareLayer.Visibility != Visibility.Visible) return;
        ShareLayer.Visibility = Visibility.Collapsed;
        shareGame = null;
        SetLauncherFocus(ShareButton.Visibility == Visibility.Visible ? LauncherFocus.Share : LauncherFocus.Play);
    }

    void FocusShare()
    {
        shareIndex = Math.Clamp(shareIndex, 0, shareButtons.Count - 1);
        PadFocus(shareButtons[shareIndex]);
    }

    void HandleShareAction(PadAction action)
    {
        switch (action)
        {
            case PadAction.Up: shareIndex--; FocusShare(); break;
            case PadAction.Down: shareIndex++; FocusShare(); break;
            case PadAction.A: ShareTo((string)shareButtons[Math.Clamp(shareIndex, 0, shareButtons.Count - 1)].Tag); break;
            case PadAction.B: audio?.Play("back"); CloseShare(); break;
        }
    }

    void ShareLayer_Tapped(object sender, TappedRoutedEventArgs e) => CloseShare();
    void ShareCard_Tapped(object sender, TappedRoutedEventArgs e) => e.Handled = true; // taps on the card don't close it

    async void ShareTo(string target)
    {
        if (shareGame is not { } g) return;
        var link = ShareLink(g, target);
        var text = $"Playing {g.Name} on ArcadeGridz 🕹️";
        Func<string, string> e = Uri.EscapeDataString;
        string? url = target switch
        {
            "x" => $"https://x.com/intent/post?text={e(text)}&url={e(link)}",
            "bluesky" => $"https://bsky.app/intent/compose?text={e(text + " " + link)}",
            "facebook" => $"https://www.facebook.com/sharer/sharer.php?u={e(link)}",
            "reddit" => $"https://www.reddit.com/submit?url={e(link)}&title={e(text)}",
            "email" => $"mailto:?subject={e(text)}&body={e("Check out " + g.Name + " on ArcadeGridz: " + link)}",
            _ => null
        };
        StartupLog.Write("share", $"{target} id={g.Id}");
        if (url is null)
        {
            try
            {
                var package = new DataPackage();
                package.SetText(ShareLink(g, "copy"));
                Clipboard.SetContent(package);
                Clipboard.Flush();
                audio?.Play("select");
                ShareStatus.Text = "LINK COPIED";
            }
            catch (Exception ex) { StartupLog.Exception("Share copy", ex); audio?.Play("error"); ShareStatus.Text = "COULDN'T COPY THE LINK"; }
            return;
        }
        audio?.Play("select");
        try
        {
            await Windows.System.Launcher.LaunchUriAsync(new Uri(url));
            ShareStatus.Text = target == "email" ? "OPENING YOUR EMAIL APP..." : "OPENED IN YOUR BROWSER";
        }
        catch (Exception ex) { StartupLog.Exception("Share open", ex); ShareStatus.Text = "COULDN'T OPEN THE SHARE PAGE"; }
    }
}
