const statusEl = document.getElementById('status');
const countBadge = document.getElementById('countBadge');
const previewEl = document.getElementById('preview');
const downloadBtn = document.getElementById('downloadBtn');
const copyBtn = document.getElementById('copyBtn');
const rescanBtn = document.getElementById('rescanBtn');

const tabScraper = document.getElementById('tabScraper');
const tabAi = document.getElementById('tabAi');
const panelScraper = document.getElementById('panelScraper');
const panelAi = document.getElementById('panelAi');

const providerSelect = document.getElementById('providerSelect');
const batchSizeSelect = document.getElementById('batchSizeSelect');
const apiKeyInput = document.getElementById('apiKeyInput');
const toggleKeyBtn = document.getElementById('toggleKeyBtn');
const modelSelect = document.getElementById('modelSelect');
const refreshModelsBtn = document.getElementById('refreshModelsBtn');
const skipAnsweredChk = document.getElementById('skipAnsweredChk');
const solveBtn = document.getElementById('solveBtn');
const reverifyBtn = document.getElementById('reverifyBtn');
const stopBtn = document.getElementById('stopBtn');
const deselectBtn = document.getElementById('deselectBtn');
const fixFlaggedBtn = document.getElementById('fixFlaggedBtn');
const progressBar = document.getElementById('progressBar');
const aiLogEl = document.getElementById('aiLog');

const confirmModal = document.getElementById('confirmModal');
const modalCancelBtn = document.getElementById('modalCancelBtn');
const modalContinueBtn = document.getElementById('modalContinueBtn');

const PROVIDERS = {
  gemini: {
    label: 'Gemini',
    modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
    preferRegex: /flash/i
  },
  groq: {
    label: 'Groq',
    modelsUrl: 'https://api.groq.com/openai/v1/models',
    chatUrl: 'https://api.groq.com/openai/v1/chat/completions',
    preferRegex: /llama-3\.3-70b|llama-3\.1|llama/i
  },
  openai: {
    label: 'OpenAI',
    modelsUrl: 'https://api.openai.com/v1/models',
    chatUrl: 'https://api.openai.com/v1/chat/completions',
    preferRegex: /gpt-4o-mini|gpt-4\.1-mini|gpt-4/i
  }
};

const SOLVE_SYSTEM_PROMPT = [
  'You solve quiz and form questions accurately.',
  'Input is a JSON array of questions with: id, type, question, options (0-indexed array).',
  'Return ONLY valid JSON matching this exact structure:',
  '{"answers":{"<id>":{"indices":[0]},"<text_id>":{"text":"concise answer"}}}',
  'Rules:',
  '- Keys in "answers" MUST be stringified question ids (e.g. "1", "2").',
  '- For MCQ, Dropdown, and Linear/Grid: return {"indices":[<single 0-based index>]}.',
  '- For Checkbox: return {"indices":[<all correct 0-based indices>]}.',
  '- For Text/Paragraph: return {"text":"<concise answer>"}.',
  '- Output raw JSON only. No markdown fences or commentary.'
].join('\n');

const VERIFY_SYSTEM_PROMPT = [
  'You verify whether selected answers on a quiz/form are correct.',
  'Input is a JSON array where each item has: id, type, question, options (0-indexed), selectedIndices (array) or selectedText (string).',
  'Return ONLY valid JSON matching this exact structure:',
  '{"results":{"<id>":{"correct":true},"<wrong_id>":{"correct":false,"indices":[1],"reason":"brief reason"},"<wrong_text_id>":{"correct":false,"text":"corrected answer","reason":"brief reason"}}}',
  'Rules:',
  '- Keys in "results" MUST be stringified question ids.',
  '- Set "correct": true if the selected answer is right, otherwise "correct": false.',
  '- Whenever "correct" is false, provide the corrected "indices" (0-based) for choice questions OR "text" for Text/Paragraph, plus a brief "reason".',
  '- Output raw JSON only. No markdown fences or commentary.'
].join('\n');

let activeTabId = null;
let currentForm = null;
let currentReport = '';
let currentFilename = 'google-form_questions.txt';
let activeAbort = null;
let fetchTimer = null;
let pendingFixes = [];
let settings = {
  provider: 'gemini',
  apiKeys: {},
  models: {},
  batchSize: 10,
  skipAnswered: true
};

