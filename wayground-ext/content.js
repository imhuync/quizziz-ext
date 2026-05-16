let config = {
    apiKey: null,
    selectedModel: null
};

let prefetchedAnswers = {}; // Map of questionText -> answerText

// 1. Initialize and Inject
chrome.storage.sync.get(['apiKey', 'selectedModel'], (items) => {
    config.apiKey = items.apiKey;
    config.selectedModel = items.selectedModel;
    
    if (config.apiKey) {
        injectFetchInterceptor();
        setupObserver();
        setupClickListeners();
    }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "settingsUpdated") {
        config.apiKey = request.apiKey;
        config.selectedModel = request.selectedModel;
        
        // Re-inject/setup if it was previously missing
        if (!document.getElementById('wayground-fetch-interceptor')) {
            injectFetchInterceptor();
            setupObserver();
            setupClickListeners();
        }
    }
});

// 2. Inject Fetch Interceptor
function injectFetchInterceptor() {
    if (document.getElementById('wayground-fetch-interceptor')) return;
    
    const script = document.createElement('script');
    script.id = 'wayground-fetch-interceptor';
    script.src = chrome.runtime.getURL('inject.js');
    script.onload = function() {
        this.remove();
    };
    (document.head || document.documentElement).appendChild(script);
}

// 3. Listen to messages from injected script
window.addEventListener("message", function(event) {
    if (event.source !== window) return;
    if (event.data.type && (event.data.type === "WAYGROUND_QUESTIONS")) {
        handlePrefetchQuestions(event.data.questions);
    }
});

function extractTextFromHtml(htmlString) {
    if (!htmlString) return "";
    const tmp = document.createElement("div");
    tmp.innerHTML = htmlString;
    return getCleanText(tmp);
}

async function handlePrefetchQuestions(questions) {
    if (!config.apiKey) return;
    
    for (const q of questions) {
        try {
            let qTextRaw = "";
            let optionsRaw = [];

            if (q.structure && q.structure.query && q.structure.options) {
                qTextRaw = q.structure.query.text || "";
                optionsRaw = q.structure.options.map(o => o.text || "");
            } else if (q.question && q.options) {
                qTextRaw = q.question.text || q.question || "";
                optionsRaw = q.options.map(o => o.text || o || "");
            } else if (q.text && q.choices) {
                qTextRaw = q.text;
                optionsRaw = q.choices.map(c => c.text || c || "");
            } else if (q.title && q.answers) {
                qTextRaw = q.title;
                optionsRaw = q.answers.map(a => a.text || a || "");
            }

            const qText = extractTextFromHtml(qTextRaw);
            const cacheKey = qText.replace(/\s+/g, ' ');
            if (!qText || prefetchedAnswers[cacheKey]) continue;

            const parsedOptions = optionsRaw.map(o => extractTextFromHtml(o));
            
            const promptData = {
                question: qText,
                options: parsedOptions.map((o, i) => ({ index: i, text: o }))
            };
            
            callBackgroundAPI(promptData).then(answer => {
                prefetchedAnswers[cacheKey] = answer;
            }).catch(e => console.error("Prefetch error:", e));
        } catch(e) {
            console.error("Failed to parse prefetch question", e);
        }
    }
}

// 4. Setup Click Listener & Auto-Observer
let clickListenerActive = false;
function setupClickListeners() {
    if (clickListenerActive) return;
    clickListenerActive = true;
    
    document.addEventListener('click', (e) => {
        const pill = e.target.closest('.pill');
        if (pill) {
            handlePillClick(pill);
        }
    });
}

let observer = null;
let lastQuestionText = "";

function setupObserver() {
    if (observer) return;
    
    observer = new MutationObserver((mutations) => {
        if (!config.apiKey) return;
        
        const qContainer = document.getElementById("questionText") || document.querySelector('[data-testid="question-container-text"]');
        if (!qContainer) {
            lastQuestionText = "";
            return;
        }

        const currentText = getCleanText(qContainer);
        if (currentText && currentText !== lastQuestionText) {
            const optionsGrid = document.querySelector('.options-grid') || document.querySelector('[class*="options"]');
            const optionEls = optionsGrid ? (optionsGrid.querySelectorAll('.option').length > 0 ? optionsGrid.querySelectorAll('.option') : optionsGrid.querySelectorAll('[role="option"]')) : null;
            
            if (optionsGrid && optionEls && optionEls.length > 0) {
                lastQuestionText = currentText;
                handleQuestionRendered(qContainer, optionsGrid, optionEls, currentText);
            }
        }
    });
    
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

function extractKatexOrText(node) {
    let text = '';
    if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent;
    }
    
    if (node.classList && node.classList.contains('katex-html')) {
        return ''; // Skip html representation
    }
    if (node.tagName && node.tagName.toLowerCase() === 'annotation') {
        return ' ' + node.textContent + ' ';
    }

    for (const child of node.childNodes) {
        text += extractKatexOrText(child);
    }
    return text;
}

