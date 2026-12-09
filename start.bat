@echo off
setlocal
title Logic Gates Simulator
cd /d "%~dp0"

echo ================================================
echo   Logic Gates Simulator - setup and launch
echo ================================================
echo.

if not exist "package.json" goto notextracted
if not exist "index.html" goto notextracted
goto checknode

:notextracted
echo [!] The project files were not found next to start.bat.
echo.
echo     This usually means start.bat was opened from inside the ZIP file.
echo     Fix: right-click the ZIP, choose "Extract All...", open the extracted
echo     "logic-gates-simulator" folder, then double-click start.bat there.
echo.
echo     Current folder: %~dp0
echo.
goto end

:checknode
where node >nul 2>nul
if errorlevel 1 goto nonode
where npm >nul 2>nul
if errorlevel 1 goto nonode

if not exist "node_modules\http-server" goto install
if not exist "node_modules\@fontsource-variable\inter" goto install
goto run

:install
echo Installing the required packages. Internet is needed the first time.
echo.
call npm install --no-audit --no-fund
if %errorlevel% neq 0 goto installfailed
echo.
goto run

:installfailed
echo.
echo [!] Package installation failed. Check your internet connection and run this file again.
echo.
goto fallback

:run
echo Starting the simulator at http://localhost:5173
echo Keep this window open while you use it. Press Ctrl+C to stop.
echo.
call npm start
if %errorlevel% neq 0 goto fallback
goto end

:nonode
echo [!] Node.js was not found on this computer.
echo     Install the LTS version from https://nodejs.org and run this file again.
echo.

:fallback
where python >nul 2>nul
if errorlevel 1 goto direct
echo Python was found. Starting a simple local server instead.
start "" http://localhost:5173/index.html
python -m http.server 5173
goto end

:direct
echo Opening the simulator directly in your browser.
echo It works without the extra packages, only the font will look different.
start "" "%~dp0index.html"

:end
echo.
pause
endlocal