function extractGoogleForm() {
  const title =
    document.title.replace(/\s*-\s*Google Forms$/i, '').trim() ||
    document.title.trim() ||
    'Untitled Form';

  const items = Array.from(document.querySelectorAll('div[role="listitem"]'));
  const questions = [];

  const unique = (arr) => [...new Set(arr.map((s) => s.trim()).filter(Boolean))];
  const getLabel = (el) =>
    el.getAttribute('aria-label')?.trim() ||
    el.innerText?.trim() ||
    el.textContent?.trim() ||
    '';

  for (const item of items) {
    const heading = item.querySelector('[role="heading"]');
    if (!heading) continue;

    const text = (heading.innerText || heading.textContent || '')
      .replace(/\s*\*\s*$/, '')
      .trim();
    if (!text) continue;

    const radios = Array.from(item.querySelectorAll('[role="radio"]'));
    const checkboxes = Array.from(item.querySelectorAll('[role="checkbox"]'));
    const listbox = item.querySelector('[role="listbox"]');
    const dropdownOptions = listbox
      ? Array.from(listbox.querySelectorAll('[role="option"]'))
      : [];
    const textInputs = Array.from(
      item.querySelectorAll('input:not([type="hidden"]), textarea')
    );

    if (
      !radios.length &&
      !checkboxes.length &&
      !dropdownOptions.length &&
      !textInputs.length &&
      !listbox
    ) {
      continue;
    }

    let type = 'Text/Paragraph';
    let options = [];
    let selectedTexts = [];
    let selectedText = '';

    if (radios.length > 0) {
      options = unique(radios.map(getLabel));
      const radioGroups = item.querySelectorAll('[role="radiogroup"]');
      const isScale = options.length > 1 && options.every((opt) => /^\d+$/.test(opt));
      type = radioGroups.length > 1 || isScale ? 'Linear/Grid' : 'MCQ';
      selectedTexts = unique(
        radios.filter((el) => el.getAttribute('aria-checked') === 'true').map(getLabel)
      );
    } else if (checkboxes.length > 0) {
      options = unique(checkboxes.map(getLabel));
      const checkboxGroups = item.querySelectorAll('[role="group"]');
      type = checkboxGroups.length > 1 ? 'Linear/Grid' : 'Checkbox';
      selectedTexts = unique(
        checkboxes.filter((el) => el.getAttribute('aria-checked') === 'true').map(getLabel)
      );
    } else if (dropdownOptions.length > 0 || listbox) {
      type = 'Dropdown';
      options = unique(
        dropdownOptions
          .filter((el) => el.getAttribute('data-value') !== '')
          .map((el) => el.getAttribute('data-value') || getLabel(el))
          .filter((val) => val.toLowerCase() !== 'choose')
      );
      selectedTexts = unique(
        dropdownOptions
          .filter(
            (el) =>
              el.getAttribute('aria-selected') === 'true' &&
              el.getAttribute('data-value') !== ''
          )
          .map((el) => el.getAttribute('data-value') || getLabel(el))
          .filter((val) => val.toLowerCase() !== 'choose')
      );
    } else {
      type = 'Text/Paragraph';
      options = ['[Open Text Input]'];
      const filled = textInputs.find((inp) => inp.value && inp.value.trim().length > 0);
      selectedText = filled ? filled.value.trim() : '';
    }

    const isAnswered = selectedTexts.length > 0 || selectedText.length > 0;
    const id = questions.length + 1;
    questions.push({
      id,
      label: `Q${id}`,
      text,
      type,
      options,
      selectedTexts,
      selectedText,
      isAnswered
    });
  }

  return { title, questions };
}

