# GForm Question Scraper

A lightweight Chrome Extension (Manifest V3) that extracts questions and options from Google Forms into a formatted `.txt` file, with optional client-side AI batch solving, answer verification, and one-click form clearing.

## Features
- **Question Scraper & `.txt` Export:** Extracts `MCQ`, `Checkbox`, `Dropdown`, `Linear/Grid`, and `Text/Paragraph` questions cleanly with lettered options (`A)`, `B)`, `C)`, `D)`), live preview, **Copy**, and **Download .TXT**.
- **AI Auto-Solve (Bring Your Own Key):** Supports **Google Gemini**, **Groq**, and **OpenAI** directly from your browser.
- **Automatic Live Model Discovery:** Automatically fetches active models available for your API key when you paste a key or switch providers.
- **Safe Batch Processing:** Solves in configurable batches (`5`, `10`, or `15` questions per request) with rate-limit retries (`429`/`503`) and immediate per-batch form ticking.
- **Reverify & Fix Flagged:** Checks currently selected answers on the form in batches, flags incorrect ones with reasons, and offers a one-click **Fix Flagged** action.
- **Deselect All (with Confirmation):** Clears radio selections, checkboxes, dropdowns, and text inputs after confirming in a popup dialog.

## Install (Load Unpacked in Chrome)
1. Download or clone this repository (or download the ZIP from Releases and extract it).
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. Pin **GForm Question Scraper** to your toolbar and open any Google Form (`docs.google.com/forms`).

## Privacy & Security
- 100% client-side — no backend server.
- API keys are stored locally in `chrome.storage.local`. Never commit your API keys to GitHub.
- See [PRIVACY.md](PRIVACY.md) for full details.
