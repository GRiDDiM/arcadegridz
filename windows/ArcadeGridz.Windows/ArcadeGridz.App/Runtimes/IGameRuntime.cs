// Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training.
using ArcadeGridz.App.Models;
namespace ArcadeGridz.App.Runtimes;
public interface IGameRuntime { bool CanRun(GameEntry game); Task LaunchAsync(GameEntry game,CancellationToken ct=default); Task ExitAsync(); event EventHandler? Exited; }