async function applyAnswersToForm(answerPayload) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const getLabel = (el) =>
    el.getAttribute('aria-label')?.trim() ||
    el.innerText?.trim() ||
    el.textContent?.trim() ||
    '';

  const items = Array.from(document.querySelectorAll('div[role="listitem"]'));
  const questionNodes = [];

  for (const item of items) {
    const heading = item.querySelector('[role="heading"]');
    if (!heading) continue;
    const text = (heading.innerText || heading.textContent || '')
      .replace(/\s*\*\s*$/, '')
      .trim();
    if (!text) continue;

    const hasControls = item.querySelector(
      '[role="radio"], [role="checkbox"], [role="listbox"], input:not([type="hidden"]), textarea'
    );
    if (!hasControls) continue;
    questionNodes.push(item);
  }

  let applied = 0;

  for (const entry of answerPayload) {
    const item = questionNodes[entry.id - 1];
    if (!item) continue;

    const radios = Array.from(item.querySelectorAll('[role="radio"]'));
    const checkboxes = Array.from(item.querySelectorAll('[role="checkbox"]'));
    const listbox = item.querySelector('[role="listbox"]');

    if (radios.length > 0 && Array.isArray(entry.selectedTexts) && entry.selectedTexts.length > 0) {
      const target = entry.selectedTexts[0];
      const match = radios.find((el) => getLabel(el) === target);
      if (match) {
        match.scrollIntoView({ block: 'nearest' });
        if (match.getAttribute('aria-checked') !== 'true') {
          match.click();
        }
        applied++;
      }
    } else if (checkboxes.length > 0 && Array.isArray(entry.selectedTexts)) {
      const targetSet = new Set(entry.selectedTexts);
      let touched = false;
      for (const box of checkboxes) {
        const label = getLabel(box);
        const shouldCheck = targetSet.has(label);
        const isChecked = box.getAttribute('aria-checked') === 'true';
        if (shouldCheck !== isChecked) {
          box.scrollIntoView({ block: 'nearest' });
          box.click();
          touched = true;
        }
      }
      if (touched || entry.selectedTexts.length > 0) applied++;
    } else if (listbox && Array.isArray(entry.selectedTexts) && entry.selectedTexts.length > 0) {
      const target = entry.selectedTexts[0];
      listbox.scrollIntoView({ block: 'nearest' });
      listbox.click();
      await sleep(160);

      const allOpts = Array.from(document.querySelectorAll('[role="option"]'));
      const match = allOpts.find((el) => {
        const val = el.getAttribute('data-value') || getLabel(el);
        return val === target && el.offsetParent !== null;
      }) || Array.from(listbox.querySelectorAll('[role="option"]')).find(
        (el) => (el.getAttribute('data-value') || getLabel(el)) === target
      );

      if (match) {
        match.click();
        await sleep(100);
        applied++;
      }
    } else if (typeof entry.text === 'string' && entry.text.trim()) {
      const input = item.querySelector('textarea, input:not([type="hidden"])');
      if (input) {
        const proto = input.tagName === 'TEXTAREA'
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        input.scrollIntoView({ block: 'nearest' });
        input.focus();
        if (setter) setter.call(input, entry.text.trim());
        else input.value = entry.text.trim();
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.blur();
        applied++;
      }
    }
  }

  return applied;
}

async function clearAllFormAnswers() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const items = Array.from(document.querySelectorAll('div[role="listitem"]'));
  let cleared = 0;

  for (const item of items) {
    if (!item.querySelector('[role="heading"]')) continue;

    // Radio / Linear: click Google Forms "Clear selection" button(s)
    const checkedRadios = item.querySelectorAll('[role="radio"][aria-checked="true"]');
    if (checkedRadios.length > 0) {
      const clearBtns = Array.from(item.querySelectorAll('[role="button"], button')).filter(
        (btn) => /clear selection/i.test(btn.innerText || btn.textContent || '')
      );
      if (clearBtns.length > 0) {
        for (const btn of clearBtns) {
          btn.scrollIntoView({ block: 'nearest' });
          btn.click();
          await sleep(60);
        }
        cleared++;
      }
    }

    // Checkboxes: uncheck every checked box
    const checkedBoxes = Array.from(item.querySelectorAll('[role="checkbox"][aria-checked="true"]'));
    if (checkedBoxes.length > 0) {
      for (const box of checkedBoxes) {
        box.scrollIntoView({ block: 'nearest' });
        box.click();
      }
      cleared++;
    }

    // Dropdown: select the placeholder option (data-value="")
    const listbox = item.querySelector('[role="listbox"]');
    if (listbox) {
      const hasSelected = Array.from(listbox.querySelectorAll('[role="option"]')).some(
        (el) => el.getAttribute('aria-selected') === 'true' && el.getAttribute('data-value') !== ''
      );
      if (hasSelected) {
        listbox.scrollIntoView({ block: 'nearest' });
        listbox.click();
        await sleep(150);
        const placeholder =
          Array.from(document.querySelectorAll('[role="option"]')).find(
            (el) => el.getAttribute('data-value') === '' && el.offsetParent !== null
          ) || listbox.querySelector('[role="option"][data-value=""]');
        if (placeholder) {
          placeholder.click();
          await sleep(80);
          cleared++;
        }
      }
    }

    // Text / Paragraph inputs
    const textInputs = Array.from(
      item.querySelectorAll('textarea, input:not([type="hidden"])')
    ).filter((inp) => inp.value && inp.value.length > 0);
    if (textInputs.length > 0) {
      for (const input of textInputs) {
        const proto = input.tagName === 'TEXTAREA'
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        input.focus();
        if (setter) setter.call(input, '');
        else input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.blur();
      }
      cleared++;
    }
  }

  return cleared;
}

function optionPrefix(index) {
  return index < 26 ? `${String.fromCharCode(65 + index)})` : `${index + 1})`;
}

