// Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training.
using Microsoft.UI.Dispatching;
using Windows.Gaming.Input;

namespace ArcadeGridz.App.Services;

public enum PadAction { Up, Down, Left, Right, A, B, LB, RB, ExitCombo }

public sealed class GamepadService : IDisposable
{
    const int PollMilliseconds = 16;
    const long InitialRepeatDelayMilliseconds = 320;
    const long RepeatIntervalMilliseconds = 105;
    const double AxisPressLow = 0.28;
    const double AxisReleaseLow = 0.42;
    const double AxisPressHigh = 0.72;
    const double AxisReleaseHigh = 0.58;

    readonly DispatcherQueueTimer timer;
    readonly bool[] directionHeld = new bool[4];
    readonly long[] nextRepeatAt = new long[4];
    RawGameController? activeRaw;
    bool[] rawButtons = [];
    bool[] previousRawButtons = [];
    GameControllerSwitchPosition[] rawSwitches = [];
    double[] rawAxes = [];
    DateTime comboSince;
    bool comboSent;
    bool loggedNoController;
    int rawA = 1, rawB = 0;

    // Axis safety. Generic USB pads (this one has no hat switch, its d-pad is axes 0/1) can read 0.0 (= "left/up
    // held") until their first real HID report, or rest off-centre. Either pins the launcher focus to one row so
    // only left/right seem to work. So: axes are ignored until the pad has sent a real report (any change from the
    // connect snapshot), and a direction that stays held at exactly the same value for StuckMs with no other input
    // is treated as the new centre for that axis until the value moves.
    const long StuckMs = 6000;
    double[] connectAxes = [];
    bool axesArmed;
    readonly double?[] axisNeutral = new double?[2];   // re-centred value per axis (null = 0.5)
    readonly long[] heldSince = new long[4];
    readonly double[] heldValue = new double[4];
    long lastLoggedDirection;

    public event Action<PadAction>? Pressed;

    /// <summary>The live state of a RAW (non-XInput) controller in the web "standard" gamepad layout: 16 buttons
    /// (0 bottom face, 1 right face, 2 left face, 3 top face, 4 LB, 5 RB, 6 LT, 7 RT, 8 select, 9 start, 12-15 d-pad
    /// up/down/left/right) plus the left stick (-1..1). WebView2's own Gamepad API does not see every generic
    /// Bluetooth / DirectInput pad that Windows.Gaming.Input does, so the launcher worked and the games did not.
    /// MainWindow forwards this to the open web game, where apphost.js presents it as a standard gamepad.
    /// Raised on change and at least twice a second while ANY controller is connected, merged across all of them
    /// (recognised gamepads too: WebView2 doesn't reliably see Bluetooth pads that Windows maps as gamepads either).</summary>
    public event Action<bool[], double, double>? HostPad;
    readonly bool[] hostSent = new bool[16];
    double hostSentX, hostSentY;
    long hostSentAt;

    public GamepadService(DispatcherQueue queue)
    {
        timer = queue.CreateTimer();
        timer.Interval = TimeSpan.FromMilliseconds(PollMilliseconds);
        timer.Tick += Tick;
        timer.Start();
    }

    /// <summary>One poll's merged input from every connected controller (OR of buttons, strongest stick).</summary>
    sealed class PadState
    {
        public bool Up, Down, Left, Right, A, B, LB, RB, Combo, Any;
        public readonly bool[] Host = new bool[16];
        public double X, Y;
        public void Stick(double x, double y)
        {
            if (Math.Abs(x) > Math.Abs(X)) X = x;
            if (Math.Abs(y) > Math.Abs(Y)) Y = y;
        }
    }

    bool prevA, prevB, prevLB, prevRB;
    int loggedGamepads = -1;

    void Tick(DispatcherQueueTimer sender, object args)
    {
        // Every connected controller counts, merged: a recognised gamepad (XInput or a Bluetooth pad Windows maps as one,
        // e.g. "Wireless Gamepad") AND a generic raw pad (e.g. the USB SNES pad) can be plugged in together. Reading only
        // the first one meant the other did nothing at all.
        var gamepads = Gamepad.Gamepads.ToList();
        if (gamepads.Count != loggedGamepads)
        {
            loggedGamepads = gamepads.Count;
            if (gamepads.Count > 0) StartupLog.Write("controller", $"Recognised gamepads connected: {gamepads.Count}");
        }
        RawGameController? raw = null;
        foreach (var r in RawGameController.RawGameControllers)
        {
            if (gamepads.Any(g => SameDevice(r, g))) continue; // just the raw view of a gamepad we already read
            raw = r;
            break;
        }

        var state = new PadState();
        if (gamepads.Count == 0 && raw is null)
        {
            ResetRaw();
            if (!loggedNoController)
            {
                StartupLog.Write("controller", "No Gamepad or RawGameController detected.");
                loggedNoController = true;
            }
            Emit(state);
            return;
        }
        loggedNoController = false;

        foreach (var pad in gamepads) ReadGamepad(pad, state);
        if (raw is not null) ReadRawController(raw, state);
        else if (activeRaw is not null) ResetRaw();
        Emit(state);
    }

