@echo off
chcp 65001 >nul
title AI Fleet Manager - configurar e-mail
cd /d "%~dp0"
call npm.cmd install --no-audit --no-fund
if errorlevel 1 goto erro
call npm.cmd run -s setup:email
if errorlevel 1 goto erro
echo.
pause
exit /b 0
:erro
echo.
echo Nao terminou. Leia o motivo acima e tente de novo.
pause
exit /b 1