function formatReport({ title, questions }) {
  const divider = '='.repeat(56);
  const lines = [
    divider,
    `FORM: ${title}`,
    `TOTAL QUESTIONS: ${questions.length}`,
    divider,
    ''
  ];

  for (const q of questions) {
    lines.push(`[${q.label}] (${q.type})`);
    lines.push(q.text);

    if (q.options.length === 1 && q.options[0] === '[Open Text Input]') {
      lines.push('  [Open Text Input]');
    } else if (q.options.length > 0) {
      q.options.forEach((opt, i) => {
        lines.push(`  ${optionPrefix(i)} ${opt}`);
      });
    } else {
      lines.push('  [No options detected]');
    }

    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}

function setStatus(message, tone = '') {
  statusEl.textContent = message;
  statusEl.className = tone ? `status ${tone}` : 'status';
}

function appendAiLog(line) {
  aiLogEl.textContent += (aiLogEl.textContent ? '\n' : '') + line;
  aiLogEl.scrollTop = aiLogEl.scrollHeight;
}

function updateActionStates() {
  const hasForm = Boolean(currentForm && currentForm.questions.length > 0);
  const hasModel = Boolean(modelSelect.value.trim());
  const hasKey = Boolean(apiKeyInput.value.trim());
  const busy = Boolean(activeAbort);

  downloadBtn.disabled = !hasForm;
  copyBtn.disabled = !hasForm;
  deselectBtn.disabled = !hasForm || busy;
  solveBtn.disabled = !hasForm || !hasModel || !hasKey || busy;
  reverifyBtn.disabled = !hasForm || !hasModel || !hasKey || busy;
  fixFlaggedBtn.hidden = pendingFixes.length === 0 || busy;
  fixFlaggedBtn.textContent = `Fix Flagged (${pendingFixes.length})`;
}

function setEmptyState(message, isError = false) {
  currentForm = null;
  currentReport = '';
  pendingFixes = [];
  setStatus(message, isError ? 'error' : '');
  countBadge.textContent = '0 Qs';
  previewEl.textContent = '';
  updateActionStates();
}

async function scanActiveTab() {
  setStatus('Scanning active tab...');

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab?.id || !tab.url) {
      setEmptyState('No active tab found.', true);
      return;
    }

    if (/^(chrome|edge|about|view-source|devtools):/i.test(tab.url)) {
      setEmptyState('Open a Google Form tab to extract questions.', true);
      return;
    }

    activeTabId = tab.id;
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractGoogleForm
    });

    if (!result || result.questions.length === 0) {
      const isGoogleForm = /docs\.google\.com\/forms/i.test(tab.url);
      setEmptyState(
        isGoogleForm
          ? '0 questions found on this page.'
          : 'Not a Google Form page (0 questions found).',
        true
      );
      return;
    }

    currentForm = result;
    currentReport = formatReport(result);
    const slug =
      result.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'google-form';
    currentFilename = `${slug}_questions.txt`;

    setStatus(result.title);
    countBadge.textContent = `${result.questions.length} Qs`;
    previewEl.textContent = currentReport;
    updateActionStates();
  } catch (err) {
    setEmptyState(`Unable to read page: ${err.message}`, true);
  }
}

async function readErrorBody(res) {
  const text = await res.text().catch(() => '');
  try {
    const json = JSON.parse(text);
    return json?.error?.message || json?.message || text || `HTTP ${res.status}`;
  } catch {
    return text || `HTTP ${res.status}`;
  }
}

function setModelOptions(models, placeholder) {
  modelSelect.innerHTML = '';
  if (!models || models.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = placeholder || 'No models available';
    modelSelect.appendChild(opt);
    updateActionStates();
    return;
  }

  for (const id of models) {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = id;
    modelSelect.appendChild(opt);
  }

  const provider = providerSelect.value;
  const savedModel = settings.models[provider];
  if (savedModel && models.includes(savedModel)) {
    modelSelect.value = savedModel;
  } else {
    const preferred = models.find((m) => PROVIDERS[provider].preferRegex.test(m)) || models[0];
    modelSelect.value = preferred;
    settings.models[provider] = preferred;
    saveSettings();
  }
  updateActionStates();
}

