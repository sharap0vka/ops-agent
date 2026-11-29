#requires -Version 5.1
<#
.SYNOPSIS
    Запускает bash-скрипт каталога на удалённом сервере по SSH.

.DESCRIPTION
    Читает скрипт из scripts/ как raw-текст, удаляет символы \r и передаёт
    содержимое в `ssh <server> "bash -s -- <args>"` через stdin. На сервер
    ничего не копируется, временных файлов не создаётся.

.PARAMETER Server
    Имя сервера из servers/inventory.yaml (hostname или FQDN).

.PARAMETER Script
    Путь к скрипту внутри каталога scripts/ (например logs\nginx-status-summary.sh).

.PARAMETER Args
    Строка аргументов для удалённого bash, передаётся как есть.

.PARAMETER User
    SSH-пользователь. Если не указан, используется значение из ~/.ssh/config.

.PARAMETER Port
    SSH-порт. Если не указан, используется значение из ~/.ssh/config (иначе 22).

.PARAMETER KeyPath
    Путь к ключу на рабочей машине. Если не указан, используется ssh-agent.

.EXAMPLE
    .\run-remote.ps1 -Server web01 -Script logs\nginx-status-summary.sh -Args "--minutes 120"

.ASSUMPTIONS
    OpenSSH-клиент ssh доступен в PATH; сервер упомянут в servers/inventory.yaml;
    учётная запись на сервере работает только на чтение.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Server,
    [Parameter(Mandatory = $true)][string]$Script,
    [Alias('Args')][string]$ArgString = '',
    [string]$User,
    [int]$Port = 0,
    [string]$KeyPath
)

$ErrorActionPreference = 'Stop'

function Stop-WithError {
    param([string]$Message, [int]$Code = 1)
    [Console]::Error.WriteLine("ОШИБКА: $Message")
    exit $Code
}

# Кириллица из вывода ssh должна читаться корректно и в PowerShell 5.1
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }

if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) {
    Stop-WithError "OpenSSH-клиент не найден в PATH: нужен ssh.exe"
}

$root = Split-Path -Parent $PSScriptRoot
$scriptsRoot = [IO.Path]::GetFullPath((Join-Path $root 'scripts'))
$inventoryPath = Join-Path (Join-Path $root 'servers') 'inventory.yaml'

# --- Сервер должен быть в реестре -------------------------------------------
if (-not (Test-Path -LiteralPath $inventoryPath -PathType Leaf)) {
    Stop-WithError "Не найден реестр серверов: $inventoryPath"
}
$entryPattern = '(?m)^\s*-\s+name:\s*' + [regex]::Escape($Server) + '\s*(?:#.*)?$'
if (-not (Select-String -LiteralPath $inventoryPath -Pattern $entryPattern -Quiet)) {
    Stop-WithError "Сервер '$Server' не найден в реестре $inventoryPath. Сверь имя или добавь запись в YAML."
}

# --- Скрипт должен лежать внутри scripts/ -----------------------------------
function Resolve-RealPath {
    param([string]$Path)
    $current = [IO.Path]::GetFullPath($Path)
    for ($i = 0; $i -lt 5; $i++) {
        if (-not (Test-Path -LiteralPath $current)) { break }
        $item = Get-Item -LiteralPath $current -Force
        if (-not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { break }
        $target = $item.Target
        if ($target -is [array]) { $target = $target[0] }
        if (-not $target) { break }
        if (-not [IO.Path]::IsPathRooted($target)) {
            $target = Join-Path (Split-Path -Parent $current) $target
        }
        $current = [IO.Path]::GetFullPath($target)
    }
    return $current
}

if ([IO.Path]::IsPathRooted($Script)) {
    $candidate = $Script
} else {
    $candidate = Join-Path $scriptsRoot $Script
}
$fullPath = Resolve-RealPath $candidate

$scriptsPrefix = $scriptsRoot.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
if (-not $fullPath.StartsWith($scriptsPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    Stop-WithError "Запускать можно только файлы внутри scripts/. Отклонено: $fullPath"
}
if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
    Stop-WithError "Скрипт не найден: $fullPath"
}

# --- Подготовка вызова ------------------------------------------------------
$raw = [IO.File]::ReadAllText($fullPath)
$payload = $raw -replace "`r", ''
if (-not $payload.EndsWith("`n")) { $payload += "`n" }

$sshArgs = @('-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'StrictHostKeyChecking=accept-new')
if ($Port -gt 0) { $sshArgs += @('-p', "$Port") }
if ($KeyPath) { $sshArgs += @('-i', (Resolve-RealPath $KeyPath)) }
$target = if ($User) { "$User@$Server" } else { $Server }
$remoteCommand = 'bash -s -- ' + $ArgString
$sshArgs += @($target, $remoteCommand)

Write-Verbose ("ssh " + ($sshArgs -join ' '))
Write-Verbose "Передаётся $($payload.Length) символов скрипта $fullPath"

# --- Запуск -----------------------------------------------------------------
$previousOutputEncoding = $OutputEncoding
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
try {
    $payload | & ssh @sshArgs
    $exitCode = $LASTEXITCODE
} finally {
    $OutputEncoding = $previousOutputEncoding
}

if ($null -eq $exitCode) { $exitCode = 0 }
exit $exitCode
