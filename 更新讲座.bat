@echo off
chcp 65001 >nul
cd /d "%~dp0"
set SILENT=
if /i "%~1"=="silent" set SILENT=1

if not defined SILENT echo [灵记] 正在抓取交大计算机系讲座...
node scripts/fetch-seminars.mjs
if errorlevel 1 goto FETCHFAIL

if not defined SILENT echo [灵记] 正在同步远端并推送...
git fetch --depth=1 origin main
if errorlevel 1 goto PUSHFAIL

rem 只把 HEAD 对齐远端最新，不动工作区；随后仅提交刚抓到的 data/seminars.json
git reset --soft origin/main
git add data/seminars.json
git diff --cached --quiet
if errorlevel 1 goto COMMIT
if not defined SILENT echo [灵记] 讲座数据无变化，无需提交。
goto DONE

:COMMIT
git commit -m "chore(auto): 本地更新讲座"
if errorlevel 1 goto PUSHFAIL
git push origin HEAD:main
if errorlevel 1 goto PUSHFAIL
if not defined SILENT echo [灵记] 讲座数据已更新并推送到线上。
goto DONE

:FETCHFAIL
if defined SILENT exit /b 0
echo [灵记] 抓取失败，已保留原有讲座数据，稍后可再双击重试。
pause
exit /b 1

:PUSHFAIL
if defined SILENT exit /b 0
echo [灵记] 推送失败，请检查网络后双击重试。
pause
exit /b 1

:DONE
if defined SILENT exit /b 0
pause
exit /b 0
