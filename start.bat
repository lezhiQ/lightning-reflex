@echo off
chcp 65001 >nul
title 闪电反应 - 游戏服务器

echo.
echo ╔══════════════════════════════════╗
echo ║     ⚡ 闪电反应 Stroop挑战      ║
echo ║   抖音AI创变者计划2026 赛道一   ║
echo ╚══════════════════════════════════╝
echo.

cd /d "%~dp0"

echo [1/2] 启动游戏服务器...
start "" npx vite preview --host 0.0.0.0 --port 4173

echo [2/2] 等待服务器就绪...
timeout /t 3 /nobreak >nul

:: 自动获取局域网IP
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr "IPv4.*192"') do set IP=%%a
set IP=%IP: =%

echo.
echo ╔══════════════════════════════════╗
echo ║  ✅ 服务器已启动!               ║
echo ║                                ║
if not "%IP%"=="" (
    echo ║  游戏地址: http://%IP%:4173    ║
    echo ║  展位页面: http://%IP%:4173/booth.html  ║
) else (
    echo ║  游戏地址: http://localhost:4173 ║
)
echo ╚══════════════════════════════════╝
echo.

:: 打开展位页（QR码）
start http://localhost:4173/booth.html

echo 按任意键退出（游戏服务器会继续运行）...
pause >nul
