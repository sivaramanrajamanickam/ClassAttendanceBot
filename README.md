# Class Attendance Bot

Telegram bot for recording student absences by asking each child's parent or guardian. Free to run: Google Apps Script (bot), Google Sheet (records), GitHub Pages (forms inside Telegram).

Step 1 (this commit): parent setup, claiming a child, teacher approval and teacher assigning.
Next: daily absent list, reason forms, letter generator with signature, file storage in Drive, HEM forwarding, reminders, new-year reset.

## Layout

- `apps-script/Code.gs`: the bot and the API used by the forms. Paste into an Apps Script project.
- `apps-script/Poll.gs`: asks Telegram for new messages once a minute. Paste in as a second script file.
- `apps-script/appsscript.json`: project settings (time zone, web app access).
- `docs/index.html`, `docs/config.js`: the forms (a Telegram Mini App), served by GitHub Pages.

## Setup

1. **Bot.** In Telegram, message @BotFather, send `/newbot`, and keep the token. Never commit it to this repo.
2. **Apps Script.** Open the data Sheet, then Extensions > Apps Script. Replace the contents of `Code.gs` with `apps-script/Code.gs`. In Project settings, tick "Show appsscript.json" and paste in `apps-script/appsscript.json`.
3. **Script properties** (Project settings > Script properties). Add:
   - `BOT_TOKEN`: the token from BotFather
   - `SHEET_ID`: the long id in the Sheet's address (between `/d/` and `/edit`)
   - `TEACHER_PASSCODE`: a private word only you know
   - `WEBAPP_URL`: the web app address ending in `/exec` (from step 4 below, so add it after deploying)
4. **Deploy.** Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the web app address.
5. **GitHub Pages.** Repo Settings > Pages > Deploy from a branch > `main` and `/docs`. Edit `docs/config.js` and paste the web app address from step 4.
6. **Sheet settings.** In the Settings tab, fill in Class name and Mini App URL (your GitHub Pages address).
7. **Start the bot.** In the Apps Script editor, run `startPolling` once and approve the permissions. This creates a trigger that checks Telegram every minute.
8. **Become the teacher.** In a private chat with your bot, send `/teacher YOURPASSCODE`. The message is deleted and the teacher panel button appears.
9. **Invite parents.** Post `https://t.me/YOUR_BOT_USERNAME?start=join` in your parent group. Each parent taps it, presses Start, and fills in the form.

After changing `Code.gs`, redeploy with Deploy > Manage deployments > edit > New version. Keep **one** active deployment, so the address in `docs/config.js` and `WEBAPP_URL` never goes stale.

## Why polling, not a webhook

Apps Script answers every POST with a `302` redirect. Telegram treats a redirect as a failed delivery, retries the same update for ever and queues everything behind it, so the bot goes silent after the first message. There is no setting that fixes this. `Poll.gs` asks Telegram for new messages instead, on a one-minute trigger. Replies arrive within a minute. Never call `setWebhook` for this bot.

## File handling (planned)

Everything a parent submits - a typed letter, a photo of an MC, a photo of a handwritten note - is converted to **PDF** before it is stored or forwarded. The Sheet's `File link` column points at the PDF in Drive, and the HEM teacher receives the PDF, never the raw image.
