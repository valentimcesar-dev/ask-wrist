# Ask Wrist: server

Ask Wrist is a Garmin Connect IQ watch app for the fenix 8 and tactix 8. It lets you ask an AI questions from your watch by typing or by voice. The app has no server or keys of its own. It talks only to **your own server**, and this repository is the code for that server.

Not affiliated with or endorsed by Garmin or Anthropic. Claude is a trademark of Anthropic.

## What you need
1. A **Claude API key** from the Anthropic Console (console.anthropic.com). This is a paid, pay-as-you-go account, separate from a claude.ai subscription.
2. For voice only, a **Deepgram API key** (deepgram.com).
3. Somewhere to run the server: any host with **Node.js 22** and HTTPS with a valid certificate, because the watch only talks to HTTPS servers. `DEPLOY-GODADDY.md` shows one way to do it. The `server` folder is plain Node with no build step.

## Setup
1. Deploy the `server` folder. Copy `.env.example` to `.env` (or use your host's secrets page), then fill in `ANTHROPIC_API_KEY`, `DEEPGRAM_API_KEY` (if you want voice) and `WATCH_TOKEN`.
2. `WATCH_TOKEN` is a password you invent. Make it at least 24 characters, letters and digits only.
3. Set `DAILY_BUDGET_USD` low, for example `0.5`. The server stops answering for the rest of the day once its own spending estimate reaches that amount. It is an estimate, so also set a spending limit in the Anthropic Console.
4. Open `https://YOUR-SERVER/health` in a browser. It should answer `{"ok":true,...}`.
5. Install **Ask Wrist** from the Connect IQ Store. Then enter your **Server URL** and **Access token** in one of two places:
   - in the app's settings in the Connect IQ app on your phone, or
   - on the watch: open Ask Wrist, press START, and choose **Server settings**.

   A value typed on the watch takes priority over the phone setting.

## Costs
You pay Anthropic for each use, and Deepgram for each minute of voice. Check their pricing pages before relying on any figure.

## Safety
Never share your `.env`, your token or your server URL. Anyone who has both can spend your money.

## Privacy
See [PRIVACY.md](PRIVACY.md).

## Support
Open an issue in this repository.
