// Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training.
using System.Text.Json;
using System.Text.Json.Serialization;
using Windows.Media;
using Windows.Media.Core;
using Windows.Media.Playback;

namespace ArcadeGridz.App.Services;

public enum RepeatMode { All, One, Off }
public enum ShuffleMode { Off, Album, All }

public sealed class AlbumTrack
{
    [JsonPropertyName("n")] public int Number { get; set; }
    [JsonPropertyName("title")] public string Title { get; set; } = "";
    [JsonPropertyName("file")] public string File { get; set; } = "";
    [JsonPropertyName("duration")] public double Duration { get; set; }
    [JsonPropertyName("fps")] public int Fps { get; set; } = 25;
    [JsonPropertyName("peaksL")] public string PeaksL { get; set; } = "";
    [JsonPropertyName("peaksR")] public string PeaksR { get; set; } = "";
    [JsonIgnore] public byte[]? Spec { get; set; } // frames x bands spectrum (see SpectrumInfo), loaded on play
    [JsonIgnore] public byte[]? L { get; set; }
    [JsonIgnore] public byte[]? R { get; set; }
}

/// <summary>Precomputed visualizer data: one &lt;track&gt;&lt;ext&gt; file per track, uint8 frames x bands at fps.</summary>
public sealed class SpectrumInfo
{
    [JsonPropertyName("bands")] public int Bands { get; set; } = 16;
    [JsonPropertyName("fps")] public int Fps { get; set; } = 25;
    [JsonPropertyName("ext")] public string Ext { get; set; } = ".spec";
}

public sealed class AlbumRef
{
    [JsonPropertyName("spectrum")] public SpectrumInfo? Spectrum { get; set; }
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("url")] public string Url { get; set; } = "";
    [JsonPropertyName("title")] public string Title { get; set; } = "";
    [JsonPropertyName("subtitle")] public string Subtitle { get; set; } = "";
    [JsonPropertyName("artist")] public string Artist { get; set; } = "";
    [JsonPropertyName("cover")] public string Cover { get; set; } = "";
    [JsonPropertyName("genre")] public string Genre { get; set; } = "";
    [JsonPropertyName("year")] public int Year { get; set; }
    [JsonPropertyName("description")] public string Description { get; set; } = "";
}

public sealed class AlbumIndex
{
    [JsonPropertyName("albums")] public List<AlbumRef> Albums { get; set; } = [];
}

public sealed class Album
{
    [JsonPropertyName("id")] public string Id { get; set; } = "";
    [JsonPropertyName("title")] public string Title { get; set; } = "";
    [JsonPropertyName("subtitle")] public string Subtitle { get; set; } = "";
    [JsonPropertyName("artist")] public string Artist { get; set; } = "";
    [JsonPropertyName("base")] public string Base { get; set; } = "";
    [JsonPropertyName("tracks")] public List<AlbumTrack> Tracks { get; set; } = [];
    [JsonIgnore] public SpectrumInfo? Spectrum { get; set; }
    /// <summary>An album the player added from a folder on their PC (tracks are full file paths, never cached/streamed).</summary>
    [JsonIgnore] public bool IsLocal { get; set; }
}

/// <summary>
/// The launcher's music player: BDC's albums, listed in arcadegridz.com/music/albums.json (GAME OVER first,
/// then 8-BIT ROCKETSHIP, more to come). Each album.json lists tracks + precomputed L/R peak levels for the meter.
/// The album button cycles albums (choice saved). Tracks are cached under %LOCALAPPDATA%\ArcadeGridz\music\<album id>
/// after first play. Pauses while a game runs.
/// </summary>
public sealed class MusicPlayerService : IDisposable
{
    const string IndexUrl = "https://arcadegridz.com/music/albums.json";
    static readonly List<AlbumRef> FallbackAlbums = [new() { Id = "game-over", Url = "https://arcadegridz.com/music/game-over/album.json" }];
    List<AlbumRef> albums = FallbackAlbums;
    public int AlbumCount => albums.Count;
    /// <summary>The album list from albums.json (for the launcher's ALBUMS view).</summary>
    public IReadOnlyList<AlbumRef> AlbumRefs => albums;
    /// <summary>Track titles of an album that has been loaded this session (for the launcher search).</summary>
    public IEnumerable<string> TrackTitles(string albumId) => loadedAlbums.TryGetValue(albumId, out var a) ? a.Tracks.Select(t => t.Title) : [];
    /// <summary>Raised on the UI thread when the album list (re)loads.</summary>
    public event Action? AlbumsChanged;
    readonly Dictionary<string, Album> loadedAlbums = [];
    // the player's own albums (folders added with ADD ALBUM): id -> folder; listed after BDC's albums
    List<AlbumRef> localRefs = [];
    readonly Dictionary<string, string> localFolders = [];
    public const string LocalPrefix = "local-";
    public static bool IsLocalId(string id) => id.StartsWith(LocalPrefix);

