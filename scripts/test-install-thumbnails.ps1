# Installs HEIC Viewer for real, checks that Windows then draws .heic thumbnails, and
# checks that uninstalling takes the thumbnail extension away again.
#
#   powershell -File scripts/test-install-thumbnails.ps1 -Setup release\HEIC-Viewer-Setup-1.1.0.exe
param(
	[Parameter(Mandatory = $true)][string]$Setup,
	[string]$Fixtures = "test/fixtures",
	[string]$OutDir = "thumbnails"
)

$ErrorActionPreference = "Stop"

$clsid = "{8A8E82B6-E246-4055-BA24-695ECF408FF3}"
$slot = "ShellEx\{e357fccd-a995-4576-b01f-234630154e96}"
$classes = "HKCU:\Software\Classes"
$ask = Join-Path $PSScriptRoot "test-explorer-thumbnail.ps1"
$work = Join-Path ([IO.Path]::GetTempPath()) ("heic-thumbs-" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
New-Item -ItemType Directory -Force $work, $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path
$Fixtures = (Resolve-Path $Fixtures).Path

# Every check gets its own copy of the photo, so Windows' thumbnail cache cannot
# answer from an earlier attempt.
$copies = 0
function Fresh([string]$name, [string]$extension) {
	$script:copies++
	$to = Join-Path $work ("photo-{0}{1}" -f $script:copies, $extension)
	Copy-Item (Join-Path $Fixtures $name) $to
	return $to
}

# Starts a program the way a normal desktop program runs. Build machines run everything
# as an elevated administrator, and Windows ignores per-user extensions for elevated
# programs, so the thumbnail check has to step down first.
Add-Type -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public static class Unelevated {
	[StructLayout(LayoutKind.Sequential)]
	struct SID_AND_ATTRIBUTES { public IntPtr Sid; public uint Attributes; }
	[StructLayout(LayoutKind.Sequential)]
	struct TOKEN_MANDATORY_LABEL { public SID_AND_ATTRIBUTES Label; }
	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	struct STARTUPINFO {
		public int cb; public string lpReserved; public string lpDesktop; public string lpTitle;
		public int dwX; public int dwY; public int dwXSize; public int dwYSize;
		public int dwXCountChars; public int dwYCountChars; public int dwFillAttribute; public int dwFlags;
		public short wShowWindow; public short cbReserved2;
		public IntPtr lpReserved2; public IntPtr hStdInput; public IntPtr hStdOutput; public IntPtr hStdError;
	}
	[StructLayout(LayoutKind.Sequential)]
	struct PROCESS_INFORMATION { public IntPtr hProcess; public IntPtr hThread; public int dwProcessId; public int dwThreadId; }

	[DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
	[DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
	[DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
	[DllImport("advapi32.dll", SetLastError = true)]
	static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
	[DllImport("advapi32.dll", SetLastError = true)]
	static extern bool DuplicateTokenEx(IntPtr token, uint access, IntPtr attributes, int level, int type, out IntPtr copy);
	[DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
	static extern bool ConvertStringSidToSid(string text, out IntPtr sid);
	[DllImport("advapi32.dll")] static extern int GetLengthSid(IntPtr sid);
	[DllImport("advapi32.dll", SetLastError = true)]
	static extern bool SetTokenInformation(IntPtr token, int kind, ref TOKEN_MANDATORY_LABEL info, int length);
	[DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
	static extern bool CreateProcessAsUser(IntPtr token, string application, StringBuilder commandLine,
		IntPtr processAttributes, IntPtr threadAttributes, bool inheritHandles, uint flags, IntPtr environment,
		string directory, ref STARTUPINFO startup, out PROCESS_INFORMATION info);

	// Runs the command at medium integrity, the level Explorer runs at. Returns its exit code.
	public static int Run(string commandLine, string directory) {
		IntPtr own, medium, sid;
		if (!OpenProcessToken(GetCurrentProcess(), 0xF01FF, out own)) throw new Win32Exception();
		if (!DuplicateTokenEx(own, 0xF01FF, IntPtr.Zero, 2, 1, out medium)) throw new Win32Exception();
		if (!ConvertStringSidToSid("S-1-16-8192", out sid)) throw new Win32Exception();
		TOKEN_MANDATORY_LABEL label = new TOKEN_MANDATORY_LABEL();
		label.Label.Sid = sid;
		label.Label.Attributes = 0x20;
		int size = Marshal.SizeOf(typeof(TOKEN_MANDATORY_LABEL)) + GetLengthSid(sid);
		if (!SetTokenInformation(medium, 25, ref label, size)) throw new Win32Exception();
		STARTUPINFO startup = new STARTUPINFO();
		startup.cb = Marshal.SizeOf(typeof(STARTUPINFO));
		PROCESS_INFORMATION info;
		if (!CreateProcessAsUser(medium, null, new StringBuilder(commandLine), IntPtr.Zero, IntPtr.Zero, false,
				0x08000000, IntPtr.Zero, directory, ref startup, out info)) throw new Win32Exception();
		if (WaitForSingleObject(info.hProcess, 180000) != 0) return -1;
		uint code;
		GetExitCodeProcess(info.hProcess, out code);
		return (int)code;
	}
}
"@

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$elevated = (New-Object Security.Principal.WindowsPrincipal $identity).IsInRole(
	[Security.Principal.WindowsBuiltInRole]::Administrator)
$mode = if ($elevated) { "unelevated" } else { "direct" }

# Asks Windows for a thumbnail. Throws if the answer is not the expected one.
function Ask([hashtable]$options) {
	if ($script:mode -eq "direct") {
		& $ask @options
		return
	}
	$log = Join-Path $work "ask.log"
	Remove-Item $log -ErrorAction SilentlyContinue
	$options = $options.Clone()
	$options.Assembly = $helper
	$arguments = ($options.GetEnumerator() | ForEach-Object {
		if ($_.Value -is [bool]) { "-$($_.Key)" } else { "-$($_.Key) '$($_.Value)'" }
	}) -join " "
	$command = "try { & '$ask' $arguments *> '$log' } catch { `$_ | Out-File -Append '$log'; exit 1 }"
	$code = [Unelevated]::Run("powershell.exe -NoProfile -ExecutionPolicy Bypass -Command `"$command`"", $work)
	if (Test-Path $log) { Get-Content $log | Write-Host }
	if ($code -ne 0) { throw "the check failed when run as a normal program (exit code $code)" }
}

function Value([string]$key) {
	$item = Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue
	if ($item) { return $item."(default)" }
	return $null
}

# Built once here, where the compiler may run, for the stepped-down checks to load.
$helper = Join-Path $work "ShellThumbnail.dll"
& $ask -CompileTo $helper

$mirror = "HKLM:\Software\Classes\CLSID\$clsid"
try {
	try {
		$script:mode = "direct"
		& $ask -File (Fresh "photo.heic" ".heic") -ExpectNone
	} catch {
		Write-Host "note: this machine already draws HEIC thumbnails, so the comparison proves less"
	}

	Write-Host "Installing $Setup"
	$installer = Start-Process (Resolve-Path $Setup).Path -ArgumentList "/S" -PassThru
	$null = $installer.Handle
	if (-not $installer.WaitForExit(300000)) { throw "The installer did not finish" }
	# The installer can return a moment before its last steps have landed.
	for ($i = 0; $i -lt 30 -and -not (Value "$classes\CLSID\$clsid\InprocServer32"); $i++) { Start-Sleep -Seconds 1 }

	$dll = Value "$classes\CLSID\$clsid\InprocServer32"
	if (-not $dll) {
		# Say what is there, so a failure here can be told apart from a failed install.
		Write-Host "installer exit code: $($installer.ExitCode), waited $i s for the registration"
		$home1 = Join-Path $env:LOCALAPPDATA "Programs\heic-viewer"
		Write-Host "install folder exists: $(Test-Path $home1)"
		if (Test-Path $home1) {
			Get-ChildItem $home1 | ForEach-Object { Write-Host "  $($_.Name)" }
			Write-Host "thumbnail DLL installed: $(Test-Path (Join-Path $home1 'resources\HeicThumbnail.dll'))"
		}
		Write-Host "app registered as installed: $(Test-Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*heic*')"
		Write-Host "file type registered: $(Value "$classes\.heic")"
		throw "The installer did not register the thumbnail extension"
	}
	if (-not (Test-Path -LiteralPath $dll)) { throw "The registered thumbnail DLL is missing: $dll" }
	foreach ($type in ".heic", ".heif", "SystemFileAssociations\.heic", "SystemFileAssociations\.heif", "HEIC Photo") {
		if ((Value "$classes\$type\$slot") -ne $clsid) { throw "The thumbnail extension is not listed for $type" }
	}
	Write-Host "ok  installed and registered for the current user: $dll"

	$script:mode = if ($elevated) { "unelevated" } else { "direct" }
	try {
		Ask @{ File = (Fresh "photo.heic" ".heic"); Size = 256; Out = (Join-Path $OutDir "explorer-256.png") }
		Write-Host "ok  thumbnail drawn through the per-user install, as a normal program ($mode)"
	} catch {
		if (-not $elevated) { throw }
		# Stepping down did not work here. Fall back to listing the same DLL for all
		# users, which an elevated program is allowed to see.
		Write-Host "note: could not check as a normal program ($_); listing the DLL machine-wide for the check"
		New-Item -Path "$mirror\InprocServer32" -Force | Out-Null
		Set-ItemProperty -LiteralPath "$mirror\InprocServer32" -Name "(default)" -Value $dll
		Set-ItemProperty -LiteralPath "$mirror\InprocServer32" -Name "ThreadingModel" -Value "Apartment"
		$script:mode = "direct"
		Ask @{ File = (Fresh "photo.heic" ".heic"); Size = 256; Out = (Join-Path $OutDir "explorer-256.png") }
		Write-Host "ok  thumbnail drawn by Windows with the installed DLL listed machine-wide"
	}

	Ask @{ File = (Fresh "photo.heic" ".heic"); Size = 96; Out = (Join-Path $OutDir "explorer-96.png") }
	Ask @{ File = (Fresh "photo.heic" ".heif"); Size = 256; Out = (Join-Path $OutDir "explorer-heif-256.png") }
	Ask @{ File = (Fresh "broken.heic" ".heic"); ExpectNone = $true }

	$uninstall = Get-ChildItem (Split-Path (Split-Path $dll)) -Filter "Uninstall*.exe"
	Write-Host "Uninstalling"
	Start-Process $uninstall.FullName -ArgumentList "/S" -Wait
	# The uninstaller hands over to a copy of itself, so give it a moment.
	for ($i = 0; $i -lt 60 -and (Test-Path -LiteralPath "$classes\CLSID\$clsid"); $i++) { Start-Sleep -Seconds 1 }
	if (Test-Path -LiteralPath "$classes\CLSID\$clsid") { throw "Uninstalling left the thumbnail extension registered" }
	foreach ($type in ".heic", ".heif", "SystemFileAssociations\.heic", "SystemFileAssociations\.heif") {
		if (Test-Path -LiteralPath "$classes\$type\$slot") { throw "Uninstalling left the thumbnail entry for $type" }
	}
	Write-Host "ok  uninstall removed the extension"
} finally {
	if (Test-Path -LiteralPath $mirror) { Remove-Item -LiteralPath $mirror -Recurse -Force }
}
