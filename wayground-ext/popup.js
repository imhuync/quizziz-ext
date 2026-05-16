document.addEventListener('DOMContentLoaded', () => {
    const apiKeyInput = document.getElementById('apiKey');
    const modelSelect = document.getElementById('modelSelect');
    const saveBtn = document.getElementById('saveBtn');
    const statusEl = document.getElementById('status');

    const DEFAULT_API_KEY = "sk-2X-iAJ2didPw-cJT9di7nEbU6fo30eDJR-8-iQA-4a8";

    chrome.storage.sync.get({ apiKey: DEFAULT_API_KEY, selectedModel: '' }, (items) => {
        apiKeyInput.value = items.apiKey;
        if (items.apiKey) {
            fetchModels(items.apiKey, items.selectedModel);
        } else {
            modelSelect.innerHTML = '<option value="">Enter API Key to load models</option>';
        }
    });

    let typingTimer;
    apiKeyInput.addEventListener('input', () => {
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => {
            const key = apiKeyInput.value.trim();
            if (key) {
                fetchModels(key, modelSelect.value);
            } else {
                modelSelect.innerHTML = '<option value="">Enter API Key to load models</option>';
            }
        }, 500);
    });

    saveBtn.addEventListener('click', () => {
        const apiKey = apiKeyInput.value.trim();
        const selectedModel = modelSelect.value;
        
        chrome.storage.sync.set({ apiKey, selectedModel }, () => {
            statusEl.textContent = 'Settings saved!';
            statusEl.className = '';
            statusEl.style.display = 'block';
            setTimeout(() => { statusEl.style.display = 'none'; }, 2000);
            
            // Broadcast to other scripts
            chrome.runtime.sendMessage({ action: "settingsUpdated", apiKey, selectedModel });
        });
    });

    const STATIC_MODELS = [
        "codex/gpt-5.4", "codex/gpt-5.4-mini", "codex/gpt-5.3-codex", "codex/gpt-5.2", "codex/codex-auto-review"
    ];

    async function fetchModels(apiKey, selectedModel) {
        modelSelect.innerHTML = '<option value="">Loading models...</option>';
        try {
            const response = await fetch('https://api.shineshop.dev/v1/models', {
                headers: {
                    'Authorization': `Bearer ${apiKey}`
                }
            });
            if (!response.ok) {
                let errText = 'Invalid API Key or Network Error';
                try {
                    const errorJson = await response.json();
                    errText = errorJson.error?.message || errText;
                } catch(e) {}
                throw new Error(errText);
            }
            const data = await response.json();
            
            const fetchedModels = data.data ? data.data.map(m => m.id).filter(id => id.startsWith('codex/')) : [];
            const allModels = [...new Set([...STATIC_MODELS, ...fetchedModels])];
            
            modelSelect.innerHTML = '';
            if (allModels.length === 0) {
                modelSelect.innerHTML = '<option value="">No models available</option>';
                return;
            }
            
            allModels.sort((a, b) => a.localeCompare(b));
            
            allModels.forEach(modelId => {
                const option = document.createElement('option');
                option.value = modelId;
                option.textContent = modelId;
                modelSelect.appendChild(option);
            });

            if (selectedModel && allModels.includes(selectedModel)) {
                modelSelect.value = selectedModel;
            } else if (allModels.includes('codex/gpt-5.4-mini')) {
                modelSelect.value = 'codex/gpt-5.4-mini';
            } else {
                modelSelect.selectedIndex = 0;
            }
            statusEl.style.display = 'none';
        } catch (err) {
            // Fallback to static models on error
            modelSelect.innerHTML = '';
            STATIC_MODELS.forEach(modelId => {
                const option = document.createElement('option');
                option.value = modelId;
                option.textContent = modelId;
                modelSelect.appendChild(option);
            });
            if (selectedModel && STATIC_MODELS.includes(selectedModel)) {
                modelSelect.value = selectedModel;
            } else {
                modelSelect.value = 'codex/gpt-5.4-mini';
            }
            
            statusEl.textContent = "Loaded offline static list. " + err.message;
            statusEl.className = 'error';
            statusEl.style.display = 'block';
        }
    }
});