    /// <summary>Registers the player's own album folders (call again whenever the library changes).</summary>
    public void SetLocalAlbums(IEnumerable<(string Id, string Title, string Artist, string Genre, string Description, string Cover, string Folder)> items)
    {
        localFolders.Clear();
        localRefs = [];
        foreach (var i in items)
        {
            var id = LocalPrefix + i.Id;
            localFolders[id] = i.Folder;
            loadedAlbums.Remove(id); // folder contents may have changed
            localRefs.Add(new AlbumRef { Id = id, Url = "local", Title = i.Title, Artist = i.Artist, Genre = i.Genre, Description = i.Description, Cover = i.Cover });
        }
        albums = albums.Where(a => !IsLocalId(a.Id)).Concat(localRefs).ToList();
        AlbumsChanged?.Invoke();
    }

    async Task<Album?> LoadLocalAlbumAsync(AlbumRef r, string folder)
    {
        if (!Directory.Exists(folder)) { StartupLog.Write("music", $"Local album folder missing: {folder}"); return null; }
        var files = Directory.EnumerateFiles(folder)
            .Where(f => LocalLibraryService.AudioExtensions.Contains(Path.GetExtension(f).ToLowerInvariant()))
            .OrderBy(f => f, StringComparer.OrdinalIgnoreCase).Take(400).ToList();
        if (files.Count == 0) return null;
        var a = new Album { Id = r.Id, Title = r.Title, Artist = r.Artist, IsLocal = true };
        for (int i = 0; i < files.Count; i++)
        {
            var title = Path.GetFileNameWithoutExtension(files[i]);
            title = System.Text.RegularExpressions.Regex.Replace(title, @"^\s*\d{1,3}\s*[-._)\s]\s*", ""); // "01 - Song" -> "Song"
            var t = new AlbumTrack { Number = i + 1, Title = title.Length > 0 ? title : Path.GetFileNameWithoutExtension(files[i]), File = files[i] };
            try
            {
                var sf = await Windows.Storage.StorageFile.GetFileFromPathAsync(files[i]);
                var mp = await sf.Properties.GetMusicPropertiesAsync();
                t.Duration = mp.Duration.TotalSeconds;
                if (!string.IsNullOrWhiteSpace(mp.Title)) t.Title = mp.Title;
                if (string.IsNullOrWhiteSpace(a.Artist) && !string.IsNullOrWhiteSpace(mp.Artist)) a.Artist = mp.Artist;
            }
            catch { }
            a.Tracks.Add(t);
        }
        loadedAlbums[r.Id] = a;
        return a;
    }
    static readonly HttpClient http = new() { Timeout = TimeSpan.FromMinutes(5) };

    readonly Microsoft.UI.Dispatching.DispatcherQueue dispatcher;
    readonly SettingsService settings;
    readonly MediaPlayer player = new() { AudioCategory = MediaPlayerAudioCategory.Media, AutoPlay = false };
    readonly Random rng = new();
    List<int> order = [];
    int pos;                    // index into order
    bool pausedForGame;
    readonly HashSet<string> downloading = [];