async function fetchAvailableModels(quietIfEmpty = false) {
  const provider = providerSelect.value;
  const apiKey = apiKeyInput.value.trim();

  if (!apiKey) {
    setModelOptions([], 'Enter API key to load models...');
    if (!quietIfEmpty) setStatus(`Enter your ${PROVIDERS[provider].label} API key.`, 'error');
    return;
  }

  refreshModelsBtn.disabled = true;
  setModelOptions([], 'Fetching available models...');
  setStatus(`Fetching ${PROVIDERS[provider].label} models...`);

  try {
    let models = [];

    if (provider === 'gemini') {
      const res = await fetch(PROVIDERS.gemini.modelsUrl, {
        headers: { 'x-goog-api-key': apiKey }
      });
      if (!res.ok) {
        const msg = await readErrorBody(res);
        throw new Error(`HTTP ${res.status}: ${msg}`);
      }
      const data = await res.json();
      models = (data.models || [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, ''))
        .filter((id) => !/embed|aqa|imagen|veo|tts|robotics/i.test(id));
    } else {
      const res = await fetch(PROVIDERS[provider].modelsUrl, {
        headers: { 'Authorization': `Bearer ${apiKey}` }
      });
      if (!res.ok) {
        const msg = await readErrorBody(res);
        throw new Error(`HTTP ${res.status}: ${msg}`);
      }
      const data = await res.json();
      models = (data.data || [])
        .map((m) => m.id)
        .filter((id) => {
          if (provider === 'groq') {
            return !/whisper|tts|playai|guard|safeguard|orpheus/i.test(id);
          }
          return /^(gpt-|o1|o3|o4|chatgpt)/i.test(id) &&
            !/audio|realtime|transcribe|tts|image|search/i.test(id);
        })
        .sort();
    }

    if (models.length === 0) {
      throw new Error('No compatible chat/text models returned for this API key.');
    }

    setModelOptions(models);
    setStatus(`Loaded ${models.length} ${PROVIDERS[provider].label} models.`, 'success');
  } catch (err) {
    setModelOptions([], 'Failed to load models');
    setStatus(`Model fetch failed: ${err.message}`, 'error');
    appendAiLog(`[Model Fetch Error - ${PROVIDERS[provider].label}] ${err.message}`);
  } finally {
    refreshModelsBtn.disabled = false;
  }
}

function getStorage() {
  return typeof chrome !== 'undefined' && chrome.storage?.local ? chrome.storage.local : null;
}

async function loadSettings() {
  const storage = getStorage();
  if (!storage) return;

  const saved = await storage.get(['provider', 'apiKeys', 'models', 'batchSize', 'skipAnswered']);
  settings = {
    provider: saved.provider || 'gemini',
    apiKeys: saved.apiKeys || {},
    models: saved.models || {},
    batchSize: saved.batchSize || 10,
    skipAnswered: typeof saved.skipAnswered === 'boolean' ? saved.skipAnswered : true
  };

  providerSelect.value = settings.provider;
  apiKeyInput.value = settings.apiKeys[settings.provider] || '';
  batchSizeSelect.value = String(settings.batchSize);
  skipAnsweredChk.checked = settings.skipAnswered;
}

function saveSettings() {
  const provider = providerSelect.value;
  settings.provider = provider;
  settings.apiKeys[provider] = apiKeyInput.value.trim();
  if (modelSelect.value) settings.models[provider] = modelSelect.value;
  settings.batchSize = Number(batchSizeSelect.value) || 10;
  settings.skipAnswered = skipAnsweredChk.checked;

  getStorage()?.set(settings);
}

function parseJsonResponse(raw, rootKey = 'answers') {
  let cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    cleaned = cleaned.slice(start, end + 1);
  }

  const parsed = JSON.parse(cleaned);
  return parsed?.[rootKey] && typeof parsed[rootKey] === 'object' ? parsed[rootKey] : parsed;
}

function normalizeAnswer(question, rawAnswer) {
  if (rawAnswer == null) return null;
  const isText = question.type === 'Text/Paragraph';

  if (isText) {
    const text = typeof rawAnswer === 'string' ? rawAnswer : rawAnswer.text;
    return typeof text === 'string' && text.trim() ? { id: question.id, text: text.trim() } : null;
  }

  let indices = [];
  if (Array.isArray(rawAnswer)) {
    indices = rawAnswer;
  } else if (typeof rawAnswer === 'number') {
    indices = [rawAnswer];
  } else if (typeof rawAnswer === 'string') {
    const idx = question.options.findIndex(
      (o) => o.toLowerCase() === rawAnswer.trim().toLowerCase()
    );
    if (idx >= 0) indices = [idx];
  } else if (typeof rawAnswer === 'object') {
    if (Array.isArray(rawAnswer.indices)) indices = rawAnswer.indices;
    else if (typeof rawAnswer.index === 'number') indices = [rawAnswer.index];
  }

  const valid = [...new Set(indices.map(Number))].filter(
    (i) => Number.isInteger(i) && i >= 0 && i < question.options.length
  );
  if (valid.length === 0) return null;

  const selectedTexts = valid.map((i) => question.options[i]);
  return { id: question.id, indices: valid, selectedTexts };
}