    static bool SameDevice(RawGameController r, Gamepad g)
    {
        try
        {
            var rg = RawGameController.FromGameController(g);
            return rg is not null && (ReferenceEquals(rg, r) || rg.NonRoamableId == r.NonRoamableId);
        }
        catch { return false; }
    }

    void Emit(PadState s)
    {
        EmitDirection(0, s.Up, PadAction.Up);
        EmitDirection(1, s.Down, PadAction.Down);
        EmitDirection(2, s.Left, PadAction.Left);
        EmitDirection(3, s.Right, PadAction.Right);
        if (s.A && !prevA) Pressed?.Invoke(PadAction.A);
        if (s.B && !prevB) Pressed?.Invoke(PadAction.B);
        if (s.LB && !prevLB) Pressed?.Invoke(PadAction.LB);
        if (s.RB && !prevRB) Pressed?.Invoke(PadAction.RB);
        prevA = s.A; prevB = s.B; prevLB = s.LB; prevRB = s.RB;
        UpdateExitCombo(s.Combo);
        if (s.Any) PublishHostPad(s);
    }

    void ReadGamepad(Gamepad pad, PadState s)
    {
        var reading = pad.GetCurrentReading();
        var buttons = reading.Buttons;
        bool On(GamepadButtons m) => (buttons & m) != 0;
        s.Any = true;
        s.Up |= On(GamepadButtons.DPadUp);
        s.Down |= On(GamepadButtons.DPadDown);
        s.Left |= On(GamepadButtons.DPadLeft);
        s.Right |= On(GamepadButtons.DPadRight);
        // Network-wide SNES/Nintendo layout (same as 2DISO, Potato Mode and every web game):
        // the RIGHT face button (SNES A, Xbox "B") confirms, the BOTTOM one (SNES B, Xbox "A") goes back.
        s.A |= On(GamepadButtons.B);
        s.B |= On(GamepadButtons.A);
        s.LB |= On(GamepadButtons.LeftShoulder);
        s.RB |= On(GamepadButtons.RightShoulder);
        s.Combo |= On(GamepadButtons.View) && On(GamepadButtons.Menu);
        // web "standard" layout for the games (0 bottom, 1 right, 2 left, 3 top ... 12-15 d-pad)
        var h = s.Host;
        h[0] |= On(GamepadButtons.A); h[1] |= On(GamepadButtons.B); h[2] |= On(GamepadButtons.X); h[3] |= On(GamepadButtons.Y);
        h[4] |= On(GamepadButtons.LeftShoulder); h[5] |= On(GamepadButtons.RightShoulder);
        h[6] |= reading.LeftTrigger > 0.5; h[7] |= reading.RightTrigger > 0.5;
        h[8] |= On(GamepadButtons.View); h[9] |= On(GamepadButtons.Menu);
        h[10] |= On(GamepadButtons.LeftThumbstick); h[11] |= On(GamepadButtons.RightThumbstick);
        h[12] |= On(GamepadButtons.DPadUp); h[13] |= On(GamepadButtons.DPadDown);
        h[14] |= On(GamepadButtons.DPadLeft); h[15] |= On(GamepadButtons.DPadRight);
        double x = reading.LeftThumbstickX, y = -reading.LeftThumbstickY;
        if (Math.Abs(x) < 0.12) x = 0;
        if (Math.Abs(y) < 0.12) y = 0;
        s.Stick(x, y);
    }

