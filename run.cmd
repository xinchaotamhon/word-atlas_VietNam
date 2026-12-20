@echo off
rem Fallback entrypoint for standalone public clones (or launch via cua-mo.exe --open ban-do-tieng-anh).
setlocal
cd /d "%~dp0" || exit /b 1

echo ========================================================
echo          TU HOC NGOAI NGU - START LOCAL PREVIEW / DEV
echo ========================================================
echo.
echo Local app URL: http://localhost:5188
echo Close this window or press Ctrl+C to stop the server.
echo.

"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "Start-Process 'http://localhost:5188'" >nul 2>nul
where node >nul 2>nul
if not errorlevel 1 if exist "%~dp0node_modules\vite\bin\vite.js" (
  if exist "%~dp0dist\index.html" (
    node "%~dp0node_modules\vite\bin\vite.js" preview %*
    goto :done
  )
  node "%~dp0node_modules\vite\bin\vite.js" %*
  goto :done
)
call pnpm run dev
:done
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "if (-not [Console]::IsInputRedirected) { Write-Host 'Press any key to close...'; [void][Console]::ReadKey($true) }"
)
exit /b %RC%
