/**
 * Polling mode. Apps Script answers every POST with a 302, and Telegram counts
 * that as a failed delivery, so webhook updates stall for ever. Instead the
 * script asks Telegram for new messages once a minute.
 *
 * Run startPolling() once from the editor. Run stopPolling() to turn it off.
 */

function startPolling() {
  tg_('deleteWebhook', { drop_pending_updates: false });
  stopPolling();
  ScriptApp.newTrigger('poll').timeBased().everyMinutes(1).create();
  poll();
}

function stopPolling() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'poll') ScriptApp.deleteTrigger(t);
  });
}

function poll() {
  var lock = LockService.getUserLock();          // not the script lock: handleUpdate_ takes that one
  if (!lock.tryLock(3000)) return;
  try {
    var P = PropertiesService.getScriptProperties();
    var offset = Number(P.getProperty('UPDATE_OFFSET') || 0);
    for (var round = 0; round < 5; round++) {
      var res = tg_('getUpdates', {
        offset: offset, timeout: 0, limit: 20,
        allowed_updates: ['message', 'callback_query']
      });
      var list = (res && res.result) || [];
      if (!list.length) break;
      for (var i = 0; i < list.length; i++) {
        offset = list[i].update_id + 1;
        P.setProperty('UPDATE_OFFSET', String(offset));   // save first, so a crash cannot loop
        try { handleUpdate_(list[i]); }
        catch (err) { console.error('update ' + list[i].update_id + ': ' + (err && err.stack || err)); }
      }
      if (list.length < 20) break;
    }
  } finally {
    lock.releaseLock();
  }
}
