const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const activeTabIds = new Set();
const tabToRuleIdMap = new Map();
let nextRuleId = 1;

// 指定したタブのバッジ状態を明示的に更新する関数
function updateTabBadge(tabId) {
  if (!tabId) return;
  
  if (activeTabIds.has(tabId)) {
    // ONのタブ：個別タブIDに対して「iOS」バッジを付与
    chrome.action.setBadgeText({ tabId: tabId, text: "iOS" });
    chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: "#FF3B30" });
  } else {
    // OFFのタブ：バッジをクリア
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
    activeTabIds.add(tabId);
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

  updateTabBadge(tabId);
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

// ★修正核心1：アクティブなタブが切り替わった瞬間に、切り替え先のタブのバッジを強制再描画
chrome.tabs.onActivated.addListener((activeInfo) => {
  updateTabBadge(activeInfo.tabId);
});

// ★修正核心2：タブの更新・読み込み時にも確実にバッジを維持
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  updateTabBadge(tabId);
  if (activeTabIds.has(tabId) && changeInfo.status === 'loading') {
    injectUAScript(tabId);
  }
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
