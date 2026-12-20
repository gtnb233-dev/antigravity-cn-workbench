@echo off
setlocal
node "%~dp0bin\antigravity-toolbox.mjs" %*
exit /b %ERRORLEVEL%