async function callGemini({ model, apiKey, systemPrompt, userPrompt, signal, plainMode = false }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const body = plainMode
    ? {
        contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
        generationConfig: { temperature: 0.1 }
      }
    : {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
      };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    signal,
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const msg = await readErrorBody(res);
    if (!plainMode && res.status === 400 && /json|mime|instruction|developer/i.test(msg)) {
      return callGemini({ model, apiKey, systemPrompt, userPrompt, signal, plainMode: true });
    }
    const err = new Error(`HTTP ${res.status}: ${msg}`);
    err.status = res.status;
    err.retryAfter = Number(res.headers.get('retry-after')) || 0;
    throw err;
  }

  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
}

async function callOpenAICompatible({
  provider,
  model,
  apiKey,
  systemPrompt,
  userPrompt,
  signal,
  useJsonFormat = true
}) {
  const endpoint = PROVIDERS[provider].chatUrl;
  const body = {
    model,
    temperature: 0.1,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]
  };
  if (useJsonFormat) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    signal,
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const msg = await readErrorBody(res);
    if (useJsonFormat && res.status === 400 && /response_format|json_object/i.test(msg)) {
      return callOpenAICompatible({
        provider,
        model,
        apiKey,
        systemPrompt,
        userPrompt,
        signal,
        useJsonFormat: false
      });
    }
    const err = new Error(`HTTP ${res.status}: ${msg}`);
    err.status = res.status;
    err.retryAfter = Number(res.headers.get('retry-after')) || 0;
    throw err;
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

async function callAiRaw({ provider, model, apiKey, systemPrompt, userPrompt, rootKey, signal }) {
  const rawText = provider === 'gemini'
    ? await callGemini({ model, apiKey, systemPrompt, userPrompt, signal })
    : await callOpenAICompatible({ provider, model, apiKey, systemPrompt, userPrompt, signal });

  if (!rawText) throw new Error(`Empty response from ${PROVIDERS[provider].label}.`);
  return parseJsonResponse(rawText, rootKey);
}

function sleepAbortable(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function callBatchWithRetry(params) {
  const delays = [4000, 8000];
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await callAiRaw(params);
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      const retryable = err.status === 429 || err.status === 503;
      if (!retryable || attempt === delays.length) throw err;
      const waitMs = err.retryAfter > 0 ? err.retryAfter * 1000 : delays[attempt];
      setStatus(`Rate limited (${err.status}), retrying in ${Math.round(waitMs / 1000)}s...`, 'error');
      await sleepAbortable(waitMs, params.signal);
    }
  }
}

async function solveAndTickAll() {
  const apiKey = apiKeyInput.value.trim();
  const provider = providerSelect.value;
  const model = modelSelect.value.trim();
  const batchSize = Number(batchSizeSelect.value) || 10;

  if (!apiKey || !model || !currentForm || !activeTabId) return;

  saveSettings();
  pendingFixes = [];
  activeAbort = new AbortController();
  updateActionStates();
  rescanBtn.disabled = true;
  stopBtn.hidden = false;
  progressBar.style.width = '0%';
  aiLogEl.textContent = '';

  let totalSolved = 0;
  let totalApplied = 0;

  try {
    const [{ result: freshForm }] = await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      func: extractGoogleForm
    });
    currentForm = freshForm || currentForm;

    const targets = skipAnsweredChk.checked
      ? currentForm.questions.filter((q) => !q.isAnswered)
      : currentForm.questions;

    if (targets.length === 0) {
      setStatus('All questions are already answered.', 'success');
      progressBar.style.width = '100%';
      return;
    }

    const batches = [];
    for (let i = 0; i < targets.length; i += batchSize) {
      batches.push(targets.slice(i, i + batchSize));
    }

    for (let b = 0; b < batches.length; b++) {
      const batch = batches[b];
      const range = `${batch[0].label}–${batch[batch.length - 1].label}`;
      setStatus(`Batch ${b + 1}/${batches.length} (${range}) via ${model}...`);

      const payload = batch.map((q) => ({
        id: q.id,
        type: q.type,
        question: q.text,
        options: q.type === 'Text/Paragraph' ? [] : q.options
      }));

      const answerMap = await callBatchWithRetry({
        provider,
        model,
        apiKey,
        systemPrompt: SOLVE_SYSTEM_PROMPT,
        userPrompt: `Solve these questions and return ONLY valid JSON:\n${JSON.stringify(payload)}`,
        rootKey: 'answers',
        signal: activeAbort.signal
      });

      const normalized = [];
      for (const q of batch) {
        const entry = normalizeAnswer(q, answerMap[String(q.id)] ?? answerMap[q.id]);
        if (entry) {
          normalized.push(entry);
          totalSolved++;
          if (entry.text) {
            appendAiLog(`${q.label}: "${entry.text}"`);
          } else {
            const labels = entry.indices.map((i) => `${optionPrefix(i)} ${q.options[i]}`).join(', ');
            appendAiLog(`${q.label}: ${labels}`);
          }
        } else {
          appendAiLog(`${q.label}: [Skipped - invalid AI response]`);
        }
      }

      if (normalized.length > 0) {
        const [{ result: appliedCount }] = await chrome.scripting.executeScript({
          target: { tabId: activeTabId },
          func: applyAnswersToForm,
          args: [normalized]
        });
        totalApplied += appliedCount || 0;
      }

      progressBar.style.width = `${Math.round(((b + 1) / batches.length) * 100)}%`;

      if (b < batches.length - 1) {
        await sleepAbortable(1200, activeAbort.signal);
      }
    }

    setStatus(`Done! Solved ${totalSolved}/${targets.length}, ticked ${totalApplied} on form.`, 'success');
  } catch (err) {
    if (err.name === 'AbortError') {
      setStatus(`Stopped. Applied ${totalApplied} answers so far.`, 'error');
    } else {
      setStatus(`Error: ${err.message}`, 'error');
      appendAiLog(`[Error] ${err.message} (Applied ${totalApplied} safe answers so far)`);
    }
  } finally {
    activeAbort = null;
    rescanBtn.disabled = false;
    stopBtn.hidden = true;
    updateActionStates();
  }
}

