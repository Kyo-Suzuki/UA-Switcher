const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const activeTabIds = new Set();

function updateTabBadge(tabId) {
  if (!tabId) return;
  if (activeTabIds.has(tabId)) {
    chrome.action.setBadgeText({ tabId: tabId, text: "iOS" });
    chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: "#FF3B30" });
  } else {
    chrome.action.setBadgeText({ tabId: tabId, text: "" });
  }
}

// JS注入（MAINワールド）
async function injectUAScript(tabId, frameId = 0) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tabId, frameIds: [frameId] },
      injectImmediately: true,
      world: "MAIN",
      func: (ua) => {
        const defineProp = (obj, prop, val) => {
          try {
            Object.defineProperty(obj, prop, { get: () => val, configurable: true });
          } catch (e) {}
        };
        defineProp(navigator, 'userAgent', ua);
        defineProp(navigator, 'appVersion', ua.replace('Mozilla/', ''));
        defineProp(navigator, 'platform', 'iPhone');
        defineProp(navigator, 'maxTouchPoints', 5);
        if (navigator.userAgentData) {
          defineProp(navigator, 'userAgentData', undefined);
        }
      },
      args: [IPHONE_UA]
    });
  } catch (e) {}
}

// iPhoneモード有効化 (タブID = ルールID)
async function enableIphoneMode(tabId) {
  activeTabIds.add(tabId);

  // 既存ルールを安全に一回削除 (タブIDを直接IDに指定)
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [tabId]
    });
  } catch (e) {}

  await chrome.declarativeNetRequest.updateSessionRules({
    addRules: [{
      id: tabId, // タブIDをそのままルールIDとして使用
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
        resourceTypes: [
          "main_frame", "sub_frame", "stylesheet", "script", 
          "image", "font", "object", "xmlhttprequest", "ping", 
          "csp_report", "media", "websocket", "other"
        ]
      }
    }]
  });

  updateTabBadge(tabId);
}

// iPhoneモード解除
async function disableIphoneMode(tabId) {
  activeTabIds.delete(tabId);

  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [tabId] // タブIDを指定して確実にピンポイント削除
    });
  } catch (e) {}

  updateTabBadge(tabId);
}

// アイコンクリック切り替え
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;

  if (activeTabIds.has(tab.id)) {
    await disableIphoneMode(tab.id);
  } else {
    await enableIphoneMode(tab.id);
  }

  // 強制スーパーリロード（キャッシュ破棄）
  chrome.tabs.reload(tab.id, { bypassCache: true });
});

// ナビゲーション確定時（最速注入）
chrome.webNavigation.onCommitted.addListener((details) => {
  if (activeTabIds.has(details.tabId)) {
    injectUAScript(details.tabId, details.frameId);
  }
});

// タブ更新時
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  updateTabBadge(tabId);
  if (activeTabIds.has(tabId) && (changeInfo.status === 'loading' || changeInfo.url)) {
    injectUAScript(tabId, 0);
  }
});

// 子タブ継承
chrome.tabs.onCreated.addListener(async (newTab) => {
  if (!newTab.openerTabId || newTab.pendingUrl === "chrome://newtab/" || newTab.url === "chrome://newtab/") {
    return;
  }
  if (activeTabIds.has(newTab.openerTabId)) {
    await enableIphoneMode(newTab.id);
  }
});

// タブ削除時クリーンアップ
chrome.tabs.onRemoved.addListener((tabId) => {
  disableIphoneMode(tabId);
});
