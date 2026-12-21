// Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training.
using ArcadeGridz.App.Models;
using ArcadeGridz.App.Services;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace ArcadeGridz.App;

/// <summary>
/// FAVORITES + NEWEST in the game browser.
/// The newest ArcadeGridz release (catalog "released" date) always takes the first game slot, right after the ADD card,
/// with a NEWEST chip. Favourites follow it, then everything else in catalog order. The FAVORITE (star) button sits in
/// the details row (PLAY, TRAILER, FAVORITE, SHARE); starred games get a gold star on their tile and their own
/// FAVORITES category (LB / RB) once at least one is starred. Saved in settings.json (Favorites).
/// </summary>
public sealed partial class MainWindow
{
    const string FavoritesCategory = "FAVORITES";

    IEnumerable<GameEntry> OrderForBrowser(IEnumerable<GameEntry> games)
    {
        var list = games.ToList();
        foreach (var g in list) g.Newest = false;
        var newest = list.Where(g => !LocalLibraryService.IsLocal(g) && g.Released.Length >= 8)
                         .OrderByDescending(g => g.Released, StringComparer.Ordinal).FirstOrDefault();
        if (newest is not null) newest.Newest = true;
        return list.OrderBy(g => g.Newest ? 0 : g.Favorite ? 1 : 2); // stable: catalog order inside each group
    }

    static bool CanFavorite(GameEntry g) => !IsAddCard(g) && !g.Id.StartsWith("album:", StringComparison.Ordinal);

    void SyncFavoriteButton()
    {
        var g = GameGrid.SelectedItem as GameEntry;
        var show = g is not null && CanFavorite(g) && !albumMode;
        FavoriteButton.Visibility = show ? Visibility.Visible : Visibility.Collapsed;
        if (g is not null)
        {
            FavoriteIcon.Glyph = g.Favorite ? "" : ""; // filled / outline star
            ToolTipService.SetToolTip(FavoriteButton, g.Favorite ? "Remove from your favourites" : "Add to your favourites");
        }
        if (!show && launcherFocus == LauncherFocus.Favorite) SetLauncherFocus(LauncherFocus.Play);
    }

    void Favorite_Click(object sender, RoutedEventArgs e) => ToggleFavorite();

    void ToggleFavorite()
    {
        if (GameGrid.SelectedItem is not GameEntry g || !CanFavorite(g)) return;
        g.Favorite = !g.Favorite;
        settings.Favorites.Remove(g.Id);
        if (g.Favorite) settings.Favorites.Add(g.Id);
        settings.Save();
        audio?.Play("select");
        StartupLog.Write("nav", $"favorite {(g.Favorite ? "+" : "-")} {g.Id}");
        // rebuild the list (new order, FAVORITES category may appear or go) and keep the same game picked
        var keepFocus = launcherFocus;
        var keepCat = categories.Count > 0 ? categories[Math.Clamp(categoryIndex, 0, categories.Count - 1)] : "ALL GAMES";
        BuildCategories();
        categoryIndex = Math.Max(0, categories.IndexOf(keepCat));
        ApplyFilter();
        var i = visible.ToList().FindIndex(x => x.Id == g.Id);
        if (i >= 0) { GameGrid.SelectedIndex = i; GameGrid.ScrollIntoView(visible[i]); }
        SyncFavoriteButton();
        if (keepFocus == LauncherFocus.Favorite && FavoriteButton.Visibility == Visibility.Visible) SetLauncherFocus(LauncherFocus.Favorite);
    }
}
