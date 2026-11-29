#requires -Version 5.1
<#
.SYNOPSIS
    Создаёт каталог reports как junction на папку в хранилище Obsidian.

.DESCRIPTION
    Проверяет путь хранилища, создаёт подпапку для отчётов и связывает её с
    reports/ через junction. Скрипт запускает пользователь: он меняет
    окружение за пределами каталога и не должен запускаться агентом.

.PARAMETER VaultPath
    Путь к папке хранилища Obsidian.

.PARAMETER Subfolder
    Подпапка для отчётов внутри хранилища. По умолчанию: Ops/Reports.

.PARAMETER Force
    Продолжить, даже если папка не похожа на хранилище Obsidian (нет .obsidian).

.EXAMPLE
    .\setup-reports-link.ps1 -VaultPath "D:\Obsidian\Work"

.EXAMPLE
    .\setup-reports-link.ps1 -VaultPath "D:\Obsidian\Work" -Subfolder "Ops\Servers" -WhatIf

.NOTES
    junction нельзя создать на сетевой путь: хранилище должно лежать на
    локальном томе. Если это не так, скрипт объяснит ограничение и предложит
    ручной вариант.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Mandatory = $true)][string]$VaultPath,
    [string]$Subfolder = 'Ops/Reports',
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

function Stop-WithError {
    param([string]$Message, [int]$Code = 1)
    [Console]::Error.WriteLine("ОШИБКА: $Message")
    exit $Code
}

$root = Split-Path -Parent $PSScriptRoot
$reportsPath = Join-Path $root 'reports'

function Test-IsNetworkPath {
    param([string]$Path)
    return $Path.StartsWith('\\') -or $Path.StartsWith('//')
}

# --- Проверка хранилища -----------------------------------------------------
if (Test-IsNetworkPath $VaultPath) {
    Write-Host "Ограничение: junction указывает только на локальный том, на сетевой путь он не создаётся."
    Write-Host "Вариант без junction: складывать отчёты в reports/ локально и копировать в хранилище вручную или отдельной синхронизацией."
    Stop-WithError "Хранилище на сетевом пути: $VaultPath" 2
}

if (-not (Test-Path -LiteralPath $VaultPath)) {
    Stop-WithError "Путь хранилища не существует: $VaultPath"
}
if (-not (Test-Path -LiteralPath $VaultPath -PathType Container)) {
    Stop-WithError "Путь хранилища должен быть каталогом: $VaultPath"
}

$vaultFull = (Resolve-Path -LiteralPath $VaultPath).Path.TrimEnd('\', '/')

if (-not (Test-Path -LiteralPath (Join-Path $vaultFull '.obsidian'))) {
    if (-not $Force) {
        Stop-WithError "В '$vaultFull' нет каталога .obsidian — это не похоже на хранилище Obsidian. Если уверены, запустите с -Force." 3
    }
    Write-Warning "В '$vaultFull' нет каталога .obsidian. Продолжаю из-за -Force."
}

if ([IO.Path]::IsPathRooted($Subfolder)) {
    Stop-WithError "Subfolder должен быть относительным путём внутри хранилища: $Subfolder"
}

$targetPath = [IO.Path]::GetFullPath((Join-Path $vaultFull $Subfolder))
if (-not $targetPath.StartsWith($vaultFull + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    Stop-WithError "Подпапка выходит за пределы хранилища: $Subfolder"
}

if (Test-IsNetworkPath $targetPath) {
    Stop-WithError "Итоговый путь на сетевом ресурсе, junction невозможен: $targetPath" 2
}

# --- Проверка reports/ ------------------------------------------------------
if (Test-Path -LiteralPath $reportsPath) {
    $item = Get-Item -LiteralPath $reportsPath -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        $currentTarget = $item.Target
        if ($currentTarget -is [array]) { $currentTarget = $currentTarget[0] }
        if ($currentTarget -and $currentTarget.TrimEnd('\', '/') -eq $targetPath.TrimEnd('\', '/')) {
            Write-Host "Уже настроено: reports -> $targetPath"
            exit 0
        }
        Stop-WithError "reports/ уже является ссылкой на '$currentTarget'. Удалите её вручную, если нужно перенаправить."
    }
    $content = @(Get-ChildItem -LiteralPath $reportsPath -Force | Where-Object { $_.Name -ne '.gitkeep' })
    if ($content.Count -gt 0) {
        Stop-WithError "Каталог reports/ уже существует и не пуст ($($content.Count) элементов). Ничего не меняю."
    }
}

# --- Создание ---------------------------------------------------------------
if ($PSCmdlet.ShouldProcess($targetPath, "Создать каталог отчётов")) {
    if (-not (Test-Path -LiteralPath $targetPath)) {
        New-Item -ItemType Directory -Path $targetPath -Force | Out-Null
        Write-Host "Создан каталог отчётов: $targetPath"
    }
}

$gitkeep = Join-Path $reportsPath '.gitkeep'
if (Test-Path -LiteralPath $gitkeep) {
    if ($PSCmdlet.ShouldProcess($gitkeep, "Удалить служебный .gitkeep")) {
        Remove-Item -LiteralPath $gitkeep -Force
    }
}

if ($PSCmdlet.ShouldProcess($reportsPath, "Создать junction -> $targetPath")) {
    if (Test-Path -LiteralPath $reportsPath) {
        Remove-Item -LiteralPath $reportsPath -Force -Recurse
    }
    New-Item -ItemType Junction -Path $reportsPath -Target $targetPath | Out-Null
    Write-Host "Готово: $reportsPath -> $targetPath"
    Write-Host "Отчёты, сохранённые в reports/, будут появляться в хранилище Obsidian."
}