    public Album? Album { get; private set; }
    public AlbumTrack? Current => Album is null || order.Count == 0 ? null : Album.Tracks[order[pos]];
    public bool IsPlaying => player.PlaybackSession.PlaybackState is MediaPlaybackState.Playing or MediaPlaybackState.Opening or MediaPlaybackState.Buffering;
    public TimeSpan Position => player.PlaybackSession.Position;
    public TimeSpan Duration => player.PlaybackSession.NaturalDuration > TimeSpan.Zero ? player.PlaybackSession.NaturalDuration : TimeSpan.FromSeconds(Current?.Duration ?? 0);
    public bool Shuffle => settings.MusicShuffle;
    public ShuffleMode ShuffleMode => !settings.MusicShuffle ? ShuffleMode.Off : settings.MusicShuffleAll ? ShuffleMode.All : ShuffleMode.Album;
    public RepeatMode Repeat => settings.MusicRepeat;
    public bool Muted => settings.MusicMuted;
    public double Volume => settings.MusicVolume;

    /// <summary>Raised on the UI thread whenever the track, play state or a mode changes.</summary>
    public event Action? Changed;

    public MusicPlayerService(Microsoft.UI.Dispatching.DispatcherQueue dispatcher, SettingsService settings)
    {
        this.dispatcher = dispatcher;
        this.settings = settings;
        ApplyVolume();
        player.MediaEnded += (_, _) => dispatcher.TryEnqueue(OnEnded);
        player.MediaFailed += (_, e) => dispatcher.TryEnqueue(() =>
        {
            StartupLog.Write("music", $"Track failed: {Current?.File}: {e.Error} {e.ErrorMessage}");
            if (Album is not null && Album.Tracks.Count > 1) Next(auto: true);
        });
        player.PlaybackSession.PlaybackStateChanged += (_, _) => dispatcher.TryEnqueue(() => Changed?.Invoke());
        // Windows media keys + the volume flyout's media controls drive the player
        var cm = player.CommandManager;
        cm.IsEnabled = true;
        cm.NextBehavior.EnablingRule = MediaCommandEnablingRule.Always;
        cm.PreviousBehavior.EnablingRule = MediaCommandEnablingRule.Always;
        cm.NextReceived += (_, a) => { a.Handled = true; dispatcher.TryEnqueue(() => Next()); };
        cm.PreviousReceived += (_, a) => { a.Handled = true; dispatcher.TryEnqueue(Previous); };
    }

    /// <summary>Loads the album list, then the saved album (network first, cached copies if offline). Starts playback when autoPlay.</summary>
    public async Task LoadAsync(bool autoPlay)
    {
        if (Loading) return;
        Loading = true;
        try { await LoadCoreAsync(autoPlay); }
        catch (Exception ex) { StartupLog.Exception("Music load", ex); }
        finally { Loading = false; LoadAttempts++; Changed?.Invoke(); }
    }

    /// <summary>True while the album list / an album is being fetched.</summary>
    public bool Loading { get; private set; }
    /// <summary>Finished load attempts (success or not); the UI shows a retry message after a failed one.</summary>
    public int LoadAttempts { get; private set; }

    async Task LoadCoreAsync(bool autoPlay)
    {
        var root = Path.Combine(AppPaths.Root, "music");
        Directory.CreateDirectory(root);
        var idx = await FetchCachedAsync(IndexUrl, Path.Combine(root, "albums.json"));
        try
        {
            var list = idx is null ? null : JsonSerializer.Deserialize<AlbumIndex>(idx)?.Albums.Where(a => a.Id.Length > 0 && a.Url.Length > 0).ToList();
            if (list is { Count: > 0 }) albums = list.Concat(localRefs).ToList();
        }
        catch (Exception ex) { StartupLog.Exception("Album index", ex); }
        AlbumsChanged?.Invoke();
        var at = albums.FindIndex(a => a.Id == settings.MusicAlbum);
        await LoadAlbumAsync(at < 0 ? 0 : at, autoPlay, Math.Max(0, settings.MusicTrack));
    }

    static string SafeId(string id) => string.Concat(id.Where(c => char.IsLetterOrDigit(c) || c is '-' or '_'));

