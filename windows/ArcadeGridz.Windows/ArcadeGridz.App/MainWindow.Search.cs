// Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training.
using ArcadeGridz.App.Models;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Windows.System;

namespace ArcadeGridz.App;

/// <summary>
/// Launcher SEARCH (v0.1.105, Ben): one box in the main nav searches the games, the storyboards and the music
/// (album titles, genres, descriptions, and the track titles of albums loaded this session). Results replace the
/// grid while there's text; LB/RB, GAMES, STORYBOARDS or the ALBUM button clear it. Ctrl+F focuses the box,
/// Esc clears it (or leaves it when empty), Enter / Down jumps to the first result.
/// </summary>
public sealed partial class MainWindow
{
    string searchText = "";
    bool Searching => searchText.Length > 0;

    void SearchBox_TextChanged(object sender, TextChangedEventArgs e)
    {
        var q = SearchBox.Text.Trim();
        if (q == searchText) return;
        searchText = q;
        ApplyFilter();
    }

    string SearchLabel() => "SEARCH: " + (searchText.Length > 16 ? searchText[..16].ToUpperInvariant() + "…" : searchText.ToUpperInvariant());

    bool SearchMatch(GameEntry g)
    {
        var q = searchText;
        bool Has(string? s) => !string.IsNullOrEmpty(s) && s.Contains(q, StringComparison.OrdinalIgnoreCase);
        if (Has(g.Name) || Has(g.Description) || Has(g.Category) || Has(g.Genre)) return true;
        return g.Id.StartsWith("album:", StringComparison.Ordinal) && music is not null && music.TrackTitles(g.Id[6..]).Any(Has);
    }

    // games and storyboards in the browser's usual order, then albums
    IEnumerable<GameEntry> SearchResults()
    {
        if (albumEntries.Count == 0) BuildAlbumEntries();
        return OrderForBrowser(all.Where(g => Listed(g) && SearchMatch(g))).Concat(albumEntries.Where(SearchMatch));
    }

    void ClearSearch(bool apply = true)
    {
        searchText = "";
        if (SearchBox.Text.Length > 0) SearchBox.Text = ""; // TextChanged sees no change now, so it won't re-filter
        if (apply) ApplyFilter();
    }

    /// <summary>Keys while the search box has focus (the launcher's own shortcuts would eat typing); also Ctrl+F.</summary>
    bool HandleSearchKeys(KeyRoutedEventArgs e)
    {
        var ctrl = Microsoft.UI.Input.InputKeyboardSource.GetKeyStateForCurrentThread(VirtualKey.Control).HasFlag(Windows.UI.Core.CoreVirtualKeyStates.Down);
        if (ctrl && e.Key == VirtualKey.F && !gameOpen && Launcher.Visibility == Visibility.Visible)
        {
            SearchBox.Focus(FocusState.Keyboard);
            SearchBox.SelectAll();
            e.Handled = true;
            return true;
        }
        if (SearchBox.FocusState == FocusState.Unfocused) return false;
        if (e.Key == VirtualKey.Escape)
        {
            if (Searching) ClearSearch(); else SetLauncherFocus(LauncherFocus.GameGrid);
            e.Handled = true;
        }
        else if (e.Key is VirtualKey.Enter or VirtualKey.Down && visible.Count > 0)
        {
            SetLauncherFocus(LauncherFocus.GameGrid);
            e.Handled = true;
        }
        return true; // everything else is typing: let the box have it
    }
}
