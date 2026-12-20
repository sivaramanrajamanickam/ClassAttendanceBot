// How Telegram reaches the bot. Two modes, switch with the functions below.
//
//   useRelay()   webhook through the Cloudflare worker. Replies are instant.
//                Needs a Script Property RELAY_URL with the worker address.
//   usePolling() no worker. The script asks Telegram once a minute, so replies
//                lag by up to a minute, but nothing is ever lost.
//
// Apps Script cannot be a webhook on its own: it answers every POST with a 302
// and Telegram treats that as a failed delivery.

function useRelay() {
var relay = prop_('RELAY_URL');
if (!relay || !/^https:\/\//.test(relay)) throw new Error('Add a Script Property RELAY_URL with your worker address first.');
stopPolling();
var res = tg_('setWebhook', {
url: relay.replace(/\/$/, '') + '?s=' + encodeURIComponent(prop_('WEBHOOK_SECRET')),
allowed_updates: ['message', 'callback_query'],
drop_pending_updates: false
});
Logger.log(JSON.stringify(res));
return res;
}

function usePolling() { return startPolling(); }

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
var lock = LockService.getUserLock();
if (!lock.tryLock(3000)) return;
try {
var P = PropertiesService.getScriptProperties();
var offset = Number(P.getProperty('UPDATE_OFFSET') || 0);
for (var round = 0; round < 5; round++) {
var res = tg_('getUpdates', { offset: offset, timeout: 0, limit: 20, allowed_updates: ['message', 'callback_query'] });
if (res && res.ok === false) return;          // a webhook is set: relay mode is on
var list = (res && res.result) || [];
if (!list.length) break;
for (var i = 0; i < list.length; i++) {
offset = list[i].update_id + 1;
P.setProperty('UPDATE_OFFSET', String(offset));
try { handleUpdate_(list[i]); }
catch (err) { console.error('update ' + list[i].update_id + ': ' + (err && err.stack || err)); }
}
if (list.length < 20) break;
}
} finally {
lock.releaseLock();
}
}
