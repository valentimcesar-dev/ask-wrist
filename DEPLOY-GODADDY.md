# Deploying the server on GoDaddy

GoDaddy offers two ways to run Node.js. Use whichever your account has.

- **Option A: GoDaddy Node.js Hosting.** This is GoDaddy's own app-hosting product. You upload a zip or connect a GitHub repo. It runs Node.js 22, includes automatic HTTPS, reads environment variables from a `.env` file, and needs a Web Hosting plan to publish. Source: [godaddy.com/hosting/nodejs](https://www.godaddy.com/en/hosting/nodejs.md)
- **Option B: cPanel "Setup Node.js App".** This appears in cPanel on some shared-hosting servers. I couldn't confirm that GoDaddy's cPanel plans include it, so look under **Software** in your cPanel.

Before you start, have these ready:
- An **Anthropic API key**. Sign in at [console.anthropic.com](https://console.anthropic.com). This account is separate from your claude.ai subscription.
  1. Go to **Settings > Billing**, add a payment method and buy some credits.
  2. Optionally, set a monthly spend limit there as a second safety net on top of `DAILY_BUDGET_USD`.
  3. Go to **API Keys > Create Key**, name it something like `garmin-watch`, and copy it. It starts with `sk-ant-` and is shown only once.

  The Console's menu names may differ slightly from these.
- Your **Deepgram API key**, from console.deepgram.com > API Keys.

**Where the keys go:** put them only in the server's `.env` file (Option A) or in the cPanel environment variables (Option B). They never go in the watch app, which only gets the server URL and the watch token. Never paste a key into a chat, an email or a GitHub repo. If a key leaks, delete it in the Console and create a new one.
- A **watch token**. Make one by running this on any computer that has Node installed:
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
  Keep it somewhere safe, because you'll also enter it in the watch app settings.

---

## Option A: GoDaddy Node.js Hosting

1. On your computer, open the `server/` folder and copy `.env.example` to `.env`. Fill in these values:
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   WATCH_TOKEN=<your token>
   STT_PROVIDER=deepgram
   DEEPGRAM_API_KEY=<your Deepgram key>
   DAILY_BUDGET_USD=2
   ```
   Leave `PORT` out. The platform normally provides the port itself, and the server reads `PORT` from the environment.
2. Zip the **contents** of `server/` so that `package.json` sits at the top level of the zip. Leave out `node_modules/` and `data/`.
3. In GoDaddy, open Node.js Hosting, choose to deploy a new app, and upload the zip. If it asks for a start command, enter `npm start`, which runs `node app.cjs`.
4. Open the private preview link with `/health` added to the end. You should see `{"ok":true,"service":"claude-garmin",...}`.
5. Publish the app to your domain or a subdomain, for example `claude.yourdomain.com`. HTTPS is set up automatically.
6. In the watch app settings, set **Server URL** to `https://claude.yourdomain.com` and **Access token** to your watch token.

**Check one thing:** conversations are saved as files in `data/`. GoDaddy's page doesn't say whether the filesystem is kept when you redeploy or when the app restarts. If your history disappears after a redeploy, the storage isn't persistent. Tell me and I'll move storage to the managed MySQL database GoDaddy offers with this product.

**Don't** put the `.env` file in a public GitHub repository. If you deploy from GitHub, keep the repository private, or enter the variables in the GoDaddy dashboard if it has a field for them.

---

## Option B: cPanel "Setup Node.js App"

1. **Create a subdomain** such as `claude.yourdomain.com` under cPanel > Domains. Then make sure SSL covers it, under cPanel > SSL/TLS Status. Run AutoSSL if the subdomain isn't covered yet.
2. **Upload the files.** Open cPanel > File Manager and create a folder **outside** `public_html`, for example `/home/<you>/claude-garmin`. Upload the contents of `server/` into it, without `node_modules/` or `data/`.
3. Go to cPanel > **Setup Node.js App** > **Create Application** and fill in:
   - Node.js version: the highest one offered. It must be 18 or later.
   - Application mode: Production
   - Application root: `claude-garmin`
   - Application URL: `claude.yourdomain.com`
   - Application startup file: `app.cjs`
4. Under **Environment variables**, click **Add Variable** for each of these: `ANTHROPIC_API_KEY`, `WATCH_TOKEN`, `STT_PROVIDER` (set to `deepgram`), `DEEPGRAM_API_KEY` and `DAILY_BUDGET_USD`. Don't set `PORT`, because Passenger provides it.
5. Click **Create**, then **Run NPM Install**, then **Restart**.
6. Open `https://claude.yourdomain.com/health` and check that you see `"ok":true`.
7. Enter the server URL and token in the watch app settings, the same way as in Option A.

If the app doesn't start, check the log file named in the app's settings, or the `stderr.log` file in the app folder. A "Config error" line means a variable is missing. Fix it, then click **Restart**.

---

## After deploying

- **Test from a computer** before you try the watch. On Windows, use `curl.exe`.
  ```
  curl -X POST https://claude.yourdomain.com/api/chat \
    -H "Authorization: Bearer <your token>" -H "Content-Type: application/json" \
    -d '{"text":"Say hi in five words"}'
  ```
- **Budget:** `DAILY_BUDGET_USD` stops calls to Claude and Deepgram once the day's estimated spend passes the cap. The day resets at midnight UTC.
- **Changing the token:** update `WATCH_TOKEN`, restart the app, and update the watch settings.
