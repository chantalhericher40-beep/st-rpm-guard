(function () {
    const MAX_REQUESTS = 3;          // 窗口内最大请求数
    const WINDOW_MS = 65 * 1000;     // 65秒滑动窗口（多留5秒安全冗余）
    const STORAGE_KEY = 'st_rpm_guard_timestamps_v1';
    const ENABLED_KEY = 'st_rpm_guard_enabled_v1';

    let isEnabled = localStorage.getItem(ENABLED_KEY) !== 'false';

    function getTimestamps() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            const now = Date.now();
            return arr.filter(t => now - t < WINDOW_MS);
        } catch {
            return [];
        }
    }

    function saveTimestamps(arr) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
    }

    // 创建右上角悬浮状态胶囊
    function createBadge() {
        if (document.getElementById('rpm-guard-badge')) return;
        const badge = document.createElement('div');
        badge.id = 'rpm-guard-badge';
        Object.assign(badge.style, {
            position: 'fixed',
            top: '50px',
            right: '10px',
            zIndex: '99999',
            padding: '5px 10px',
            borderRadius: '16px',
            fontSize: '12px',
            fontWeight: 'bold',
            color: '#fff',
            backgroundColor: '#2e7d32',
            boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
            cursor: 'pointer',
            userSelect: 'none',
            opacity: '0.9'
        });
        badge.title = '点击开启/关闭防封限流';
        badge.addEventListener('click', () => {
            isEnabled = !isEnabled;
            localStorage.setItem(ENABLED_KEY, String(isEnabled));
            updateBadge();
        });
        document.body.appendChild(badge);
    }

    function updateBadge() {
        const badge = document.getElementById('rpm-guard-badge');
        if (!badge) return;

        if (!isEnabled) {
            badge.style.backgroundColor = '#616161';
            badge.textContent = '🛡️ 限流已关';
            return;
        }

        const ts = getTimestamps();
        saveTimestamps(ts);
        const used = ts.length;

        if (used >= MAX_REQUESTS) {
            const waitSec = Math.ceil((WINDOW_MS - (Date.now() - ts[0])) / 1000);
            badge.style.backgroundColor = '#c62828';
            badge.textContent = `🚫 冷却 ${Math.max(1, waitSec)}s`;
        } else {
            badge.style.backgroundColor = used === MAX_REQUESTS - 1 ? '#ef6c00' : '#2e7d32';
            badge.textContent = `🛡️ RPM: ${used}/${MAX_REQUESTS}`;
        }
    }

    // 拦截生成请求
    const originalFetch = window.fetch.bind(window);
    window.fetch = async function (...args) {
        const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
        const isGenerateReq =
            url.includes('/generate') ||
            url.includes('/chat/completions') ||
            url.includes('/completions');

        if (isEnabled && isGenerateReq) {
            const ts = getTimestamps();
            if (ts.length >= MAX_REQUESTS) {
                const waitSec = Math.ceil((WINDOW_MS - (Date.now() - ts[0])) / 1000);
                const msg = `🛡️ 防封保护已拦截！请等待 ${Math.max(1, waitSec)} 秒后再试。`;
                if (window.toastr) {
                    window.toastr.warning(msg, 'RPM 限流保护');
                } else {
                    alert(msg);
                }
                updateBadge();
                return new Response(JSON.stringify({ error: { message: msg } }), {
                    status: 429,
                    headers: { 'Content-Type': 'application/json' }
                });
            }
            // 请求发出前立刻计数（就算失败也算一次，防止重试超限）
            ts.push(Date.now());
            saveTimestamps(ts);
            updateBadge();
        }

        return originalFetch(...args);
    };

    // 启动初始化
    const init = () => {
        createBadge();
        updateBadge();
        setInterval(updateBadge, 1000);
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