function getCleanText(element) {
    if (!element) return "";
    let text = extractKatexOrText(element);
    return text.replace(/\s+/g, ' ').trim();
}

async function handleQuestionRendered(qContainer, optionsGrid, optionEls, qText) {
    if (!config.apiKey) return;

    // Extract Options
    const optionsData = Array.from(optionEls).map((el, index) => {
        const textContainer = el.querySelector('#optionText') || el;
        const text = getCleanText(textContainer);
        return { index, text, element: el };
    });

    const promptData = {
        question: qText,
        options: optionsData
    };

    try {
        const cacheKey = qText.replace(/\s+/g, ' ');
        if (!prefetchedAnswers[cacheKey]) {
            const answerText = await callBackgroundAPI(promptData);
            prefetchedAnswers[cacheKey] = answerText; 
        }
    } catch (error) {
        console.error(error);
    }
}

async function handlePillClick(pill) {
    if (!config.apiKey) {
        alert("Wayground AI: Please set your API Key in the extension popup first.");
        return;
    }

    const qContainer = document.getElementById("questionText") || document.querySelector('[data-testid="question-container-text"]');
    if (!qContainer) return;
    const qText = getCleanText(qContainer);

    const optionsGrid = document.querySelector('.options-grid') || document.querySelector('[class*="options"]');
    if (!optionsGrid) return;
    
    const optionEls = Array.from(optionsGrid.querySelectorAll('.option') || optionsGrid.querySelectorAll('[role="option"]'));
    const optionsData = optionEls.map((el, index) => {
        const textContainer = el.querySelector('#optionText') || el;
        const text = getCleanText(textContainer);
        return { index, text, element: el };
    });

    try {
        const cacheKey = qText.replace(/\s+/g, ' ');
        let answerText = prefetchedAnswers[cacheKey];
        
        if (!answerText) {
            const promptData = { question: qText, options: optionsData };
            answerText = await callBackgroundAPI(promptData);
            prefetchedAnswers[cacheKey] = answerText; 
        }

        clickBestMatch(answerText, optionsData);
    } catch (error) {
        console.error(error);
    }
}

function callBackgroundAPI(promptData) {
    let optionsStr = promptData.options.map((o) => `${o.index}. ${o.text}`).join('\n');
    let prompt = `Question: "${promptData.question}"\n\nOptions:\n${optionsStr}\n\nSelect the best option.`;

    return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({
            action: "callShineshop",
            prompt: prompt,
            apiKey: config.apiKey,
            model: config.selectedModel
        }, (response) => {
            if (chrome.runtime.lastError) {
                reject(chrome.runtime.lastError);
            } else if (response.error) {
                reject(new Error(response.error));
            } else {
                resolve(response.text);
            }
        });
    });
}

function clickBestMatch(answerText, optionsData) {
    if (!answerText) return;
    
    let bestMatch = optionsData.find(o => o.text.trim().toLowerCase() === answerText.trim().toLowerCase());
    
    if (!bestMatch) {
        bestMatch = optionsData.find(o => answerText.toLowerCase().includes(o.text.trim().toLowerCase()) || o.text.trim().toLowerCase().includes(answerText.toLowerCase()));
    }
    
    if (!bestMatch) {
        const firstChar = answerText.trim().charAt(0);
        const idx = parseInt(firstChar);
        if (!isNaN(idx) && idx >= 0 && idx < optionsData.length) {
            bestMatch = optionsData[idx];
        }
    }

    if (bestMatch && bestMatch.element) {
        bestMatch.element.click();
    }
}

function updateIndicator(pill, msg, className) {
    let indicator = pill.querySelector('.ai-indicator');
    if (!indicator) {
        indicator = document.createElement('span');
        indicator.className = `ai-indicator ${className}`;
        pill.appendChild(indicator);
    } else {
        indicator.className = `ai-indicator ${className}`;
    }
    indicator.textContent = msg;
    setTimeout(() => {
        if (indicator && indicator.parentNode) {
            indicator.remove();
        }
    }, 3000);
}
