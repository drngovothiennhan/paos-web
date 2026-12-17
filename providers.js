/* Bộ gọi AI BYOK (Bring Your Own Key) cho PAOS Web Lite.
   Khóa API chỉ nằm trên trình duyệt của người dùng và gọi trực tiếp tới nhà cung cấp AI. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PaosProviders = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PRESETS = {
    deepseek: {
      id: 'deepseek',
      ten: 'DeepSeek',
      loai: 'openai',
      baseUrl: 'https://api.deepseek.com/v1',
      defaultModel: 'deepseek-chat',
      models: ['deepseek-chat', 'deepseek-reasoner'],
      needKey: true,
      note: 'Chi phí thấp, hỗ trợ tiếng Việt tốt. Lấy khóa tại platform.deepseek.com.',
    },
    gemini: {
      id: 'gemini',
      ten: 'Google Gemini',
      loai: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      defaultModel: 'gemini-2.5-flash',
      models: ['gemini-2.5-flash', 'gemini-2.5-pro'],
      needKey: true,
      note: 'Có hạn mức miễn phí từ Google AI Studio (aistudio.google.com).',
    },
    openai: {
      id: 'openai',
      ten: 'OpenAI (ChatGPT)',
      loai: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      defaultModel: 'gpt-4o-mini',
      models: ['gpt-4o-mini', 'gpt-4o', 'o4-mini'],
      needKey: true,
      note: 'Lấy khóa tại platform.openai.com.',
    },
    claude: {
      id: 'claude',
      ten: 'Anthropic Claude',
      loai: 'claude',
      baseUrl: 'https://api.anthropic.com/v1',
      defaultModel: 'claude-sonnet-4-20250514',
      models: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-20241022'],
      needKey: true,
      note: 'Gọi trực tiếp từ trình duyệt bằng header CORS chính thức của Anthropic.',
    },
    ollama: {
      id: 'ollama',
      ten: 'Ollama (AI trên máy tính)',
      loai: 'ollama',
      baseUrl: 'http://localhost:11434',
      defaultModel: 'qwen3:1.7b',
      models: ['qwen3:1.7b', 'qwen3:4b', 'gemma3:4b', 'llama3.2:3b'],
      needKey: false,
      note: 'Chạy 100% offline trên PC. Nếu trình duyệt báo CORS, đặt OLLAMA_ORIGINS=* khi chạy Ollama.',
    },
    custom: {
      id: 'custom',
      ten: 'Tùy chỉnh (OpenAI-compatible)',
      loai: 'openai',
      baseUrl: 'https://api.groq.com/openai/v1',
      defaultModel: 'llama-3.3-70b-versatile',
      models: [],
      needKey: true,
      note: 'Dùng được với OpenRouter, Groq, LM Studio, vLLM hoặc proxy riêng của bạn.',
    },
  };

  function stripThink(text) {
    return String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  }

  function buildRequest(cfg) {
    const providerId = (cfg && cfg.provider) || 'deepseek';
    const preset = PRESETS[providerId] || PRESETS.custom;
    const apiKey = String((cfg && cfg.apiKey) || '').trim();
    const model = String((cfg && cfg.model) || preset.defaultModel || '').trim();
    const baseUrl = String((cfg && cfg.baseUrl) || preset.baseUrl || '').replace(/\/+$/, '');
    const systemPrompt = String((cfg && cfg.systemPrompt) || '').trim();
    const messages = Array.isArray(cfg && cfg.messages) ? cfg.messages : [];

    if (preset.needKey && !apiKey) {
      throw new Error('Bạn chưa nhập khóa API cho ' + preset.ten + '.');
    }
    if (!model) {
      throw new Error('Bạn chưa chọn tên mô hình (model) cho ' + preset.ten + '.');
    }
    if (!baseUrl) {
      throw new Error('Thiếu địa chỉ API (Base URL).');
    }

    if (preset.loai === 'gemini') {
      const contents = messages
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(m.content || '') }],
        }));
      const body = { contents };
      if (systemPrompt) {
        body.systemInstruction = { parts: [{ text: systemPrompt }] };
      }
      return {
        url: baseUrl + '/models/' + encodeURIComponent(model) + ':generateContent',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body,
      };
    }

    if (preset.loai === 'claude') {
      const msgs = messages
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
        .map((m) => ({ role: m.role, content: String(m.content || '') }));
      const body = {
        model,
        max_tokens: 2048,
        messages: msgs,
      };
      if (systemPrompt) body.system = systemPrompt;
      return {
        url: baseUrl + '/messages',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body,
      };
    }

    if (preset.loai === 'ollama') {
      const msgs = [];
      if (systemPrompt) msgs.push({ role: 'system', content: systemPrompt });
      for (const m of messages) {
        if (m && (m.role === 'user' || m.role === 'assistant')) {
          msgs.push({ role: m.role, content: String(m.content || '') });
        }
      }
      return {
        url: baseUrl + '/api/chat',
        headers: { 'Content-Type': 'application/json' },
        body: { model, stream: false, messages: msgs },
      };
    }

    // OpenAI-compatible (DeepSeek, OpenAI, Custom)
    const msgs = [];
    if (systemPrompt) msgs.push({ role: 'system', content: systemPrompt });
    for (const m of messages) {
      if (m && (m.role === 'user' || m.role === 'assistant')) {
        msgs.push({ role: m.role, content: String(m.content || '') });
      }
    }
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = 'Bearer ' + apiKey;
    return {
      url: baseUrl + '/chat/completions',
      headers,
      body: { model, messages: msgs, temperature: 0.4 },
    };
  }

  function parseResponse(providerId, data) {
    const preset = PRESETS[providerId] || PRESETS.custom;
    if (!data || typeof data !== 'object') return '';

    if (preset.loai === 'gemini') {
      const parts = ((((data.candidates || [])[0] || {}).content || {}).parts) || [];
      return stripThink(parts.map((p) => p.text || '').join(''));
    }
    if (preset.loai === 'claude') {
      const parts = Array.isArray(data.content) ? data.content : [];
      return stripThink(parts.filter((p) => p.type === 'text').map((p) => p.text || '').join(''));
    }
    if (preset.loai === 'ollama') {
      return stripThink((data.message || {}).content || data.response || '');
    }
    const choice = (data.choices || [])[0] || {};
    return stripThink((choice.message || {}).content || '');
  }

  async function ask(cfg, fetchFn) {
    const req = buildRequest(cfg);
    const fn = fetchFn || fetch;
    const res = await fn(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(req.body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* raw text */ }
    if (!res.ok) {
      const msg = (json && ((json.error && json.error.message) || json.message)) || text.slice(0, 220) || ('Mã lỗi HTTP ' + res.status);
      throw new Error(msg);
    }
    return parseResponse(cfg.provider, json);
  }

  return { PRESETS, stripThink, buildRequest, parseResponse, ask };
});
