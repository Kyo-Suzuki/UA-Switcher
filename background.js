const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

// ONのタブIDを保持
const activeTabIds = new Set();
const tabToRuleIdMap = new Map();
let nextRuleId = 1;

// 確実に対象タブのバッジ（見た目）を更新・固定する
function refreshBadge(tabId) {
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

// iPhoneモード有効化
async function enableIphoneMode(tabId) {
  activeTabIds.add(tabId);

  if (tabToRuleIdMap.has(tabId)) {
    await disableIphoneMode(tabId);
    activeTabIds.add(tabId); // 再登録
  }

  const ruleId = nextRuleId++;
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

  refreshBadge(tabId);
}

// iPhoneモード解除
async function disableIphoneMode(tabId) {
  activeTabIds.delete(tabId);

  const ruleId = tabToRuleIdMap.get(tabId);
  if (ruleId) {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [ruleId]
    });
    tabToRuleIdMap.delete(tabId);
  }

  refreshBadge(tabId);
}

// クリック時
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

// ★追加：タブの状態が更新された時（リロード・ページ遷移時）にバッジとスクリプトを再適用
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (activeTabIds.has(tabId)) {
    refreshBadge(tabId);
    if (changeInfo.status === 'loading') {
      injectUAScript(tabId);
    }
  }
});

// ★追加：アクティブタブ切り替え時にも必ずバッジを更新
chrome.tabs.onActivated.addListener((activeInfo) => {
  refreshBadge(activeInfo.tabId);
});

// 子タブへの継承
chrome.tabs.onCreated.addListener(async (newTab) => {
  if (newTab.openerTabId && activeTabIds.has(newTab.openerTabId)) {
    await enableIphoneMode(newTab.id);
  }
});

// タブ削除時クリーンアップ
chrome.tabs.onRemoved.addListener((tabId) => {
  if (activeTabIds.has(tabId)) {
    disableIphoneMode(tabId);
  }
});
