// Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training.
using System.Text.Json.Serialization;
namespace ArcadeGridz.App.Models;
public sealed class LauncherCatalog
{
    [JsonPropertyName("ok")] public bool Ok { get; set; }
    [JsonPropertyName("version")] public string Version { get; set; } = "";
    [JsonPropertyName("games")] public List<GameEntry> Games { get; set; } = [];
}
public sealed class GameEntry
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("name")] public string Name { get; set; } = "";
    [JsonPropertyName("category")] public string Category { get; set; } = "";
    [JsonPropertyName("genre")] public string Genre { get; set; } = "";
    [JsonPropertyName("status")] public string Status { get; set; } = "";
    [JsonPropertyName("description")] public string Description { get; set; } = "";
    [JsonPropertyName("art")] public string Art { get; set; } = "";
    [JsonPropertyName("tone")] public string Tone { get; set; } = "cyan";
    [JsonPropertyName("mark")] public string Mark { get; set; } = "";
    [JsonPropertyName("potato")] public bool Potato { get; set; }
    [JsonPropertyName("playable")] public bool Playable { get; set; }
    [JsonPropertyName("released")] public string Released { get; set; } = "";
    /// <summary>Marked as a favourite by the player (settings.Favorites). Favourites get a gold star and sort right after the newest game.</summary>
    [JsonIgnore] public bool Favorite { get; set; }
    /// <summary>The newest ArcadeGridz release in the current list; always takes the first game slot.</summary>
    [JsonIgnore] public bool Newest { get; set; }
    [JsonPropertyName("trailer")] public bool Trailer { get; set; } // the site can play a trailer for this game (launch URL + &trailer=1)
    [JsonPropertyName("runtime")] public RuntimeSpec Runtime { get; set; } = new();
    /// <summary>Guest lock (site game-access.json): not signed in and not a guest game. Set by MainWindow.GameLock.</summary>
    [JsonIgnore] public bool SignInLocked { get; set; }
}
public sealed class RuntimeSpec
{
    [JsonPropertyName("type")] public string Type { get; set; } = "web";
    [JsonPropertyName("url")] public string? Url { get; set; }
    [JsonPropertyName("version")] public string? Version { get; set; }
    [JsonPropertyName("packageUrl")] public string? PackageUrl { get; set; }
    [JsonPropertyName("sha256")] public string? Sha256 { get; set; }
    [JsonPropertyName("exe")] public string? Exe { get; set; }
}
public sealed class LeaderboardResponse { [JsonPropertyName("games")] public Dictionary<string,List<ScoreEntry>> Games { get; set; }=[]; }
public sealed class ScoreEntry
{
    [JsonPropertyName("name")] public string Name { get; set; }="";
    [JsonPropertyName("score")] public long Score { get; set; }
    [JsonPropertyName("verified")] public bool Verified { get; set; }
    [JsonPropertyName("assisted")] public bool Assisted { get; set; }
    [JsonPropertyName("cheater")] public bool Cheater { get; set; }
    public string Tag => Cheater ? "CHEATER" : Assisted ? "ASSISTED" : Verified ? "VERIFIED" : "UNVERIFIED";
}
public sealed record ScoreRow(string Rank, string Name, string ScoreText, string Tag);
/// <summary>HI-SCORES screen: one game in the left list.</summary>
public sealed record ScoreGameRow(GameEntry Game, string Name, string Art, string TopText, string CountText, bool HasScores);
/// <summary>HI-SCORES screen: one leaderboard line (Mine = the signed-in player's score).</summary>
public sealed record ScoreBoardRow(string Rank, string Name, string ScoreText, string Tag, bool Mine);
