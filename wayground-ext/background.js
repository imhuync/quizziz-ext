chrome.runtime.onInstalled.addListener(() => {
    console.log('Wayground AI Solver installed.');
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "callShineshop") {
        fetchShineshop(request.prompt, request.apiKey, request.model)
            .then(text => sendResponse({ text: text }))
            .catch(err => sendResponse({ error: err.toString() }));
        return true; // Keep message channel open for async response
    }
});

async function fetchShineshop(prompt, apiKey, model) {
    const url = 'https://api.shineshop.dev/v1/chat/completions';
    
    // Default model if not selected
    const selectedModel = model || 'codex/gpt-5.4-mini';
    
    let retries = 3;
    let delay = 1000;

    while (retries > 0) {
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: selectedModel,
                    messages: [
                        {
                            role: "system",
                            content: "Bạn là một chuyên gia giải đề trắc nghiệm. Người dùng sẽ cung cấp một câu hỏi và các lựa chọn. Nhiệm vụ DUY NHẤT của bạn là trả về chính xác đoạn text của lựa chọn đúng nhất. Không giải thích, không thêm bất kỳ ký tự nào khác ngoài đáp án."
                        },
                        {
                            role: "user",
                            content: prompt
                        }
                    ],
                    temperature: 0.1,
                    max_tokens: 150
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                if ((response.status === 503 || response.status === 429 || response.status >= 500) && retries > 1) {
                    retries--;
                    await new Promise(r => setTimeout(r, delay));
                    delay *= 2;
                    continue;
                }
                throw new Error(`API Error: ${response.status} - ${errorText}`);
            }

            const json = await response.json();
            return json.choices[0].message.content.trim();
        } catch (err) {
            if (retries > 1 && (err.message.includes("Failed to fetch") || err.message.includes("NetworkError"))) {
                retries--;
                await new Promise(r => setTimeout(r, delay));
                delay *= 2;
                continue;
            }
            throw err;
        }
    }
}
