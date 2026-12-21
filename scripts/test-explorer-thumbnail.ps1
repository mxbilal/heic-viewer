# Asks Windows itself for the thumbnail of a file, the same way Explorer does, and
# saves it as a PNG. Used by the build to prove the installed thumbnail extension works.
#
#   powershell -File scripts/test-explorer-thumbnail.ps1 -File photo.heic -Out thumb.png
#   powershell -File scripts/test-explorer-thumbnail.ps1 -File photo.heic -ExpectNone
param(
	[string]$File,
	[string]$Out,
	[int]$Size = 256,
	[switch]$ExpectNone,
	# A copy of the helper code built earlier with -CompileTo. Loading it avoids running
	# the C# compiler, which a stepped-down process is not allowed to start.
	[string]$Assembly,
	[string]$CompileTo
)

$ErrorActionPreference = "Stop"

$source = @"
using System;
using System.Drawing;
using System.Runtime.InteropServices;

public static class ShellThumbnail {
	[StructLayout(LayoutKind.Sequential)]
	struct SIZE { public int cx; public int cy; }

	[ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	interface IShellItemImageFactory {
		[PreserveSig] int GetImage(SIZE size, int flags, out IntPtr bitmap);
	}

	[DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
	static extern void SHCreateItemFromParsingName(
		string path, IntPtr bindContext, [MarshalAs(UnmanagedType.LPStruct)] Guid riid,
		[MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);

	[DllImport("gdi32.dll")]
	static extern bool DeleteObject(IntPtr handle);

	// Returns the HRESULT; on success `image` holds the thumbnail.
	public static int Get(string path, int size, out Bitmap image) {
		image = null;
		IShellItemImageFactory item;
		SHCreateItemFromParsingName(path, IntPtr.Zero, new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), out item);
		IntPtr handle;
		// 0x8 = thumbnail only: fail instead of falling back to the file-type icon.
		int hr = item.GetImage(new SIZE { cx = size, cy = size }, 0x8, out handle);
		if (hr != 0) return hr;
		try { image = Image.FromHbitmap(handle); } finally { DeleteObject(handle); }
		return 0;
	}
}
"@

if ($CompileTo) {
	Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $source -OutputAssembly $CompileTo
	exit 0
}
if ($Assembly) { Add-Type -Path $Assembly } else { Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $source }

$path = (Resolve-Path $File).Path
$image = $null
$hr = [ShellThumbnail]::Get($path, $Size, [ref]$image)

if ($ExpectNone) {
	if ($hr -eq 0) { throw "Windows produced a thumbnail for $path, but none was expected" }
	Write-Host ("ok  no thumbnail for {0} (0x{1:x8}), as expected" -f (Split-Path $path -Leaf), $hr)
	exit 0
}

if ($hr -ne 0) { throw ("Windows could not make a thumbnail for {0} (0x{1:x8})" -f $path, $hr) }

# A photo has many colours; an icon placeholder or a blank bitmap has few.
$colours = New-Object 'System.Collections.Generic.HashSet[int]'
for ($y = 0; $y -lt $image.Height; $y += 5) {
	for ($x = 0; $x -lt $image.Width; $x += 5) {
		[void]$colours.Add($image.GetPixel($x, $y).ToArgb() -band 0x00f8f8f8)
	}
}
if ($colours.Count -lt 8) { throw "The thumbnail for $path is blank ($($colours.Count) colours)" }

if ($Out) {
	# Combine leaves a full path alone and resolves a relative one against this folder.
	$target = [IO.Path]::GetFullPath([IO.Path]::Combine((Get-Location).Path, $Out))
	$image.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
}
Write-Host ("ok  Windows thumbnail for {0}: {1}x{2}, {3} colours sampled" -f (Split-Path $path -Leaf), $image.Width, $image.Height, $colours.Count)
