@echo off
cd /d "%~dp0"
set SILENT=
if /i "%~1"=="silent" set SILENT=1

if not defined SILENT echo [Lingji] Fetching SJTU CS seminars...
node scripts/fetch-seminars.mjs
if errorlevel 1 goto FETCHFAIL

if not defined SILENT echo [Lingji] Syncing and pushing...
git fetch --depth=1 origin main
if errorlevel 1 goto PUSHFAIL

rem Align HEAD with remote latest without touching working tree,
rem then commit only the freshly fetched data/seminars.json
git reset --soft origin/main
git add data/seminars.json
git diff --cached --quiet
if errorlevel 1 goto COMMIT
if not defined SILENT echo [Lingji] No changes, skipped.
goto DONE

:COMMIT
git commit -m "chore(auto): update seminars from local"
if errorlevel 1 goto PUSHFAIL
git push origin HEAD:main
if errorlevel 1 goto PUSHFAIL
if not defined SILENT echo [Lingji] Seminars updated and pushed.
goto DONE

:FETCHFAIL
if defined SILENT exit /b 0
echo [Lingji] Fetch failed. Previous data kept. Try again later.
pause
exit /b 1

:PUSHFAIL
if defined SILENT exit /b 0
echo [Lingji] Push failed. Check network and try again.
pause
exit /b 1

:DONE
if defined SILENT exit /b 0
pause
exit /b 0
