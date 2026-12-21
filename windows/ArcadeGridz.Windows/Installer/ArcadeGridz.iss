#define MyAppName "ArcadeGridz"
#ifndef MyAppVersion
  #define MyAppVersion "0.1.1"
#endif
#define MyAppPublisher "GRiDDiM"
#define MyAppURL "https://arcadegridz.com"
#define MyAppExeName "ArcadeGridz.exe"

[Setup]
AppId={{AD8C06E7-2695-4D6F-93D4-0CA83D18E989}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppCopyright=Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved.
AppPublisherURL={#MyAppURL}
AppSupportURL=https://github.com/GRiDDiM/arcadegridz/issues
AppUpdatesURL=https://github.com/GRiDDiM/arcadegridz/releases
DefaultDirName={autopf}\ArcadeGridz
DefaultGroupName=ArcadeGridz
DisableProgramGroupPage=yes
OutputDir=..\publish\installer
OutputBaseFilename=ArcadeGridz-Setup-x64
SetupIconFile=..\ArcadeGridz.App\Assets\ArcadeGridz.ico
UninstallDisplayIcon={app}\Assets\ArcadeGridz.ico
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=commandline
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
CloseApplications=yes
RestartApplications=no
AppMutex=ArcadeGridz-AD8C06E7-2695-4D6F-93D4-0CA83D18E989
ChangesAssociations=no
UsePreviousAppDir=yes
UsePreviousGroup=yes
UsePreviousTasks=yes
Uninstallable=yes
VersionInfoVersion={#MyAppVersion}.0
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription=ArcadeGridz Windows Installer
VersionInfoProductName={#MyAppName}
VersionInfoProductVersion={#MyAppVersion}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[InstallDelete]
; v0.1.89 renamed the exe from ArcadeGridz.App.exe; clear the old build files on upgrade
Type: files; Name: "{app}\ArcadeGridz.App.exe"
Type: files; Name: "{app}\ArcadeGridz.App.dll"
Type: files; Name: "{app}\ArcadeGridz.App.pdb"
Type: files; Name: "{app}\ArcadeGridz.App.deps.json"
Type: files; Name: "{app}\ArcadeGridz.App.runtimeconfig.json"

[Files]
Source: "..\publish\ArcadeGridz\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\ArcadeGridz"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\Assets\ArcadeGridz.ico"
Name: "{group}\Uninstall ArcadeGridz"; Filename: "{uninstallexe}"
Name: "{autodesktop}\ArcadeGridz"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\Assets\ArcadeGridz.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Launch ArcadeGridz"; WorkingDir: "{app}"; Flags: nowait postinstall runasoriginaluser; Check: ShouldLaunchArcadeGridz

[Code]
function HasCommandLineParameter(const Value: String): Boolean;
var
  Index: Integer;
begin
  Result := False;
  for Index := 1 to ParamCount do
    if CompareText(ParamStr(Index), Value) = 0 then
    begin
      Result := True;
      Exit;
    end;
end;

function ShouldLaunchArcadeGridz: Boolean;
begin
  Result := not HasCommandLineParameter('/NOLAUNCH');
end;

// /ALLUSERS install (the app's MOVE TO PROGRAM FILES button): once the Program Files copy is in,
// silently remove the old per-user copy from AppData\Local\Programs. User data in %LOCALAPPDATA%\ArcadeGridz is kept.
const UserUninstKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{AD8C06E7-2695-4D6F-93D4-0CA83D18E989}_is1';
procedure RemovePerUserCopy();
var
  Uninst: String;
  Rc: Integer;
begin
  if not IsAdminInstallMode then Exit;
  if not RegQueryStringValue(HKCU, UserUninstKey, 'UninstallString', Uninst) then Exit;
  Uninst := RemoveQuotes(Uninst);
  if not FileExists(Uninst) then Exit;
  if CompareText(ExtractFileDir(Uninst), ExpandConstant('{app}')) = 0 then Exit;
  Exec(Uninst, '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  Log('Removed per-user copy: ' + Uninst + ' rc=' + IntToStr(Rc));
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then RemovePerUserCopy();
end;
