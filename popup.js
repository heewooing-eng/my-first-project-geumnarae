document.addEventListener('DOMContentLoaded', () => {
  // 테마 설정 복원
  const savedTheme = localStorage.getItem('theme') || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);
  const themeToggleBtn = document.getElementById('theme-toggle');
  if (themeToggleBtn) {
    themeToggleBtn.textContent = savedTheme === 'dark' ? '🌙' : '☀️';
  }

  // 초기 탭 목록 로드
  loadActiveSites();

  // 새로고침 버튼
  const refreshBtn = document.getElementById('btn-refresh');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      loadActiveSites();
    });
  }

  // 테마 토글 버튼
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const currentTheme = document.documentElement.getAttribute('data-theme');
      const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', newTheme);
      localStorage.setItem('theme', newTheme);
      themeToggleBtn.textContent = newTheme === 'dark' ? '🌙' : '☀️';
    });
  }

  // 안전한 로그아웃 버튼
  const quickLogoutBtn = document.getElementById('btn-quick-logout');
  if (quickLogoutBtn) {
    quickLogoutBtn.addEventListener('click', async () => {
      const confirmLogout = confirm('구글 계정 세션을 완전히 종료하고 공용 PC의 브라우징 기록을 안전하게 정리하시겠습니까?');
      if (!confirmLogout) return;

      try {
        quickLogoutBtn.disabled = true;
        quickLogoutBtn.innerHTML = '<span>⏳</span> 안전하게 로그아웃 중...';

        // 1. 현재 로그인 쿠키가 유지된 상태에서 공식 로그아웃 탭을 열어 서버 측 세션을 확실하게 파기
        await executeGoogleServerLogout();

        // 2. 서버 로그아웃 완료 후, 공용 PC에 남은 브라우징 데이터(캐시, 폼데이터, 로컬스토리지 등) 정리
        if (chrome.browsingData && chrome.browsingData.remove) {
          try {
            await chrome.browsingData.remove(
              { since: 0 },
              {
                appcache: true,
                cache: true,
                cacheStorage: true,
                downloads: true,
                fileSystems: true,
                formData: true,
                history: true,
                indexedDB: true,
                localStorage: true,
                serviceWorkers: true,
                webSQL: true
              }
            );
          } catch (dataErr) {
            console.warn('browsingData 정리 스킵:', dataErr);
          }
        }

        // 3. 로그아웃 완료 화면(done.html)을 새 팝업 창으로 생성
        const doneUrl = chrome.runtime.getURL('done.html');
        const doneWindow = await chrome.windows.create({
          url: doneUrl,
          type: 'popup',
          width: 440,
          height: 520,
          focused: true
        });

        // 4. 기존 열려 있던 작업 창들 안전 종료 (doneWindow 제외)
        const allWindows = await chrome.windows.getAll({ populate: false });
        for (const win of allWindows) {
          if (win.id !== doneWindow.id) {
            await chrome.windows.remove(win.id).catch(() => {});
          }
        }

      } catch (error) {
        console.error('로그아웃 처리 중 오류 발생:', error);
        alert('로그아웃 처리 중 문제가 발생했습니다: ' + (error.message || error));
        quickLogoutBtn.disabled = false;
        quickLogoutBtn.innerHTML = '<span>🔒</span> 안전한 로그아웃하기';
      }
    });
  }
});

// 실제 브라우저 탭에서 구글 공식 로그아웃을 수행하고 완료될 때까지 대기
function executeGoogleServerLogout() {
  return new Promise((resolve) => {
    chrome.tabs.create(
      { url: 'https://accounts.google.com/Logout', active: false },
      (tab) => {
        if (!tab || !tab.id) {
          resolve();
          return;
        }

        const tabId = tab.id;
        const timeout = setTimeout(() => {
          chrome.tabs.onUpdated.removeListener(updateListener);
          chrome.tabs.remove(tabId).catch(() => {});
          resolve();
        }, 3500);

        function updateListener(updatedTabId, changeInfo) {
          if (updatedTabId === tabId && changeInfo.status === 'complete') {
            clearTimeout(timeout);
            chrome.tabs.onUpdated.removeListener(updateListener);
            setTimeout(() => {
              chrome.tabs.remove(tabId).catch(() => {});
              resolve();
            }, 300);
          }
        }

        chrome.tabs.onUpdated.addListener(updateListener);
      }
    );
  });
}

// 열려 있는 모든 탭의 외부 도메인 추출 및 리스트 렌더링
async function loadActiveSites() {
  const appListContainer = document.getElementById('app-list');
  if (!appListContainer) return;

  appListContainer.innerHTML = '<div style="padding: 12px; text-align: center; font-size: 12px; color: var(--text-sub);">탭 확인 중...</div>';

  try {
    const tabs = await chrome.tabs.query({});
    const detectedSites = [];

    tabs.forEach(tab => {
      if (!tab.url) return;

      if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:') || tab.url.startsWith('chrome-extension://')) {
        return;
      }

      try {
        const urlObj = new URL(tab.url);
        let hostname = urlObj.hostname;
        hostname = hostname.replace(/^www\./, '');

        let mainPart = hostname.split('.')[0];
        if (!mainPart) return;

        let displayName = mainPart.charAt(0).toUpperCase() + mainPart.slice(1);
        const isCurrentActiveTab = tab.active;

        detectedSites.push({
          id: tab.id,
          windowId: tab.windowId,
          name: displayName, 
          url: tab.url,
          isActiveTab: isCurrentActiveTab,
          statusText: isCurrentActiveTab ? '🔥 현재 보고 있는 탭' : '접속 및 모니터링 중'
        });
      } catch (e) {}
    });

    appListContainer.innerHTML = '';

    if (detectedSites.length === 0) {
      appListContainer.innerHTML = '<div style="padding: 14px; text-align: center; font-size: 12px; color: var(--text-sub);">열려 있는 외부 사이트가 없습니다.</div>';
      return;
    }

    detectedSites.forEach(site => {
      const itemDiv = document.createElement('div');
      itemDiv.className = 'app-item';

      itemDiv.innerHTML = `
        <div>
          <span class="status-dot online"></span>
          <span style="font-weight: 700;">${site.name}</span>
          <div style="font-size: 10px; color: var(--text-sub); margin-left: 16px; margin-top: 2px;">
            ${site.statusText}
          </div>
        </div>
        <button type="button" class="btn-sub" style="text-decoration: none; cursor: pointer; font-family: inherit;">계정 확인</button>
      `;

      // 새 탭을 여는 대신, 이미 열려 있는 해당 탭으로 화면 전환
      const focusBtn = itemDiv.querySelector('button');
      focusBtn.addEventListener('click', () => focusExistingTab(site.id, site.windowId));

      appListContainer.appendChild(itemDiv);
    });

  } catch (error) {
    console.error('탭 조회 중 오류 발생:', error);
    appListContainer.innerHTML = '<div style="padding: 12px; text-align: center; font-size: 12px; color: #ef4444;">탭 목록을 불러오지 못했습니다.</div>';
  }
}

// 이미 열려 있는 탭을 화면 맨 앞으로 가져오기 (새 탭을 만들지 않음)
async function focusExistingTab(tabId, windowId) {
  try {
    await chrome.tabs.update(tabId, { active: true });
    await chrome.windows.update(windowId, { focused: true });
    window.close();
  } catch (err) {
    // 목록을 띄운 뒤 사용자가 탭을 닫은 경우
    console.warn('탭 전환 실패:', err);
    alert('해당 탭이 이미 닫혔습니다. 목록을 새로고침합니다.');
    loadActiveSites();
  }
}
