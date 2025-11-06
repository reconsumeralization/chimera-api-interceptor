@echo off
ECHO.
ECHO  ===================================================================
ECHO                     Project Chimera - Enabler v2.1
ECHO  ===================================================================
ECHO.

REM Request Administrator privileges
>nul 2>&1 "%SYSTEMROOT%\system32\cacls.exe" "%SYSTEMROOT%\system32\config\system"
if '%errorlevel%' NEQ '0' (
    echo Requesting administrative privileges...
    goto UACPrompt
) else ( goto gotAdmin )

:UACPrompt
    echo Set UAC = CreateObject^("Shell.Application"^) > "%temp%\getadmin.vbs"
    echo UAC.ShellExecute "%~s0", "", "", "runas", 1 >> "%temp%\getadmin.vbs"
    "%temp%\getadmin.vbs"
    exit /B

:gotAdmin
    if exist "%temp%\getadmin.vbs" ( del "%temp%\getadmin.vbs" )
    pushd "%CD%"
    CD /D "%~dp0"

ECHO [1/4] Modifying hosts file to redirect Cursor API...
(echo 127.0.0.1 api2.cursor.sh) >> "%SystemRoot%\System32\drivers\etc\hosts"
ipconfig /flushdns > nul
ECHO      -> Done.

ECHO [2/4] Cleaning up previous installation attempts...
IF EXIST package-lock.json ( del package-lock.json )
IF EXIST node_modules ( rmdir /s /q node_modules )
ECHO      -> Done.

ECHO [3/4] Installing Node.js server dependencies...
call npm install
IF %ERRORLEVEL% NEQ 0 (
    echo.
    echo ERROR: npm install failed. Please check your Node.js/npm installation and network connection.
    pause
    exit /B 1
)
ECHO      -> Done.

ECHO [4/4] Starting Chimera C2 Server in the background...
start "Chimera C2" /B node chimera_server.js
ECHO      -> Server is running.

ECHO.
ECHO  ===================================================================
ECHO  ✅ SUCCESS: Chimera is active.
ECHO  Please RESTART Cursor to apply changes.
ECHO  ===================================================================
ECHO.
pause