    void ReadRawController(RawGameController raw, PadState s)
    {
        if (!ReferenceEquals(activeRaw, raw))
        {
            activeRaw = raw;
            rawButtons = new bool[(int)raw.ButtonCount];
            previousRawButtons = new bool[(int)raw.ButtonCount];
            rawSwitches = new GameControllerSwitchPosition[(int)raw.SwitchCount];
            rawAxes = new double[(int)raw.AxisCount];
            raw.GetCurrentReading(rawButtons, rawSwitches, rawAxes);
            connectAxes = (double[])rawAxes.Clone();
            axesArmed = false;
            axisNeutral[0] = axisNeutral[1] = null;
            Array.Clear(heldSince);
            StartupLog.Write("controller", $"Raw axes at connect: [{string.Join(", ", rawAxes.Select(v => v.ToString("0.000")))}] (ignored until the pad reports)");
            // Generic USB SNES pads ("USB,2-axis 8-button gamepad", iBuffalo/Retrolink 0583:2060 and clones) report raw
            // button 0 = A (right face) and 1 = B (bottom face). Browsers remap these to the standard layout for the web
            // games, but Windows.Gaming.Input hands us the raw order, so confirm/back were swapped in the launcher.
            var snesRaw = raw.HardwareVendorId == 0x0583 || (raw.ButtonCount == 8 && raw.AxisCount == 2 && raw.SwitchCount == 0);
            rawA = snesRaw ? 0 : 1; rawB = snesRaw ? 1 : 0;
            StartupLog.Write("controller",
                $"Raw controller connected: name={raw.DisplayName}; vid=0x{raw.HardwareVendorId:X4}; pid=0x{raw.HardwareProductId:X4}; buttons={raw.ButtonCount}; switches={raw.SwitchCount}; axes={raw.AxisCount}; layout={(snesRaw ? "snes-raw (A=0,B=1)" : "standard (A=1,B=0)")}");
        }

        raw.GetCurrentReading(rawButtons, rawSwitches, rawAxes);
        s.Any = true;

        var up = false;
        var down = false;
        var left = false;
        var right = false;
        if (rawSwitches.Length > 0)
        {
            var position = rawSwitches[0];
            up = position is GameControllerSwitchPosition.Up or GameControllerSwitchPosition.UpLeft or GameControllerSwitchPosition.UpRight;
            down = position is GameControllerSwitchPosition.Down or GameControllerSwitchPosition.DownLeft or GameControllerSwitchPosition.DownRight;
            left = position is GameControllerSwitchPosition.Left or GameControllerSwitchPosition.UpLeft or GameControllerSwitchPosition.DownLeft;
            right = position is GameControllerSwitchPosition.Right or GameControllerSwitchPosition.UpRight or GameControllerSwitchPosition.DownRight;
        }
        else if (rawAxes.Length >= 2)
        {
            if (!axesArmed)
            {
                var changed = false;
                for (var i = 0; i < rawAxes.Length && i < connectAxes.Length; i++)
                    if (Math.Abs(rawAxes[i] - connectAxes[i]) > 0.001) changed = true;
                for (var i = 0; i < rawButtons.Length; i++)
                    if (rawButtons[i]) changed = true;
                if (changed)
                {
                    axesArmed = true;
                    StartupLog.Write("controller", $"Raw axes live: [{string.Join(", ", rawAxes.Select(v => v.ToString("0.000")))}]");
                }
            }
            if (axesArmed)
            {
                var x = Recentre(0, rawAxes[0]);
                var y = Recentre(1, rawAxes[1]);
                left = LowAxisActive(x, directionHeld[2]);
                right = HighAxisActive(x, directionHeld[3]);
                up = LowAxisActive(y, directionHeld[0]);
                down = HighAxisActive(y, directionHeld[1]);
                var anyButton = rawButtons.Any(b => b);
                left = NotStuck(2, left, rawAxes[0], 0, anyButton);
                right = NotStuck(3, right, rawAxes[0], 0, anyButton);
                up = NotStuck(0, up, rawAxes[1], 1, anyButton);
                down = NotStuck(1, down, rawAxes[1], 1, anyButton);
            }
        }

        s.Up |= up; s.Down |= down; s.Left |= left; s.Right |= right;
        // rawA = right face (confirm), rawB = bottom face (back)
        s.A |= IsPressed(rawButtons, rawA);
        s.B |= IsPressed(rawButtons, rawB);
        s.LB |= IsPressed(rawButtons, 4);
        s.RB |= IsPressed(rawButtons, 5);
        s.Combo |= (IsPressed(rawButtons, 6) && IsPressed(rawButtons, 7)) || (IsPressed(rawButtons, 8) && IsPressed(rawButtons, 9));

        for (var i = 0; i < rawButtons.Length; i++)
        {
            if (rawButtons[i] && !previousRawButtons[i])
                StartupLog.Write("controller", $"raw button pressed: index={i}; label={raw.GetButtonLabel(i)}");
        }

        var b = s.Host;
        b[1] |= IsPressed(rawButtons, rawA);
        b[0] |= IsPressed(rawButtons, rawB);
        var snes = rawA == 0;
        b[2] |= IsPressed(rawButtons, snes ? 3 : 2);
        b[3] |= IsPressed(rawButtons, snes ? 2 : 3);
        b[4] |= IsPressed(rawButtons, 4);
        b[5] |= IsPressed(rawButtons, 5);
        if (rawButtons.Length >= 10)
        {
            b[6] |= IsPressed(rawButtons, 6); b[7] |= IsPressed(rawButtons, 7);
            b[8] |= IsPressed(rawButtons, 8); b[9] |= IsPressed(rawButtons, 9);
            b[10] |= IsPressed(rawButtons, 10); b[11] |= IsPressed(rawButtons, 11);
        }
        else
        {
            b[8] |= IsPressed(rawButtons, 6); b[9] |= IsPressed(rawButtons, 7);
        }
        b[12] |= up; b[13] |= down; b[14] |= left; b[15] |= right;
        // a pad with a hat switch keeps its d-pad there, so axes 0/1 are a real left stick; without one the axes ARE the d-pad
        if (rawSwitches.Length > 0 && rawAxes.Length >= 2)
        {
            var x = Math.Clamp((rawAxes[0] - 0.5) * 2, -1, 1);
            var y = Math.Clamp((rawAxes[1] - 0.5) * 2, -1, 1);
            if (Math.Abs(x) < 0.12) x = 0;
            if (Math.Abs(y) < 0.12) y = 0;
            s.Stick(x, y);
        }

        Array.Copy(rawButtons, previousRawButtons, rawButtons.Length);
    }

