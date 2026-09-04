const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

// ONになっているタブIDを保持するセット
const activeTabIds = new Set();

// アイコン上のバッジ表示（見た目）を更新する処理
function updateBadge(tabId) {
  if (activeTabIds.has(tabId)) {
    // ONのとき：赤背景に「iOS」と表示して主張させる
    chrome.action.setBadgeText({ tabId: tabId, text: "iOS" });
    chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: "#FF3B30" });
  } else {
    // OFFのとき：バッジ消去
    chrome.action.setBadgeText({ tabId: tabId, text: "" });
  }
}

// タブに対してiPhone用ヘッダー書き換えルールを適用
async function enableIphoneMode(tabId) {
  activeTabIds.add(tabId);

  await chrome.declarativeNetRequest.updateSessionRules({
    addRules: [{
      id: tabId,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [{
          header: "User-Agent",
          operation: "set",
          value: IPHONE_UA
        }]
      },
      condition: {
        tabIds: [tabId]
      }
    }]
  });

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: (ua) => {
        Object.defineProperty(navigator, 'userAgent', { get: () => ua, configurable: true });
        Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5, configurable: true });
      },
      args: [IPHONE_UA]
    });
  } catch (e) {
    // 無視
  }

  updateBadge(tabId);
}

// iPhoneモード解除
async function disableIphoneMode(tabId) {
  activeTabIds.delete(tabId);

  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [tabId]
  });

  updateBadge(tabId);
}

// アイコンクリック時のトグル
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;

  if (activeTabIds.has(tab.id)) {
    await disableIphoneMode(tab.id);
  } else {
    await enableIphoneMode(tab.id);
  }
  chrome.tabs.reload(tab.id);
});

// 新しいタブが開かれた時の親タブからの引き継ぎ
chrome.tabs.onCreated.addListener(async (newTab) => {
  if (newTab.openerTabId && activeTabIds.has(newTab.openerTabId)) {
    await enableIphoneMode(newTab.id);
  }
});

// タブが切替わった際にもバッジ状態を再確認
chrome.tabs.onActivated.addListener((activeInfo) => {
  updateBadge(activeInfo.tabId);
});

// タブが閉じられた時のクリーンアップ
chrome.tabs.onRemoved.addListener((tabId) => {
  if (activeTabIds.has(tabId)) {
    disableIphoneMode(tabId);
  }
});
