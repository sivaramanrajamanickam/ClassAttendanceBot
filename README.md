# Class Attendance Bot

Telegram bot for recording student absences by asking each child's parent or guardian. Free to run: Google Apps Script (bot), Google Sheet (records), GitHub Pages (forms inside Telegram).

Step 1 (this commit): parent setup, claiming a child, teacher approval and teacher assigning.
Next: daily absent list, reason forms, letter generator with signature, file storage in Drive, HEM forwarding, reminders, new-year reset.

## Layout

- `apps-script/Code.gs`: the bot and the API used by the forms. Paste into an Apps Script project.
- `apps-script/appsscript.json`: project settings (time zone, web app access).
- `docs/index.html`, `docs/config.js`: the forms (a Telegram Mini App), served by GitHub Pages.

## Setup

1. **Bot.** In Telegram, message @BotFather, send `/newbot`, and keep the token. Never commit it to this repo.
2. **Apps Script.** Open the data Sheet, then Extensions > Apps Script. Replace the contents of `Code.gs` with `apps-script/Code.gs`. In Project settings, tick "Show appsscript.json" and paste in `apps-script/appsscript.json`.
3. **Script properties** (Project settings > Script properties). Add:
   - `BOT_TOKEN`: the token from BotFather
   - `WEBHOOK_SECRET`: any long random string
   - `SHEET_ID`: the long id in the Sheet's address (between `/d/` and `/edit`)
   - `TEACHER_PASSCODE`: a private word only you know
   - `WEBAPP_URL`: the web app address ending in `/exec` (from step 4 below, so add it after deploying)
4. **Deploy.** Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the web app address.
5. **GitHub Pages.** Repo Settings > Pages > Deploy from a branch > `main` and `/docs`. Edit `docs/config.js` and paste the web app address from step 4.
6. **Sheet settings.** In the Settings tab, fill in Class name and Mini App URL (your GitHub Pages address).
7. **Webhook.** In the Apps Script editor, run `setupWebhook` once and approve the permissions.
8. **Become the teacher.** In a private chat with your bot, send `/teacher YOURPASSCODE`. The message is deleted and the teacher panel button appears.
9. **Invite parents.** Post `https://t.me/YOUR_BOT_USERNAME?start=join` in your parent group. Each parent taps it, presses Start, and fills in the form.

After changing `Code.gs`, redeploy with Deploy > Manage deployments > edit > New version.
