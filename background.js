const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const activeTabIds = new Set();
const tabToRuleIdMap = new Map();

function updateTabBadge(tabId) {
  if (!tabId) return;
  if (activeTabIds.has(tabId)) {
    chrome.action.setBadgeText({ tabId: tabId, text: "iOS" });
    chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: "#FF3B30" });
  } else {
    chrome.action.setBadgeText({ tabId: tabId, text: "" });
  }
}

async function getUniqueRuleId() {
  const existingRules = await chrome.declarativeNetRequest.getSessionRules();
  const usedIds = new Set(existingRules.map(r => r.id));
  let id = 1;
  while (usedIds.has(id)) { id++; }
  return id;
}

// JS注入関数（allFrames & frameId対応）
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
        // navigator直下およびプロトタイプチェーンの両方を確実に上書き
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
  } catch (e) {
    // 画面がまだ準備できていないタイミング等のエラーは無視
  }
}

// 1. ナビゲーション確定時（最速タイミング）
chrome.webNavigation.onCommitted.addListener((details) => {
  if (activeTabIds.has(details.tabId)) {
    injectUAScript(details.tabId, details.frameId);
  }
});

// 2. タブ更新・読み込み中（onCommittedを取りこぼした場合のバックアップ）
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  updateTabBadge(tabId);
  
  // loadingが始まった瞬間、およびURL変更時に確実にJSを再注入
  if (activeTabIds.has(tabId) && (changeInfo.status === 'loading' || changeInfo.url)) {
    injectUAScript(tabId, 0);
  }
});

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

// アイコンクリック切り替え（通信ルールの反映完了を確実に待ってからリロード）
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  if (activeTabIds.has(tab.id)) {
    await disableIphoneMode(tab.id);
  } else {
    await enableIphoneMode(tab.id);
  }
  chrome.tabs.reload(tab.id);
});

// ナビゲーション開始（HTML取得直後・DOM生成前）の最速タイミングで注入
chrome.webNavigation.onCommitted.addListener((details) => {
  if (activeTabIds.has(details.tabId)) {
    injectUAScript(details.tabId);
  }
});

// タブ状態管理
chrome.tabs.onActivated.addListener((activeInfo) => {
  updateTabBadge(activeInfo.tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  updateTabBadge(tabId);
});

chrome.tabs.onCreated.addListener(async (newTab) => {
  if (!newTab.openerTabId || newTab.pendingUrl === "chrome://newtab/" || newTab.url === "chrome://newtab/") {
    return;
  }
  if (activeTabIds.has(newTab.openerTabId)) {
    await enableIphoneMode(newTab.id);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (activeTabIds.has(tabId)) {
    disableIphoneMode(tabId);
  }
});
