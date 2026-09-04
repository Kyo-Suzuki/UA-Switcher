const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const activeTabIds = new Set();

// SW起動時（または再起動時）にDNRルールから activeTabIds を復元する処理
const readyPromise = (async () => {
  try {
    const rules = await chrome.declarativeNetRequest.getSessionRules();
    activeTabIds.clear();
    for (const rule of rules) {
      // rule.id に tabId を割り当てているため、IDをそのままSetに復元
      activeTabIds.add(rule.id);
    }
  } catch (e) {
    console.error("DNRルールの復元に失敗しました:", e);
  }
})();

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

// JS注入処理（MAINワールド）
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
  } catch (e) {
    // コンテキスト消失等のエラーは無視
  }
}

// iPhoneモード有効化
async function enableIphoneMode(tabId) {
  await readyPromise;

  // 1. まず既存ルールを確実にクリア（エラーハンドリング付き）
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [tabId]
    });
  } catch (e) {
    console.error(`[enableIphoneMode] 古いルールの削除失敗 (tabId: ${tabId}):`, e);
  }

  // 2. DNRルールを追加（API呼び出しの成功を確認してから Set に追加）
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      addRules: [{
        id: tabId, // タブIDを直接ルールIDとして採用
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

    // DNR追加成功時のみ Set を更新（状態アトミック化）
    activeTabIds.add(tabId);
    updateTabBadge(tabId);
  } catch (e) {
    console.error(`[enableIphoneMode] DNRルールの追加失敗 (tabId: ${tabId}):`, e);
    activeTabIds.delete(tabId);
    updateTabBadge(tabId);
  }
}

// iPhoneモード解除
async function disableIphoneMode(tabId) {
  await readyPromise;

  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [tabId]
    });
  } catch (e) {
    console.error(`[disableIphoneMode] ルールの削除失敗 (tabId: ${tabId}):`, e);
  }

  activeTabIds.delete(tabId);
  updateTabBadge(tabId);
}

// アイコンクリック切り替え
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  await readyPromise;

  if (activeTabIds.has(tab.id)) {
    await disableIphoneMode(tab.id);
  } else {
    await enableIphoneMode(tab.id);
  }

  // キャッシュ無視でスーパーリロード
  chrome.tabs.reload(tab.id, { bypassCache: true });
});

// ナビゲーション確定時（最速タイミング注入）
chrome.webNavigation.onCommitted.addListener(async (details) => {
  await readyPromise;
  if (activeTabIds.has(details.tabId)) {
    injectUAScript(details.tabId, details.frameId);
  }
});

// タブ更新時（バックアップ注入 & バッジ更新）
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  await readyPromise;
  updateTabBadge(tabId);

  if (activeTabIds.has(tabId) && (changeInfo.status === 'loading' || changeInfo.url)) {
    // サブフレーム等も含めたメインウィンドウ側の注入
    injectUAScript(tabId, 0);
  }
});

// タブ切り替え（アクティブ化）時バッジ更新
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  await readyPromise;
  updateTabBadge(activeInfo.tabId);
});

// 子タブ継承（リンク遷移時）
chrome.tabs.onCreated.addListener(async (newTab) => {
  await readyPromise;
  if (!newTab.openerTabId || newTab.pendingUrl === "chrome://newtab/" || newTab.url === "chrome://newtab/") {
    return;
  }
  if (activeTabIds.has(newTab.openerTabId)) {
    await enableIphoneMode(newTab.id);
  }
});

// タブ削除時クリーンアップ
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await readyPromise;
  await disableIphoneMode(tabId);
});
