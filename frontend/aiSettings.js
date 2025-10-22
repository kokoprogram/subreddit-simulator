import { fetchConfig, saveConfig } from './api.js';

function renderField(key, value) {
  return `
    <label class="setting-field">
      <span>${key}</span>
      <input type="text" name="${key}" value="${value ?? ''}" placeholder="Configure ${key}" />
    </label>
  `;
}

export async function mountAiSettings(container) {
  container.innerHTML = '<h2>AI Settings</h2><p class="status" data-role="status"></p><form class="settings-form"></form>';
  const form = container.querySelector('form');
  const statusEl = container.querySelector('[data-role="status"]');

  try {
    const config = await fetchConfig();
    form.innerHTML = Object.entries(config)
      .map(([key, value]) => renderField(key, value))
      .join('') + '<button type="submit">Save settings</button>';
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
