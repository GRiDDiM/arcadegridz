// Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training.
using ArcadeGridz.App.Models;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;

namespace ArcadeGridz.App;

/// <summary>
/// The focused game tile shows a big PLAY button; clicking it launches the game (same as the details panel's PLAY).
/// Only the selected, playable tile shows it (not locked games or the ADD card). Containers are recycled while
/// scrolling, so visibility is re-synced on selection changes and whenever a container gets new content.
/// </summary>
public sealed partial class MainWindow
{
    bool tilePlayHooked;

    void SyncTilePlay()
    {
        if (!tilePlayHooked)
        {
            tilePlayHooked = true;
            GameGrid.ContainerContentChanging += (_, args) =>
            {
                if (args.ItemContainer is { } c) SetTilePlay(c, args.Item as GameEntry);
                args.RegisterUpdateCallback((_, a2) => { if (a2.ItemContainer is { } c2) SetTilePlay(c2, a2.Item as GameEntry); });
            };
        }
        foreach (var item in GameGrid.Items)
            if (GameGrid.ContainerFromItem(item) is SelectorItem c) SetTilePlay(c, item as GameEntry);
    }

    void SetTilePlay(SelectorItem container, GameEntry? g)
    {
        if (FindChild<Button>(container) is not { } play) return;
        var show = g is not null && ReferenceEquals(GameGrid.SelectedItem, g) && g.Playable && !IsAddCard(g);
        play.Visibility = show ? Visibility.Visible : Visibility.Collapsed;
        if (show && play.Content is FontIcon icon)
        {
            var locked = g!.SignInLocked && account is null;
            icon.Glyph = locked ? "\uE72E" : "\uE768";
            icon.Margin = new Thickness(locked ? 0 : 6, 0, 0, 0);
            ToolTipService.SetToolTip(play, locked ? "Sign in to play" : "Play");
        }
    }

    async void TilePlay_Click(object sender, RoutedEventArgs e)
    {
        if ((sender as FrameworkElement)?.DataContext is not GameEntry g || gameOpen) return;
        if (!ReferenceEquals(GameGrid.SelectedItem, g)) GameGrid.SelectedItem = g;
        audio?.Play("select");
        await Launch(g);
    }
}