async function reverifyAnswers() {
  const apiKey = apiKeyInput.value.trim();
  const provider = providerSelect.value;
  const model = modelSelect.value.trim();
  const batchSize = Number(batchSizeSelect.value) || 10;

  if (!apiKey || !model || !activeTabId) return;

  saveSettings();
  pendingFixes = [];
  activeAbort = new AbortController();
  updateActionStates();
  rescanBtn.disabled = true;
  stopBtn.hidden = false;
  progressBar.style.width = '0%';
  aiLogEl.textContent = '';

  let correctCount = 0;
  let wrongCount = 0;

  try {
    const [{ result: freshForm }] = await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      func: extractGoogleForm
    });
    currentForm = freshForm || currentForm;

    const answered = (currentForm?.questions || []).filter((q) => q.isAnswered);
    if (answered.length === 0) {
      setStatus('No answered questions on the form to verify.', 'error');
      return;
    }

    const batches = [];
    for (let i = 0; i < answered.length; i += batchSize) {
      batches.push(answered.slice(i, i + batchSize));
    }

    for (let b = 0; b < batches.length; b++) {
      const batch = batches[b];
      const range = `${batch[0].label}–${batch[batch.length - 1].label}`;
      setStatus(`Verifying ${b + 1}/${batches.length} (${range}) via ${model}...`);

      const payload = batch.map((q) => {
        if (q.type === 'Text/Paragraph') {
          return {
            id: q.id,
            type: q.type,
            question: q.text,
            options: [],
            selectedText: q.selectedText
          };
        }
        const selectedIndices = q.selectedTexts
          .map((txt) => q.options.indexOf(txt))
          .filter((idx) => idx >= 0);
        return {
          id: q.id,
          type: q.type,
          question: q.text,
          options: q.options,
          selectedIndices
        };
      });

      const resultMap = await callBatchWithRetry({
        provider,
        model,
        apiKey,
        systemPrompt: VERIFY_SYSTEM_PROMPT,
        userPrompt: `Verify these selected quiz/form answers and return ONLY valid JSON:\n${JSON.stringify(payload)}`,
        rootKey: 'results',
        signal: activeAbort.signal
      });

      for (const q of batch) {
        const res = resultMap[String(q.id)] ?? resultMap[q.id];
        const currentSummary = q.type === 'Text/Paragraph'
          ? `"${q.selectedText}"`
          : q.selectedTexts.join(', ');

        if (res && res.correct === true) {
          correctCount++;
          appendAiLog(`${q.label}: ✓ Correct (${currentSummary})`);
        } else if (res && res.correct === false) {
          wrongCount++;
          const fix = normalizeAnswer(q, res);
          const suggestion = fix
            ? (fix.text ? `"${fix.text}"` : fix.indices.map((i) => `${optionPrefix(i)} ${q.options[i]}`).join(', '))
            : 'No fix provided';
          const reason = res.reason ? ` — ${res.reason}` : '';
          appendAiLog(`${q.label}: ✗ Wrong (${currentSummary} -> ${suggestion})${reason}`);
          if (fix) pendingFixes.push(fix);
        } else {
          appendAiLog(`${q.label}: ? Unverified (${currentSummary})`);
        }
      }

      progressBar.style.width = `${Math.round(((b + 1) / batches.length) * 100)}%`;

      if (b < batches.length - 1) {
        await sleepAbortable(1200, activeAbort.signal);
      }
    }

    if (wrongCount === 0) {
      setStatus(`Verified ${answered.length} answers: all ${correctCount} look correct!`, 'success');
    } else {
      setStatus(`Verified ${answered.length}: ${correctCount} correct, ${wrongCount} flagged.`, 'error');
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      setStatus('Verification stopped.', 'error');
    } else {
      setStatus(`Verify error: ${err.message}`, 'error');
      appendAiLog(`[Verify Error] ${err.message}`);
    }
  } finally {
    activeAbort = null;
    rescanBtn.disabled = false;
    stopBtn.hidden = true;
    updateActionStates();
  }
}

