# Ask Wrist privacy policy

Last updated: 8 December 2026

Ask Wrist is a Garmin Connect IQ watch app. This policy explains what data it handles.

## What the app sends, and where
- The watch app sends the text you type, the voice recordings you make, and your conversation IDs **only to the server address you enter yourself**. It sends them through your paired phone.
- **The developer of Ask Wrist runs no server and receives none of this data.**
- Your server, which runs on a host you choose, forwards your text to Anthropic's API and your voice recordings to Deepgram's API, using your own accounts. Their privacy policies cover that processing:
  - Anthropic: https://www.anthropic.com/legal/privacy
  - Deepgram: https://deepgram.com/privacy

## What is stored
- **On the watch:** your server URL, your access token and the ID of your current conversation.
- **On your server:** your conversation history, saved as files in the data folder you configure. You control that data and can delete it there at any time.
- The app has no analytics, no advertising and no tracking.

## Permissions
- **Communications:** sends your messages to your own server.
- **Audio input:** records a voice message, only while you are recording one.

## Contact
Open an issue in this repository.
