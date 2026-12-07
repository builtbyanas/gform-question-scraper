# GForm Question Scraper — Google Form Solver & Quiz Assistant (Chrome Extension)

A fast, lightweight **Chrome Extension (Manifest V3)** that works as both a **Google Form Question Scraper** (export questions and options to `.txt`) and a **Google Form Quiz Solver** powered by your own AI API key (**Google Gemini**, **Groq**, or **OpenAI**).

Built 100% client-side with zero backend servers, safe batch processing for large quizzes, answer verification, and one-click form clearing.

> [!CAUTION]
> ### ⚠️ Disclaimer: For Educational Purposes Only
>
> This extension was created strictly for **educational and learning purposes** to explore Chrome extension development (Manifest V3), DOM parsing, and client-side LLM API integration.
>
> - **No Liability:** The creator of this extension is not responsible for any consequences, account actions, or issues that may arise from using this tool.
> - **Academic Integrity & Exams:** Schools, universities, and testing platforms have strict policies regarding academic integrity. Using this tool to automate graded exams, tests, or assessments may violate your institution's Honor Code or applicable Terms of Service. By using this open-source software, you take full responsibility for your own actions.

---

## Key Features

- **Google Form Question Scraper & `.TXT` Export**
  - Extracts `MCQ`, `Checkbox`, `Dropdown`, `Linear/Grid`, and `Text/Paragraph` questions cleanly with lettered options (`A)`, `B)`, `C)`, `D)`).
  - Live formatted preview with one-click **Copy** and **Download .TXT**.
- **AI Google Form Solver & Auto-Tick (BYOK)**
  - Bring your own API key for **Google Gemini**, **Groq**, or **OpenAI** — runs directly from your browser.
  - Automatically fetches active models available for your API key when you paste a key or switch providers.
- **Safe Batch Solving for Long Quizzes (20–50+ Questions)**
  - Processes questions in configurable batches (`5`, `10`, or `15` per request) with pacing delays and automatic `429`/`503` rate-limit retries.
  - Applies each completed batch immediately so partial progress is preserved even if a free-tier quota limit is reached later.
- **Reverify Answers & Fix Flagged**
  - Checks currently selected answers on the active Google Form in batches, flags incorrect selections with short explanations, and lets you apply corrections in one click (**Fix Flagged**).
- **Skip Answered & Deselect All**
  - Option to skip questions already answered manually on the form.
  - **Deselect All** clears radio selections, checkboxes, dropdowns, and text inputs safely behind a confirmation popup.

---

## Supported Question Types

- Multiple Choice (`MCQ`)
- Checkboxes (`Checkbox`)
- Dropdowns (`Dropdown`)
- Linear Scale / Grids (`Linear/Grid`)
- Short Answer & Paragraph (`Text/Paragraph`)

---

## Installation (Chrome — Load Unpacked)

1. Download this repository as a ZIP (or run `git clone`) and extract it.
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. Pin **GForm Question Scraper** to your toolbar and open any `docs.google.com/forms` page.

---

## How to Use

### Export Questions to `.TXT`
1. Open an active Google Form tab and click the extension icon.
2. Stay on the **Export (.TXT)** tab to preview extracted questions.
3. Click **Copy** or **Download .TXT**.

### Solve or Verify a Google Form Quiz with AI
1. Switch to the **AI Assistant** tab.
2. Select your **Provider** (`Google Gemini`, `Groq`, or `OpenAI`) and paste your **API Key** — available models load automatically.
3. Choose a **Batch Size** (`5` or `10` recommended for free-tier keys).
4. Click **Solve & Auto-Tick** to answer and select options automatically, or **Reverify** to double-check existing selections.

---

## Privacy & Security

- **100% Client-Side:** No developer backend, telemetry, or tracking.
- **Local Key Storage:** API keys and preferences are stored only in your browser via `chrome.storage.local`.
- **Direct API Calls:** Form questions are sent directly from your browser to the AI provider you select. See [PRIVACY.md](PRIVACY.md) for details.
