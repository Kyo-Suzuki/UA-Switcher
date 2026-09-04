const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const activeTabIds = new Set();

function updateBadge(tabId) {
  if (activeTabIds.has(tabId)) {
    chrome.action.setBadgeText({ tabId: tabId, text: "iOS" });
    chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: "#FF3B30" });
  } else {
    chrome.action.setBadgeText({ tabId: tabId, text: "" });
  }
}

// ページ側にUA偽装スクリプトを速攻で差し込む関数
async function injectUAScript(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      injectImmediately: true,
      world: "MAIN", // ページのJavaScript実行空間（MAIN）で直接上書きする
      func: (ua) => {
        const defineUA = (obj) => {
          try {
            Object.defineProperty(obj, 'userAgent', { get: () => ua, configurable: true });
            Object.defineProperty(obj, 'platform', { get: () => 'iPhone', configurable: true });
            Object.defineProperty(obj, 'maxTouchPoints', { get: () => 5, configurable: true });
          } catch (e) {}
        };
        defineUA(navigator);
        defineUA(Object.getPrototypeOf(navigator));
      },
      args: [IPHONE_UA]
    });
  } catch (e) {}
}

async function enableIphoneMode(tabId) {
  activeTabIds.add(tabId);

  // 通信ヘッダー（HTTP Request Header）の書き換え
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
        tabIds: [tabId],
        // 全ての通信種別（メインフレーム、JS、画像等）を対象にする
        resourceTypes: [
          "main_frame", "sub_frame", "stylesheet", "script", 
          "image", "font", "object", "xmlhttprequest", "ping", 
          "csp_report", "media", "websocket", "other"
        ]
      }
    }]
  });

  updateBadge(tabId);
}

async function disableIphoneMode(tabId) {
  activeTabIds.delete(tabId);

  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [tabId]
  });

  updateBadge(tabId);
}

// アイコンクリックで切替
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;

  if (activeTabIds.has(tab.id)) {
    await disableIphoneMode(tab.id);
    chrome.tabs.reload(tab.id);
  } else {
    await enableIphoneMode(tab.id);
    await injectUAScript(tab.id);
    chrome.tabs.reload(tab.id);
  }
});

// ナビゲーション開始（リロード時など）にもスクリプトを再注入
chrome.webNavigation?.onCommitted?.addListener((details) => {
  if (details.frameId === 0 && activeTabIds.has(details.tabId)) {
    injectUAScript(details.tabId);
  }
});

// 親タブからの引き継ぎ
chrome.tabs.onCreated.addListener(async (newTab) => {
  if (newTab.openerTabId && activeTabIds.has(newTab.openerTabId)) {
    await enableIphoneMode(newTab.id);
  }
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  updateBadge(activeInfo.tabId);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (activeTabIds.has(tabId)) {
    disableIphoneMode(tabId);
  }
});