    async Task<string?> FetchCachedAsync(string url, string cachePath)
    {
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
            var json = await http.GetStringAsync(url, cts.Token);
            await File.WriteAllTextAsync(cachePath, json);
            return json;
        }
        catch (Exception ex)
        {
            StartupLog.Write("music", $"{url} offline ({ex.GetType().Name}); using cache: {File.Exists(cachePath)}");
            return File.Exists(cachePath) ? await File.ReadAllTextAsync(cachePath) : null;
        }
    }

    /// <summary>Fetches (or returns the already parsed) album.json for an album in the list.</summary>
    public async Task<Album?> GetAlbumAsync(string id)
    {
        if (loadedAlbums.TryGetValue(id, out var have)) return have;
        var r = albums.FirstOrDefault(a => a.Id == id);
        if (r is null) return null;
        if (localFolders.TryGetValue(id, out var folder)) return await LoadLocalAlbumAsync(r, folder);
        var cacheDir = Path.Combine(AppPaths.Root, "music", SafeId(r.Id));
        Directory.CreateDirectory(cacheDir);
        var json = await FetchCachedAsync(r.Url, Path.Combine(cacheDir, "album.json"));
        if (json is null) return null;
        try
        {
            var a = JsonSerializer.Deserialize<Album>(json);
            if (a is null || a.Tracks.Count == 0) return null;
            if (string.IsNullOrEmpty(a.Id)) a.Id = r.Id;
            a.Spectrum = r.Spectrum is { Bands: > 0 and <= 64, Fps: > 0 } ? r.Spectrum : null;
            a.Tracks.Sort((x, y) => x.Number.CompareTo(y.Number));
            foreach (var t in a.Tracks)
            {
                try { t.L = Convert.FromBase64String(t.PeaksL); t.R = Convert.FromBase64String(t.PeaksR); } catch { }
            }
            loadedAlbums[r.Id] = a;
            return a;
        }
        catch (Exception ex) { StartupLog.Exception("Album parse " + r.Id, ex); return null; }
    }

    async Task LoadAlbumAsync(int index, bool play, int startTrack)
    {
        var r = albums[index];
        var a = await GetAlbumAsync(r.Id);
        if (a is null) return;
        Album = a;
        settings.MusicAlbum = r.Id;
        BuildOrder(Math.Clamp(startTrack, 0, a.Tracks.Count - 1));
        StartupLog.Write("music", $"Album '{a.Title}' loaded: {a.Tracks.Count} tracks; play={play}");
        Load(play: play);
    }

    /// <summary>Play an album from the ALBUMS view (from track 1, or resume if it's already the current album).</summary>
    public async Task PlayAlbumAsync(string id, int track = 0)
    {
        pausedForGame = false;
        if (Album?.Id == id && track == 0)
        {
            if (!IsPlaying) { if (player.Source is null) Load(play: true); else player.Play(); }
            Changed?.Invoke();
            return;
        }
        var i = albums.FindIndex(a => a.Id == id);
        if (i < 0) return;
        await LoadAlbumAsync(i, play: true, track);
    }

    bool switching;

    /// <summary>Switch to the next album in albums.json, from its first track; keeps playing if it was playing.</summary>
    public async Task NextAlbumAsync()
    {
        if (switching || Loading) return;
        switching = true;
        try
        {
            if (Album is null || albums.Count < 2)
            {
                // the list never loaded (offline at startup): try again; this also loads the first album
                switching = false;
                if (Album is null) { await LoadAsync(autoPlay: true); return; }
                await LoadAsync(autoPlay: IsPlaying);
                switching = true;
                if (albums.Count < 2) return;
            }
            var cur = albums.FindIndex(a => a.Id == Album?.Id);
            var wasPlaying = IsPlaying || player.Source is null && !settings.MusicOff;
            pausedForGame = false;
            await LoadAlbumAsync((cur + 1) % albums.Count, wasPlaying, 0);
        }
        finally { switching = false; }
    }

    void BuildOrder(int startTrack)
    {
        if (Album is null) return;
        order = Enumerable.Range(0, Album.Tracks.Count).ToList();
        if (settings.MusicShuffle)
        {
            order.Remove(startTrack);
            for (int i = order.Count - 1; i > 0; i--) { var j = rng.Next(i + 1); (order[i], order[j]) = (order[j], order[i]); }
            order.Insert(0, startTrack);
            pos = 0;
        }
        else pos = startTrack;
    }

    string CachePath(AlbumTrack t) => Path.Combine(AppPaths.Root, "music", SafeId(Album?.Id ?? "game-over"), t.File);

    void Load(bool play)
    {
        var t = Current;
        if (t is null || Album is null) return;
        settings.MusicTrack = order[pos];
        settings.Save();
        if (Album.IsLocal) { _ = LoadLocalTrackAsync(Album, t, play); return; }
        var cached = CachePath(t);
        var uri = File.Exists(cached) ? new Uri(cached) : new Uri(Album.Base + t.File);
        if (!File.Exists(cached)) _ = CacheAsync(t);
        if (t.Spec is null && Album.Spectrum is not null) _ = LoadSpectrumAsync(Album, t);
        var item = new MediaPlaybackItem(MediaSource.CreateFromUri(uri));
        var props = item.GetDisplayProperties();
        props.Type = MediaPlaybackType.Music;
        props.MusicProperties.Title = t.Title;
        props.MusicProperties.Artist = Album.Artist;
        props.MusicProperties.AlbumTitle = string.IsNullOrEmpty(Album.Subtitle) ? Album.Title : $"{Album.Title} - {Album.Subtitle}";
        props.MusicProperties.TrackNumber = (uint)t.Number;
        item.ApplyDisplayProperties(props);
        player.Source = item;
        if (play) player.Play();
        StartupLog.Write("music", $"Track {t.Number} {t.Title} ({(uri.IsFile ? "cache" : "stream")}); play={play}");
        Changed?.Invoke();
    }

    async Task LoadLocalTrackAsync(Album album, AlbumTrack t, bool play)
    {
        try
        {
            var sf = await Windows.Storage.StorageFile.GetFileFromPathAsync(t.File);
            if (!ReferenceEquals(Album, album) || !ReferenceEquals(Current, t)) return; // skipped on meanwhile
            var item = new MediaPlaybackItem(MediaSource.CreateFromStorageFile(sf));
            var props = item.GetDisplayProperties();
            props.Type = MediaPlaybackType.Music;
            props.MusicProperties.Title = t.Title;
            props.MusicProperties.Artist = album.Artist;
            props.MusicProperties.AlbumTitle = album.Title;
            props.MusicProperties.TrackNumber = (uint)t.Number;
            item.ApplyDisplayProperties(props);
            player.Source = item;
            if (play) player.Play();
            StartupLog.Write("music", $"Local track {t.Number} {t.Title}; play={play}");
        }
        catch (Exception ex)
        {
            StartupLog.Write("music", $"Local track failed: {t.File}: {ex.GetType().Name}");
            if (album.Tracks.Count > 1 && ReferenceEquals(Album, album)) { Next(auto: true); return; }
        }
        Changed?.Invoke();
    }

    async Task CacheAsync(AlbumTrack t)
    {
        if (Album is null || !downloading.Add(t.File)) return;
        var target = CachePath(t);
        var tmp = target + ".part";
        try
        {
            using (var s = await http.GetStreamAsync(Album.Base + t.File))
            using (var f = File.Create(tmp)) await s.CopyToAsync(f);
            File.Move(tmp, target, overwrite: true);
        }
        catch (Exception ex) { StartupLog.Write("music", $"Cache {t.File} failed: {ex.GetType().Name}"); try { File.Delete(tmp); } catch { } }
        finally { downloading.Remove(t.File); }
    }

    void OnEnded()
    {
        if (settings.MusicRepeat == RepeatMode.One) { player.PlaybackSession.Position = TimeSpan.Zero; player.Play(); return; }
        Next(auto: true);
    }

    public void TogglePlay()
    {
        if (Album is null) return;
        pausedForGame = false;
        if (IsPlaying) player.Pause();
        else
        {
            if (player.Source is null) Load(play: true); else player.Play();
        }
        Changed?.Invoke();
    }

    public void Next(bool auto = false)
    {
        if (Album is null || order.Count == 0) return;
        var wasPlaying = IsPlaying || auto;
        if (ShuffleMode == ShuffleMode.All && albums.Count > 1) { _ = ShuffleAllNextAsync(wasPlaying); return; }
        if (pos + 1 >= order.Count)
        {
            // end of the album: stop (repeat off) or start over (repeat all); a fresh shuffle each lap
            if (auto && settings.MusicRepeat == RepeatMode.Off) { player.Pause(); player.PlaybackSession.Position = TimeSpan.Zero; Changed?.Invoke(); return; }
            if (settings.MusicShuffle)
            {
                var last = order[pos];
                var start = Album.Tracks.Count > 1 ? (last + 1 + rng.Next(Album.Tracks.Count - 1)) % Album.Tracks.Count : 0;
                BuildOrder(start);
            }
            else pos = 0;
        }
        else pos++;
        Load(play: wasPlaying);
    }

    public void Previous()
    {
        if (Album is null || order.Count == 0) return;
        // like any player: past 3 s, "previous" restarts the track
        if (player.PlaybackSession.Position > TimeSpan.FromSeconds(3)) { player.PlaybackSession.Position = TimeSpan.Zero; return; }
        var wasPlaying = IsPlaying;
        if (ShuffleMode == ShuffleMode.All && history.Count > 0) { _ = ShuffleAllBackAsync(wasPlaying); return; }
        pos = pos > 0 ? pos - 1 : order.Count - 1;
        Load(play: wasPlaying);
    }

    // ---- shuffle all: a random song from a random album each time (recent songs avoided); PREVIOUS walks back ----
    readonly List<(string Album, int Track)> history = [];
    readonly Queue<string> recent = new();
    bool hopping;

    async Task ShuffleAllNextAsync(bool play)
    {
        if (hopping || Album is null) return;
        hopping = true;
        try
        {
            history.Add((Album.Id, order[pos]));
            if (history.Count > 100) history.RemoveAt(0);
            for (var attempt = 0; attempt < 6; attempt++)
            {
                var ai = rng.Next(albums.Count);
                var a = await GetAlbumAsync(albums[ai].Id);
                if (a is null || a.Tracks.Count == 0) continue;
                var t = rng.Next(a.Tracks.Count);
                var key = a.Id + "#" + t;
                if (recent.Contains(key) && attempt < 5) continue;
                recent.Enqueue(key);
                while (recent.Count > 40) recent.Dequeue();
                pausedForGame = false;
                await LoadAlbumAsync(ai, play, t);
                return;
            }
            // nothing else loaded: next song in this album
            pos = (pos + 1) % order.Count;
            Load(play);
        }
        catch (Exception ex) { StartupLog.Write("music", $"Shuffle all hop failed: {ex.GetType().Name}"); }
        finally { hopping = false; }
    }

    async Task ShuffleAllBackAsync(bool play)
    {
        if (hopping) return;
        hopping = true;
        try
        {
            var (id, track) = history[^1];
            history.RemoveAt(history.Count - 1);
            var i = albums.FindIndex(a => a.Id == id);
            if (i >= 0) await LoadAlbumAsync(i, play, track);
        }
        finally { hopping = false; }
    }

    /// <summary>Shuffle off -> shuffle this album -> shuffle all albums -> off.</summary>
    public void ToggleShuffle()
    {
        switch (ShuffleMode)
        {
            case ShuffleMode.Off: settings.MusicShuffle = true; settings.MusicShuffleAll = false; break;
            case ShuffleMode.Album: settings.MusicShuffle = true; settings.MusicShuffleAll = true; break;
            default: settings.MusicShuffle = false; settings.MusicShuffleAll = false; break;
        }
        history.Clear();
        settings.Save();
        if (Album is not null && order.Count > 0) BuildOrder(order[pos]);
        Changed?.Invoke();
    }

    public void CycleRepeat()
    {
        settings.MusicRepeat = settings.MusicRepeat switch { RepeatMode.All => RepeatMode.One, RepeatMode.One => RepeatMode.Off, _ => RepeatMode.All };
        settings.Save();
        Changed?.Invoke();
    }

    public void ToggleMute()
    {
        settings.MusicMuted = !settings.MusicMuted;
        settings.Save();
        ApplyVolume();
        Changed?.Invoke();
    }

    public void SetVolume(double v)
    {
        settings.MusicVolume = Math.Clamp(v, 0, 1);
        if (settings.MusicVolume > 0 && settings.MusicMuted) settings.MusicMuted = false;
        settings.Save();
        ApplyVolume();
        Changed?.Invoke();
    }

    void ApplyVolume() => player.Volume = settings.MusicMuted ? 0 : settings.MusicVolume;

    public void Seek(double fraction)
    {
        var d = Duration;
        if (d > TimeSpan.Zero) player.PlaybackSession.Position = TimeSpan.FromSeconds(Math.Clamp(fraction, 0, 0.999) * d.TotalSeconds);
    }

    /// <summary>A game is starting: stop the music so it never plays under the game.</summary>
    public void PauseForGame()
    {
        if (IsPlaying) { pausedForGame = true; player.Pause(); Changed?.Invoke(); }
    }

    /// <summary>Back in the launcher: pick the music back up if a game paused it.</summary>
    public void ResumeAfterGame()
    {
        if (!pausedForGame) return;
        pausedForGame = false;
        player.Play();
        Changed?.Invoke();
    }

    readonly HashSet<string> specLoading = [];

    async Task LoadSpectrumAsync(Album album, AlbumTrack t)
    {
        var info = album.Spectrum!;
        var key = album.Id + "/" + t.File;
        if (!specLoading.Add(key)) return;
        try
        {
            var file = Path.ChangeExtension(t.File, info.Ext);
            var cache = Path.Combine(AppPaths.Root, "music", SafeId(album.Id), file);
            byte[] data;
            if (File.Exists(cache)) data = await File.ReadAllBytesAsync(cache);
            else
            {
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
                data = await http.GetByteArrayAsync(album.Base + file, cts.Token);
                await File.WriteAllBytesAsync(cache, data);
            }
            if (data.Length >= info.Bands) t.Spec = data;
        }
        catch (Exception ex) { StartupLog.Write("music", $"Spectrum {t.File} unavailable: {ex.GetType().Name}"); }
        finally { specLoading.Remove(key); }
    }

    /// <summary>Visualizer bands 0..1 (low to high) for the current position, interpolated between frames.
    /// False when there is no spectrum data for this track (the UI then falls back to the L/R peaks).</summary>
    public bool Spectrum(double[] bands)
    {
        var t = Current;
        var info = Album?.Spectrum;
        if (t?.Spec is not { } spec || info is null) return false;
        if (!IsPlaying || settings.MusicMuted) { Array.Clear(bands); return true; }
        var n = info.Bands;
        var frames = spec.Length / n;
        var pos = player.PlaybackSession.Position.TotalSeconds * info.Fps;
        var i = (int)pos;
        if (i < 0 || i >= frames) { Array.Clear(bands); return true; }
        var j = Math.Min(i + 1, frames - 1);
        var f = pos - i;
        for (int b = 0; b < bands.Length; b++)
        {
            var src = Math.Min(n - 1, b * n / bands.Length);
            bands[b] = (spec[i * n + src] * (1 - f) + spec[j * n + src] * f) / 255.0;
        }
        return true;
    }

    /// <summary>Current L/R peak level 0..1 from the precomputed meter data (0 when paused or muted).</summary>
    public (double L, double R) Levels()
    {
        var t = Current;
        if (t?.L is null || t.R is null || !IsPlaying || settings.MusicMuted) return (0, 0);
        var i = (int)(player.PlaybackSession.Position.TotalSeconds * t.Fps);
        if (i < 0 || i >= t.L.Length) return (0, 0);
        var gain = Math.Sqrt(settings.MusicVolume); // follow the volume knob a little, like a post-fader meter
        return (t.L[i] / 255.0 * gain, t.R[i] / 255.0 * gain);
    }

    public void Dispose() => player.Dispose();
}
