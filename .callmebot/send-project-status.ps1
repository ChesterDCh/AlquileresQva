# Envia el estado actual del proyecto por CallMeBot (WhatsApp).
# Lo ejecuta el Programador de tareas de Windows cada 20 minutos.
# Compatible con Windows PowerShell 5.1. No revela la API key en salida ni logs.

$ErrorActionPreference = 'Stop'

$BotDir      = $PSScriptRoot
$ProjectRoot = Split-Path -Parent $BotDir
$ProjectName = Split-Path -Leaf $ProjectRoot
$Phone       = '5363179490'
$KeyFile     = Join-Path $BotDir 'apikey.txt'
$LogFile     = Join-Path $BotDir 'status.log'
$StopFlag    = Join-Path $BotDir 'stop.flag'
$WindowMinutes = 20

# Parada local: si existe stop.flag, no hacer nada.
if (Test-Path $StopFlag) { exit 0 }

$ApiKey = (Get-Content -Raw -Path $KeyFile).Trim()

# Carpetas a ignorar al calcular el estado del proyecto.
$excluded = @(
  (Join-Path $ProjectRoot '.git'),
  $BotDir
)

function Test-Excluded($fullName) {
  foreach ($ex in $excluded) {
    if ($fullName -eq $ex) { return $true }
    if ($fullName.StartsWith($ex + [IO.Path]::DirectorySeparatorChar)) { return $true }
  }
  return $false
}

$files = @()
try {
  $files = @(Get-ChildItem -Path $ProjectRoot -Recurse -File -Force -ErrorAction SilentlyContinue |
             Where-Object { -not (Test-Excluded $_.FullName) })
} catch {
  $files = @()
}

$totalFiles = $files.Count
$totalBytes = 0
foreach ($f in $files) { $totalBytes += $f.Length }

# Detectar tipo de proyecto.
$type = 'Sin identificar'
if ($totalFiles -eq 0) {
  $type = 'Vacío (sin archivos)'
}
elseif (Test-Path (Join-Path $ProjectRoot 'Game.rpgproject')) { $type = 'RPG Maker MV' }
elseif (Test-Path (Join-Path $ProjectRoot 'package.json'))    { $type = 'Node.js' }
elseif (Test-Path (Join-Path $ProjectRoot 'pyproject.toml'))  { $type = 'Python' }
elseif (Test-Path (Join-Path $ProjectRoot 'Cargo.toml'))     { $type = 'Rust' }
elseif (Test-Path (Join-Path $ProjectRoot 'go.mod'))         { $type = 'Go' }
elseif (@(Get-ChildItem -Path $ProjectRoot -Filter '*.sln' -ErrorAction SilentlyContinue).Count -gt 0) { $type = '.NET' }

function Format-Size($bytes) {
  if ($bytes -ge 1GB) { return ('{0:N1} GB' -f ($bytes / 1GB)) }
  if ($bytes -ge 1MB) { return ('{0:N1} MB' -f ($bytes / 1MB)) }
  if ($bytes -ge 1KB) { return ('{0:N1} KB' -f ($bytes / 1KB)) }
  return ('{0} B' -f $bytes)
}

$now   = Get-Date
$stamp = $now.ToString('yyyy-MM-dd HH:mm')

# Ultimo cambio.
$lastLine = 'Sin archivos'
if ($totalFiles -gt 0) {
  $last    = $files | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  $rel     = $last.FullName.Substring($ProjectRoot.Length).TrimStart([IO.Path]::DirectorySeparatorChar)
  $minsAgo = [math]::Round(($now - $last.LastWriteTime).TotalMinutes)
  $lastLine = ('{0} (hace {1} min; {2})' -f $last.LastWriteTime.ToString('yyyy-MM-dd HH:mm'), $minsAgo, $rel)
}

# Archivos modificados en la ultima ventana de 20 min.
$windowStart = $now.AddMinutes(-$WindowMinutes)
$recent      = @($files | Where-Object { $_.LastWriteTime -ge $windowStart })
$recentNames = @($recent | Sort-Object LastWriteTime -Descending | Select-Object -First 3 | ForEach-Object {
  $_.FullName.Substring($ProjectRoot.Length).TrimStart([IO.Path]::DirectorySeparatorChar)
})

$lines = New-Object System.Collections.Generic.List[string]
$lines.Add(('Estado actual del proyecto: {0}' -f $ProjectName))
$lines.Add(('Generado: {0}' -f $stamp))
$lines.Add(('Tipo: {0}' -f $type))
if ($totalFiles -eq 0) {
  $lines.Add('Archivos: 0 (proyecto vacío por ahora)')
} else {
  $lines.Add(('Archivos: {0} ({1})' -f $totalFiles, (Format-Size $totalBytes)))
  $lines.Add(('Último cambio: {0}' -f $lastLine))
  $lines.Add(('Modificados en {0} min: {1}' -f $WindowMinutes, $recent.Count))
  foreach ($n in $recentNames) { $lines.Add(('  - {0}' -f $n)) }
}
$lines.Add(('Ruta: {0}' -f $ProjectRoot))

$text = ($lines -join "`n")

# Enviar por CallMeBot.
$uri = 'https://api.callmebot.com/whatsapp.php?phone={0}&text={1}&apikey={2}' -f `
  $Phone, [uri]::EscapeDataString($text), $ApiKey

$ok = $false
$errMsg = ''
$respText = ''
try {
  $resp = Invoke-RestMethod -Uri $uri -Method Get -TimeoutSec 60
  $ok = $true
  $respText = ($resp | Out-String).Trim()
} catch {
  $errMsg = $_.Exception.Message
}

# Log sin secretos.
$extra = ''
if (-not $ok) { $extra = ' | error=' + $errMsg }
$logLine = '{0} | ok={1} | files={2} | recent={3}{4}' -f `
  $now.ToString('yyyy-MM-dd HH:mm:ss'), $ok, $totalFiles, $recent.Count, $extra
Add-Content -Path $LogFile -Value $logLine -Encoding UTF8

# Salida en consola SIN revelar la API key.
Write-Output ('Mensaje enviado: {0}' -f $ok)
if ($respText) { Write-Output ('Respuesta API: {0}' -f $respText) }
if (-not $ok) { Write-Output ('Error: {0}' -f $errMsg); exit 1 }