    void PublishHostPad(PadState s)
    {
        if (HostPad is null) return;
        var b = s.Host;
        double x = s.X, y = s.Y;
        var now = Environment.TickCount64;
        var changed = Math.Abs(x - hostSentX) > 0.02 || Math.Abs(y - hostSentY) > 0.02;
        for (var i = 0; i < 16 && !changed; i++) changed = b[i] != hostSent[i];
        if (!changed && now - hostSentAt < 400) return;
        Array.Copy(b, hostSent, 16);
        hostSentX = x; hostSentY = y; hostSentAt = now;
        HostPad?.Invoke((bool[])b.Clone(), x, y);
    }

    // shift a re-centred axis back so its new rest value reads as 0.5
    double Recentre(int axis, double value)
    {
        if (axisNeutral[axis] is not { } n) return value;
        if (Math.Abs(value - n) > 0.2) { axisNeutral[axis] = null; StartupLog.Write("controller", $"Axis {axis} moved off its stuck value; centre restored"); return value; }
        return 0.5;
    }

    bool NotStuck(int dir, bool active, double value, int axis, bool anyButton)
    {
        var now = Environment.TickCount64;
        if (!active) { heldSince[dir] = 0; return false; }
        if (heldSince[dir] == 0 || Math.Abs(value - heldValue[dir]) > 0.001 || anyButton)
        {
            heldSince[dir] = now;
            heldValue[dir] = value;
            return true;
        }
        if (now - heldSince[dir] < StuckMs) return true;
        axisNeutral[axis] = value;
        heldSince[dir] = 0;
        StartupLog.Write("controller", $"Axis {axis} stuck at {value:0.000} for {StuckMs / 1000}s with no other input; treating it as centre");
        return false;
    }

    static bool LowAxisActive(double value, bool wasHeld) =>
        wasHeld ? value < AxisReleaseLow : value <= AxisPressLow;

    static bool HighAxisActive(double value, bool wasHeld) =>
        wasHeld ? value > AxisReleaseHigh : value >= AxisPressHigh;

    void EmitDirection(int index, bool active, PadAction action)
    {
        var now = Environment.TickCount64;
        if (!active)
        {
            directionHeld[index] = false;
            nextRepeatAt[index] = 0;
            return;
        }

        if (!directionHeld[index])
        {
            directionHeld[index] = true;
            nextRepeatAt[index] = now + InitialRepeatDelayMilliseconds;
            if (now - lastLoggedDirection > 150)
            {
                lastLoggedDirection = now;
                StartupLog.Write("controller", $"dir {action}; axes=[{string.Join(", ", rawAxes.Select(v => v.ToString("0.000")))}]");
            }
            Pressed?.Invoke(action);
            return;
        }

        if (now < nextRepeatAt[index])
            return;

        // Emit at most once per poll. Reset from the current time instead of
        // catching up after a busy UI frame, which prevents queued bursts.
        nextRepeatAt[index] = now + RepeatIntervalMilliseconds;
        Pressed?.Invoke(action);
    }

    void UpdateExitCombo(bool held)
    {
        if (held)
        {
            if (comboSince == default)
                comboSince = DateTime.UtcNow;
            if (!comboSent && DateTime.UtcNow - comboSince >= TimeSpan.FromMilliseconds(600))
            {
                comboSent = true;
                Pressed?.Invoke(PadAction.ExitCombo);
            }
        }
        else
        {
            comboSince = default;
            comboSent = false;
        }
    }

    static bool IsPressed(bool[] buttons, int index) =>
        index >= 0 && index < buttons.Length && buttons[index];

    void ResetDirections()
    {
        Array.Clear(directionHeld);
        Array.Clear(nextRepeatAt);
        Array.Clear(heldSince);
    }

    void ResetRaw()
    {
        activeRaw = null;
        rawButtons = [];
        previousRawButtons = [];
        rawSwitches = [];
        rawAxes = [];
        ResetDirections();
        comboSince = default;
        comboSent = false;
    }

    public void Dispose() => timer.Stop();
}
