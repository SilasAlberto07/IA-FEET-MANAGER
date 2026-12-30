@echo off
title AI Fleet Manager - teste no celular
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale em https://nodejs.org e tente de novo.
  pause
  exit /b 1
)
echo Conferindo a instalacao...
call npm.cmd install --no-audit --no-fund
if errorlevel 1 goto erro
call npm.cmd run setup
if errorlevel 1 goto erro
echo Ligando. O navegador abre sozinho.
set FLEET_OPEN=1
set FLEET_LAN=1
call npm.cmd run dev
if errorlevel 1 goto erro
echo.
echo O sistema parou.
pause
exit /b 0
:erro
echo.
echo Algo deu errado. Copie o texto desta janela e envie ao Claude.
pause
exit /b 1
