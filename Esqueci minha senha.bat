@echo off
title AI Fleet Manager - nova senha
cd /d "%~dp0"
echo Feche antes a janela do Iniciar.bat, se estiver aberta.
echo.
pause
call npm.cmd run -s db:new-login
if errorlevel 1 goto erro
echo.
echo Agora abra o Iniciar.bat e crie um novo login.
pause
exit /b 0
:erro
echo.
echo Algo deu errado. Copie o texto desta janela e envie ao Claude.
pause
exit /b 1
