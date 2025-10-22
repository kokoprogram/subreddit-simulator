import { fetchConfig, saveConfig } from './api.js';

const FIELD_DEFINITIONS = [
  {
    key: 'apiEndpoint',
    label: 'API Endpoint',
    type: 'url',
    placeholder: 'https://openrouter.ai/api/v1/chat/completions'
  },
  {
    key: 'model',
    label: 'Model ID',
    type: 'text',
    placeholder: 'cognitivecomputations/dolphin-mistral-24b-venice-edition:free'
  },
  {
    key: 'temperature',
    label: 'Temperature',
    type: 'number',
    step: '0.1',
    min: '0',
    max: '2'
  },
  {
    key: 'maxTokens',
    label: 'Max Tokens',
    type: 'number',
    min: '1'
  },
  {
    key: 'minIntervalMs',
    label: 'Min Interval (ms)',
    type: 'number',
    min: '1000'
  },
  {
    key: 'maxIntervalMs',
    label: 'Max Interval (ms)',
    type: 'number',
    min: '1000'
  },
  {
    key: 'tokenBudget',
    label: 'Daily Token Budget',
    type: 'number',
    min: '0'
  },
  {
    key: 'retryAttempts',
    label: 'Retry Attempts',
    type: 'number',
    min: '0',
    max: '5'
  },
  {
    key: 'enableComments',
    label: 'Generate Comments',
    type: 'select',
    options: [
      { label: 'Enabled', value: 'true' },
      { label: 'Disabled', value: 'false' }
    ]
  }
];

function renderField(definition, value) {
  const { key, label, type, placeholder, options, ...rest } = definition;
  if (type === 'select' && options) {
    const select = options
      .map((option) => `<option value="${option.value}" ${value === option.value ? 'selected' : ''}>${option.label}</option>`)
      .join('');
    return `
      <label class="setting-field">
        <span>${label}</span>
        <select name="${key}">${select}</select>
      </label>
    `;
  }

  const attributes = Object.entries(rest)
    .map(([attrKey, attrValue]) => `${attrKey}="${attrValue}"`)
    .join(' ');

  return `
    <label class="setting-field">
      <span>${label}</span>
      <input name="${key}" type="${type}" value="${value ?? ''}" ${placeholder ? `placeholder="${placeholder}"` : ''} ${attributes} />
    </label>
  `;
}

export async function mountAiSettings(container) {
  container.innerHTML = `
    <div class="settings-header">
      <h2>AI Settings</h2>
      <p>Defaults are provided to get you started—adjust them to suit your simulation pace and safety preferences.</p>
    </div>
    <p class="status" data-role="status"></p>
    <form class="settings-form"></form>
  `;

  const form = container.querySelector('form');
  const statusEl = container.querySelector('[data-role="status"]');

  try {
    const config = await fetchConfig();
    form.innerHTML = FIELD_DEFINITIONS.map((definition) => renderField(definition, config[definition.key] ?? '')).join('') +
      '<button type="submit" class="primary">Save settings</button>';
  } catch (error) {
    statusEl.textContent = 'Failed to load AI settings.';
    console.error(error);
  }

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const config = Object.fromEntries(formData.entries());
    try {
      await saveConfig(config);
      statusEl.textContent = 'Settings saved.';
    } catch (error) {
      statusEl.textContent = 'Failed to save settings.';
      console.error(error);
    }
  });
}
