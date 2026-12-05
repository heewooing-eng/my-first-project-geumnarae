document.addEventListener('DOMContentLoaded', () => {
  // 메인 팝업에서 저장한 테마 설정 적용
  const savedTheme = localStorage.getItem('theme') || 'light';
  document.documentElement.setAttribute('data-theme', savedTheme);

  const btnClose = document.getElementById('btn-close');
  if (btnClose) {
    btnClose.addEventListener('click', async () => {
      try {
        // 1. 다음 사용자를 위해 구글 메인 홈 화면 생성
        await chrome.windows.create({
          url: "https://www.google.com",
          state: "maximized",
          focused: true
        });

        // 2. 현재 완료 안내 창 종료
        const currentWin = await chrome.windows.getCurrent();
        await chrome.windows.remove(currentWin.id);
      } catch (err) {
        console.error('창 전환 중 에러:', err);
        window.close();
      }
    });
  }
});
