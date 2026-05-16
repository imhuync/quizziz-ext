(function() {
    function findQuestionsArray(obj, depth = 0) {
        if (depth > 5 || !obj || typeof obj !== 'object') return null;
        if (Array.isArray(obj.questions) && obj.questions.length > 0) return obj.questions;
        if (Array.isArray(obj) && obj.length > 0 && (obj[0].structure || obj[0].options || obj[0].type)) return obj;
        
        for (let key in obj) {
            if (obj.hasOwnProperty(key)) {
                if (key === 'questions' && Array.isArray(obj[key]) && obj[key].length > 0) {
                    return obj[key];
                }
                const found = findQuestionsArray(obj[key], depth + 1);
                if (found) return found;
            }
        }
        return null;
    }

    function processData(data) {
        try {
            let parsed = typeof data === 'string' ? JSON.parse(data) : data;
            let questions = findQuestionsArray(parsed);
            if (questions && questions.length > 0) {
                window.postMessage({ type: "WAYGROUND_QUESTIONS", questions: questions }, "*");
            }
        } catch(e) {}
    }

    const originalFetch = window.fetch;
    window.fetch = async function(...args) {
        const response = await originalFetch.apply(this, args);
        try {
            const clone = response.clone();
            clone.text().then(text => processData(text)).catch(e => {});
        } catch (e) {}
        return response;
    };

    const originalXHR = window.XMLHttpRequest;
    function newXHR() {
        const xhr = new originalXHR();
        xhr.addEventListener('load', function() {
            try {
                if (xhr.responseText) {
                    processData(xhr.responseText);
                }
            } catch (e) {}
        });
        return xhr;
    }
    window.XMLHttpRequest = newXHR;

    const originalWebSocket = window.WebSocket;
    window.WebSocket = function(url, protocols) {
        const ws = new originalWebSocket(url, protocols);
        ws.addEventListener('message', function(event) {
            if (typeof event.data === 'string') {
                processData(event.data);
            }
        });
        return ws;
    };
    window.WebSocket.prototype = originalWebSocket.prototype;
})();
