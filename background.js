// デフォルト設定
const DEFAULT_SETTINGS = {
  uaString: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  viewWidth: "390",
  viewHeight: "844"
};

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

// 指定したタブにDNRセッションルールが存在するか確認する（正本判定）
async function isTabActive(tabId) {
  if (!tabId) return false;
  try {
    const rules = await chrome.declarativeNetRequest.getSessionRules();
    return rules.some(r => r.id === tabId);
  } catch (e) {
    console.error(`[isTabActive] ルール取得失敗 (tabId: ${tabId}):`, e);
    return false;
  }
}

// バッジ状態の更新（正本判定に基づく）
async function updateTabBadge(tabId) {
  if (!tabId) return;
  try {
    const active = await isTabActive(tabId);
    if (active) {
      await chrome.action.setBadgeText({ tabId: tabId, text: "iOS" });
      await chrome.action.setBadgeBackgroundColor({ tabId: tabId, color: "#FF3B30" });
    } else {
      await chrome.action.setBadgeText({ tabId: tabId, text: "" });
    }
  } catch (e) {
    // 非同期待機中にタブが閉じられた場合などのエラーは無視する
    console.debug(`[updateTabBadge] タブ ${tabId} の更新に失敗しました（既に閉じられた可能性があります）`);
  }
}

// JS注入処理（MAINワールド）
async function injectUAScript(tabId, frameId = 0) {
  try {
    // ストレージから現在の設定を取得
    const settings = await chrome.storage.sync.get({
      uaString: DEFAULT_SETTINGS.uaString,
      viewWidth: DEFAULT_SETTINGS.viewWidth,
      viewHeight: DEFAULT_SETTINGS.viewHeight,
      enableSizeSpoof: true,
      debugOverlay: false
    });

    await chrome.scripting.executeScript({
      target: { tabId: tabId, frameIds: [frameId] },
      injectImmediately: true,
      world: "MAIN",
      func: (config) => {
        const defineProp = (obj, prop, val) => {
          try {
            Object.defineProperty(obj, prop, { get: () => val, configurable: true });
          } catch (e) {}
        };

        // UAの偽装
        defineProp(navigator, 'userAgent', config.uaString);
        defineProp(navigator, 'appVersion', config.uaString.replace('Mozilla/', ''));
        defineProp(navigator, 'platform', 'iPhone');
        defineProp(navigator, 'maxTouchPoints', 5);
        if (navigator.userAgentData) {
          defineProp(navigator, 'userAgentData', undefined);
        }

        // 画面サイズの偽装
        if (config.enableSizeSpoof) {
          const w = parseInt(config.viewWidth, 10) || window.innerWidth;
          const h = parseInt(config.viewHeight, 10) || window.innerHeight;
          
          defineProp(window, 'innerWidth', w);
          defineProp(window, 'innerHeight', h);
          defineProp(window, 'outerWidth', w);
          defineProp(window, 'outerHeight', h);
          defineProp(screen, 'width', w);
          defineProp(screen, 'height', h);
          defineProp(screen, 'availWidth', w);
          defineProp(screen, 'availHeight', h);
          
          if (window.visualViewport) {
            try {
              Object.defineProperty(window.visualViewport, 'width', { get: () => w, configurable: true });
              Object.defineProperty(window.visualViewport, 'height', { get: () => h, configurable: true });
            } catch(e) {}
          }
        }

        // デバッグパネルの表示（メインフレームのみ）
        if (config.debugOverlay && window.self === window.top) {
          const div = document.createElement('div');
          div.id = 'ua-debug-overlay';
          div.style.cssText = `
            position: fixed; top: 10px; right: 10px; z-index: 999999;
            background: rgba(255,255,255,0.7); color: #333; padding: 10px;
            border-radius: 4px; font-family: monospace; font-size: 12px;
            pointer-events: none; line-height: 1.4;
          `;
          div.innerHTML = `
            <div style="font-weight:bold; color:#ff3b30; margin-bottom:5px;">UA-Debug Mode</div>
            <div style="word-break: break-all;">UA: ${config.uaString}</div>
            <div style="margin-top:5px;">Size: ${config.enableSizeSpoof ? (parseInt(config.viewWidth, 10) || '?') + ' x ' + (parseInt(config.viewHeight, 10) || '?') : 'Original'}</div>
          `;
          document.body.appendChild(div);
        }
      },
      args: [settings]
    });
  } catch (e) {
    // コンテキスト消失等のエラーは無視
  }
}

// iPhoneモード有効化
async function enableIphoneMode(tabId) {
  await readyPromise;

  try {
    // removeRuleIds と addRules を1回の呼び出しにまとめ、IPC回数を削減してレースコンディションを軽減する
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [tabId],
      addRules: [{
        id: tabId, // タブIDを直接ルールIDとして採用
        priority: 1,
        action: {
          type: "modifyHeaders",
          requestHeaders: [{
            header: "User-Agent",
            operation: "set",
            value: (await chrome.storage.sync.get({ uaString: DEFAULT_SETTINGS.uaString })).uaString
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

    // DNR更新成功時のみ Set を更新
    activeTabIds.add(tabId);
    await updateTabBadge(tabId);
  } catch (e) {
    console.error(`[enableIphoneMode] DNRルールの更新失敗 (tabId: ${tabId}):`, e);
    activeTabIds.delete(tabId);
    await updateTabBadge(tabId);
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
  await updateTabBadge(tabId);
}

// アイコンクリック切り替え
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  await readyPromise;

  if (await isTabActive(tab.id)) {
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
  await updateTabBadge(tabId);

  if (activeTabIds.has(tabId) && (changeInfo.status === 'loading' || changeInfo.url)) {
    // サブフレーム等も含めたメインウィンドウ側の注入
    injectUAScript(tabId, 0);
  }
});

// タブ切り替え（アクティブ化）時バッジ更新
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  await readyPromise;
  await updateTabBadge(activeInfo.tabId);
});

// 子タブ継承（リンク遷移時）
chrome.tabs.onCreated.addListener(async (newTab) => {
  await readyPromise;
  if (!newTab.openerTabId || newTab.pendingUrl === "chrome://newtab/" || newTab.url === "chrome://newtab/") {
    return;
  }
  if (activeTabIds.has(newTab.openerTabId)) {
    await enableIphoneMode(newTab.id);
    // ルール登録完了後にリロードし、サーバーへの最初のリクエストに確実にiPhoneヘッダーを乗せる
    if (newTab.id) {
      chrome.tabs.reload(newTab.id, { bypassCache: true });
    }
  }
});

// タブ削除時クリーンアップ
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await readyPromise;
  await disableIphoneMode(tabId);
});

// content_script からの注入リクエスト処理
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "REQUEST_UA_INJECTION") {
    const tabId = sender.tab?.id;
    if (tabId) {
      // 最速注入のため、まずはキャッシュ(Set)で判定
      if (activeTabIds.has(tabId)) {
        injectUAScript(tabId, 0);
      } else {
        // キャッシュにない場合は正本を確認し、有効ならキャッシュに追加して注入
        isTabActive(tabId).then(active => {
          if (active) {
            activeTabIds.add(tabId);
            injectUAScript(tabId, 0);
          }
        });
      }
    }
    sendResponse({ status: "processed" });
  }
  return true;
});
