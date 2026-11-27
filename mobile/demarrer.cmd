@echo off
setlocal
pushd "%~dp0" || exit /b 1

set "ZIKO_NODE_DIR="
for /d %%D in ("%~dp0..\.node-local\node-v22.*-win-*") do (
    if exist "%%~fD\node.exe" if exist "%%~fD\npm.cmd" set "ZIKO_NODE_DIR=%%~fD"
)
if defined ZIKO_NODE_DIR set "PATH=%ZIKO_NODE_DIR%;%PATH%"

call npm.cmd start -- %*
set "ZIKO_EXIT_CODE=%ERRORLEVEL%"
popd
exit /b %ZIKO_EXIT_CODE%
