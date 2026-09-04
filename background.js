const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const activeTabIds = new Set();
const tabToRuleIdMap = new Map();

// バッジ状態の更新
function updateTabBadge(tabId) {
  if (!tabId) return;
  if (activeTabIds.has(tabId)) {
    chrome.action.setBadgeText({ tabId: tabId, text: "iOS" });
    chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: "#FF3B30" });
  } else {
    chrome.action.setBadgeText({ tabId: tabId, text: "" });
  }
}

// ページ側にUA偽装JSを注入
async function injectUAScript(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      injectImmediately: true,
      world: "MAIN",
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

// 被らない新しいルールIDを安全に取得
async function getUniqueRuleId() {
  const existingRules = await chrome.declarativeNetRequest.getSessionRules();
  const usedIds = new Set(existingRules.map(r => r.id));
  let id = 1;
  while (usedIds.has(id)) {
    id++;
  }
  return id;
}

// iPhoneモード有効化
async function enableIphoneMode(tabId) {
  activeTabIds.add(tabId);

  await disableIphoneMode(tabId);
  activeTabIds.add(tabId);

  const ruleId = await getUniqueRuleId();
  tabToRuleIdMap.set(tabId, ruleId);

  await chrome.declarativeNetRequest.updateSessionRules({
    addRules: [{
      id: ruleId,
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

  const ruleId = tabToRuleIdMap.get(tabId);
  if (ruleId) {
    try {
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [ruleId]
      });
    } catch (e) {}
    tabToRuleIdMap.delete(tabId);
  }

  updateTabBadge(tabId);
}

// アイコンクリック時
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

// タブ切り替え時
chrome.tabs.onActivated.addListener((activeInfo) => {
  updateTabBadge(activeInfo.tabId);
});

// タブ更新時
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  updateTabBadge(tabId);
  if (activeTabIds.has(tabId) && changeInfo.status === 'loading') {
    injectUAScript(tabId);
  }
});

// ★修正核心：ジャンプ（リンク遷移）による子タブ生成時のみ判定
chrome.tabs.onCreated.addListener(async (newTab) => {
  // 新しい空タブ（chrome://newtab など）が開かれた場合は絶対引き継がない
  if (!newTab.openerTabId || newTab.pendingUrl === "chrome://newtab/" || newTab.url === "chrome://newtab/") {
    return;
  }

  // 親タブがiOSモードで、かつ元のページ上のリンクから開いた場合のみ引き継ぐ
  if (activeTabIds.has(newTab.openerTabId)) {
    await enableIphoneMode(newTab.id);
  }
});

// タブ削除時クリーンアップ
chrome.tabs.onRemoved.addListener((tabId) => {
  if (activeTabIds.has(tabId)) {
    disableIphoneMode(tabId);
  }
});
