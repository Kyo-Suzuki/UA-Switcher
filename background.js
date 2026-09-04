const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const activeTabIds = new Set();
// タブIDとルールID（連番）の対応表
const tabToRuleIdMap = new Map();
let nextRuleId = 1;

function updateBadge(tabId) {
  if (activeTabIds.has(tabId)) {
    chrome.action.setBadgeText({ tabId: tabId, text: "iOS" });
    chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: "#FF3B30" });
  } else {
    chrome.action.setBadgeText({ tabId: tabId, text: "" });
  }
}

// ページ側にUA偽装スクリプトを差し込む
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

async function enableIphoneMode(tabId) {
  activeTabIds.add(tabId);

  // 既にルールがある場合は一旦削除
  if (tabToRuleIdMap.has(tabId)) {
    await disableIphoneMode(tabId);
  }

  // ユニークなルールIDを割り当てる（1以上の連番）
  const ruleId = nextRuleId++;
  tabToRuleIdMap.set(tabId, ruleId);

  await chrome.declarativeNetRequest.updateSessionRules({
    addRules: [{
      id: ruleId, // ★修正: タブIDではなく連番のruleIdを使用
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

  updateBadge(tabId);
}

async function disableIphoneMode(tabId) {
  activeTabIds.delete(tabId);

  const ruleId = tabToRuleIdMap.get(tabId);
  if (ruleId) {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [ruleId]
    });
    tabToRuleIdMap.delete(tabId);
  }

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