async function applyFlaggedFixes() {
  if (pendingFixes.length === 0 || !activeTabId) return;
  const fixes = [...pendingFixes];
  pendingFixes = [];
  updateActionStates();

  try {
    const [{ result: appliedCount }] = await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      func: applyAnswersToForm,
      args: [fixes]
    });
    appendAiLog(`[Fixed] Applied ${appliedCount || 0} corrected answers to the form.`);
    setStatus(`Applied ${appliedCount || 0} corrected answers.`, 'success');
  } catch (err) {
    setStatus(`Failed to apply fixes: ${err.message}`, 'error');
  }
}

async function performDeselectAll() {
  if (!activeTabId) return;
  try {
    const [{ result: clearedCount }] = await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      func: clearAllFormAnswers
    });
    pendingFixes = [];
    progressBar.style.width = '0%';
    appendAiLog(`[Cleared] Deselected ${clearedCount || 0} question(s) on the form.`);
    setStatus(`Deselected ${clearedCount || 0} answered question(s).`, 'success');
    updateActionStates();
  } catch (err) {
    setStatus(`Deselect failed: ${err.message}`, 'error');
  }
}

tabScraper.addEventListener('click', () => {
  tabScraper.classList.add('active');
  tabAi.classList.remove('active');
  panelScraper.classList.add('active');
  panelAi.classList.remove('active');
});

tabAi.addEventListener('click', () => {
  tabAi.classList.add('active');
  tabScraper.classList.remove('active');
  panelAi.classList.add('active');
  panelScraper.classList.remove('active');
});

providerSelect.addEventListener('change', () => {
  const provider = providerSelect.value;
  apiKeyInput.value = settings.apiKeys[provider] || '';
  saveSettings();
  fetchAvailableModels(true);
});

apiKeyInput.addEventListener('input', () => {
  saveSettings();
  updateActionStates();
  clearTimeout(fetchTimer);
  const key = apiKeyInput.value.trim();
  if (key.length >= 12) {
    fetchTimer = setTimeout(() => fetchAvailableModels(true), 500);
  } else {
    setModelOptions([], 'Enter API key to load models...');
  }
});

apiKeyInput.addEventListener('change', () => {
  clearTimeout(fetchTimer);
  saveSettings();
  if (apiKeyInput.value.trim()) fetchAvailableModels(false);
});

[modelSelect, batchSizeSelect, skipAnsweredChk].forEach((el) => {
  el.addEventListener('change', () => {
    saveSettings();
    updateActionStates();
  });
});

toggleKeyBtn.addEventListener('click', () => {
  const hidden = apiKeyInput.type === 'password';
  apiKeyInput.type = hidden ? 'text' : 'password';
  toggleKeyBtn.textContent = hidden ? 'Hide' : 'Show';
});

refreshModelsBtn.addEventListener('click', () => fetchAvailableModels(false));

copyBtn.addEventListener('click', async () => {
  if (!currentReport) return;
  await navigator.clipboard.writeText(currentReport);
  const orig = copyBtn.textContent;
  copyBtn.textContent = 'Copied!';
  setTimeout(() => { copyBtn.textContent = orig; }, 1200);
});

downloadBtn.addEventListener('click', () => {
  if (!currentReport) return;
  const blob = new Blob([currentReport], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = currentFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
});

deselectBtn.addEventListener('click', () => {
  confirmModal.hidden = false;
});

modalCancelBtn.addEventListener('click', () => {
  confirmModal.hidden = true;
});

confirmModal.addEventListener('click', (e) => {
  if (e.target === confirmModal) confirmModal.hidden = true;
});

modalContinueBtn.addEventListener('click', async () => {
  confirmModal.hidden = true;
  await performDeselectAll();
});

solveBtn.addEventListener('click', solveAndTickAll);
reverifyBtn.addEventListener('click', reverifyAnswers);
fixFlaggedBtn.addEventListener('click', applyFlaggedFixes);
stopBtn.addEventListener('click', () => activeAbort?.abort());
rescanBtn.addEventListener('click', scanActiveTab);

document.addEventListener('DOMContentLoaded', async () => {
  await loadSettings();
  await scanActiveTab();
  if (apiKeyInput.value.trim()) {
    await fetchAvailableModels(true);
  }
});
