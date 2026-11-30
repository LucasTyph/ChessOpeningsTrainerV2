# Draws the app icons (icons/icon-192.png, icons/icon-512.png).
# Run from the project folder: powershell -File scripts/make-icons.ps1
Add-Type -AssemblyName System.Drawing
New-Item -ItemType Directory -Force icons | Out-Null

foreach ($size in 192, 512) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear([System.Drawing.ColorTranslator]::FromHtml('#f4f1ea'))
  # Full-bleed square: Android crops it to its own shape, so the knight stays
  # inside the central safe zone.
  $font = New-Object System.Drawing.Font 'Segoe UI Symbol', ($size * 0.6), ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
  $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#1d1b18'))
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = 'Center'
  $fmt.LineAlignment = 'Center'
  $rect = New-Object System.Drawing.RectangleF 0, ($size * 0.03), $size, $size
  $g.DrawString([string][char]0x265E, $font, $brush, $rect, $fmt)
  $bmp.Save((Join-Path (Get-Location) "icons/icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

