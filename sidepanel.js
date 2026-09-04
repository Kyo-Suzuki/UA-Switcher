// sidepanel.js
// サイドパネルからの設定保存と即時反映ロジック

const DEFAULT_SETTINGS = {
  uaString: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  viewWidth: "390",
  viewHeight: "844",
  enableSizeSpoof: true,
  debugOverlay: false
};

async function loadSettings() {
  const settings = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  
  document.getElementById('uaString').value = settings.uaString;
  document.getElementById('viewWidth').value = settings.viewWidth;
  document.getElementById('viewHeight').value = settings.viewHeight;
  document.getElementById('enableSizeSpoof').checked = settings.enableSizeSpoof;
  document.getElementById('debugOverlay').checked = settings.debugOverlay;

  updateSizeInputsState(settings.enableSizeSpoof);
}

function updateSizeInputsState(enabled) {
  const inputs = document.getElementById('sizeInputs').querySelectorAll('input');
  inputs.forEach(input => {
    input.disabled = !enabled;
    input.style.opacity = enabled ? "1" : "0.5";
  });
}

async function saveAndReload() {
  const settings = {
    uaString: document.getElementById('uaString').value,
    viewWidth: document.getElementById('viewWidth').value,
    viewHeight: document.getElementById('viewHeight').value,
    enableSizeSpoof: document.getElementById('enableSizeSpoof').checked,
    debugOverlay: document.getElementById('debugOverlay').checked
  };

  await chrome.storage.sync.set(settings);
  
  const status = document.getElementById('status');
  status.textContent = "適用中...";

  try {
    // 現在のアクティブタブを取得してリロード
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) {
      await chrome.tabs.reload(tab.id, { bypassCache: true });
      status.textContent = "設定を適用しリロードしました";
    } else {
      status.textContent = "アクティブなタブが見つかりませんでした";
    }
  } catch (e) {
    console.error("Reload failed:", e);
    status.textContent = "リロードに失敗しました";
  }
  
  setTimeout(() => { status.textContent = ""; }, 3000);
}

document.addEventListener('DOMContentLoaded', loadSettings);
document.getElementById('saveBtn').addEventListener('click', saveAndReload);
document.getElementById('enableSizeSpoof').addEventListener('change', (e) => {
  updateSizeInputsState(e.target.checked);
});

document.getElementById('defaultBtn').addEventListener('click', async () => {
  const defaults = { ...DEFAULT_SETTINGS, debugOverlay: false };
  await chrome.storage.sync.set(defaults);
  await loadSettings();
  
  const status = document.getElementById('status');
  status.textContent = "デフォルトに戻しました";
  setTimeout(() => { status.textContent = ""; }, 2000);
});
