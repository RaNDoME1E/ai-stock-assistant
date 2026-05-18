/**
 * AI 智能助手 - 前端应用
 * 支持：智能对话、股票分析、智能选股
 * 后端连接方式：本地 Node.js / Vercel Serverless / 直接调用 westock-data
 */

// ===== 配置 =====
const CONFIG = {
    // API 端点（根据部署方式选择其一）
    // 方式1：本地 OpenClaw 后端（需运行 server.js）
    // apiEndpoint: 'http://localhost:3000/api/chat',
    
    // 方式2：Vercel Serverless（部署后替换）
    // apiEndpoint: 'https://your-app.vercel.app/api/chat',
    
    // 方式3：Kimi API 直连（需配置 API Key）
    // apiEndpoint: 'https://api.moonshot.cn/v1/chat/completions',
    
    // 当前：本地模拟模式（演示用，无后端也能运行基础功能）
    apiEndpoint: null,
    
    // 本地选股数据缓存
    stockCache: null,
};

// ===== 对话历史 =====
let chatHistory = [];
let currentMode = 'chat';
let isWaiting = false;

// ===== 初始化 =====
document.addEventListener('DOMContentLoaded', () => {
    const textarea = document.getElementById('userInput');
    textarea.addEventListener('input', autoResize);
    loadChatHistory();
});

function autoResize(e) {
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px';
}

function handleKeydown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
}

// ===== 发送消息 =====
function sendMessage() {
    const input = document.getElementById('userInput');
    const text = input.value.trim();
    if (!text || isWaiting) return;
    
    addMessage('user', text);
    input.value = '';
    input.style.height = 'auto';
    
    // 保存历史
    chatHistory.push({ role: 'user', content: text });
    
    // 处理消息
    processMessage(text);
}

function sendQuick(text) {
    if (isWaiting) return;
    addMessage('user', text);
    chatHistory.push({ role: 'user', content: text });
    processMessage(text);
}

// ===== 添加消息到界面 =====
function addMessage(role, content, isHTML = false) {
    const messages = document.getElementById('messages');
    const msgDiv = document.createElement('div');
    msgDiv.className = `message ${role}`;
    
    const avatar = role === 'user' ? '●' : '◈';
    const time = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    
    msgDiv.innerHTML = `
        <div class="avatar">${avatar}</div>
        <div class="content">
            <div class="bubble">${isHTML ? content : formatText(content)}</div>
            <span class="time">${time}</span>
        </div>
    `;
    
    messages.appendChild(msgDiv);
    messages.scrollTop = messages.scrollHeight;
    return msgDiv;
}

function addTypingIndicator() {
    const messages = document.getElementById('messages');
    const div = document.createElement('div');
    div.className = 'message bot typing';
    div.id = 'typingIndicator';
    div.innerHTML = `
        <div class="avatar">🤖</div>
        <div class="content">
            <div class="bubble">
                <div class="typing-indicator">
                    <span></span><span></span><span></span>
                </div>
            </div>
        </div>
    `;
    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
}

function removeTypingIndicator() {
    const el = document.getElementById('typingIndicator');
    if (el) el.remove();
}

// ===== 文本格式化 =====
function formatText(text) {
    // 转换换行
    text = text.replace(/\n/g, '<br>');
    // 转换加粗
    text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // 转换代码
    text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
    return text;
}

// ===== 消息处理（核心逻辑） =====
async function processMessage(text) {
    isWaiting = true;
    document.getElementById('sendBtn').disabled = true;
    addTypingIndicator();
    
    try {
        let response;
        
        // 模式1：如果有后端API，直接调用
        if (CONFIG.apiEndpoint) {
            response = await callBackendAPI(text);
        } 
        // 模式2：本地模拟（基于关键词匹配）
        else {
            response = await handleLocal(text);
        }
        
        removeTypingIndicator();
        addMessage('bot', response, true);
        chatHistory.push({ role: 'assistant', content: response });
        
    } catch (err) {
        removeTypingIndicator();
        addMessage('bot', `❌ 出错了：${err.message}`);
    } finally {
        isWaiting = false;
        document.getElementById('sendBtn').disabled = false;
    }
}

// ===== 本地处理（无后端时的模拟回复） =====
async function handleLocal(text) {
    const lower = text.toLowerCase();
    
    // 1. 选股相关
    if (lower.includes('选股') || lower.includes('推荐') || lower.includes('股票')) {
        if (lower.includes('短线') || lower.includes('短')) {
            return generateStockScreen('short');
        } else if (lower.includes('中长线') || lower.includes('长') || lower.includes('中线')) {
            return generateStockScreen('long');
        } else {
            return generateStockScreen('both');
        }
    }
    
    // 2. 大盘分析
    if (lower.includes('大盘') || lower.includes('市场') || lower.includes('指数')) {
        return generateMarketOverview();
    }
    
    // 3. 个股分析
    if (lower.includes('分析') && (lower.includes('600') || lower.includes('300') || lower.includes('000') || lower.includes('002'))) {
        const code = extractStockCode(text);
        if (code) return generateStockAnalysis(code);
    }
    
    // 4. 持仓建议
    if (lower.includes('持仓') || lower.includes('仓位') || lower.includes('买入') || lower.includes('卖出')) {
        return generatePortfolioAdvice();
    }
    
    // 5. 问候/自我介绍
    if (lower.includes('你好') || lower.includes('你是谁') || lower.includes('介绍')) {
        return generateIntro();
    }
    
    // 6. 默认回复
    return generateDefaultReply(text);
}

// ===== 生成选股报告 =====
function generateStockScreen(type) {
    // v2.5 量化模型 — 2026-05-18 选股结果（候选池160只，强势突破策略）
    const shortStocks = [
        { code: 'sz001258', name: '立新能源', price: 10.27, score: 95, reasons: 'MACD金叉, RSI67强势区, 均线多头, KDJ金叉, 主力+1.2亿, 突破布林上轨' },
        { code: 'sz300274', name: '阳光电源', price: 151.04, score: 100, reasons: 'MACD金叉, RSI67强势区, 均线多头, KDJ金叉, 主力+2.0亿, 突破布林上轨' },
        { code: 'sh603322', name: '超讯通信', price: 38.09, score: 85, reasons: 'MACD金叉, RSI70强势区, 均线多头, KDJ金叉, 主力+0.3亿, 布林中轨上方' },
        { code: 'sz300782', name: '卓胜微', price: 130.12, score: 85, reasons: 'MACD金叉, RSI66强势区, 均线多头, KDJ金叉, 主力+0.3亿, 布林中轨上方' },
        { code: 'sz002126', name: '银轮股份', price: 52.00, score: 85, reasons: 'MACD金叉, RSI63强势区, 均线多头, KDJ金叉, 主力+0.5亿, 布林中轨上方' },
    ];
    
    const longStocks = [
        { code: 'sz002906', name: '华阳集团', price: 31.93, score: 55, reasons: 'MACD金叉, RSI64, 均线多头, 布林中上轨, KDJ金叉, 当日流入' },
        { code: 'sz002527', name: '新时达', price: 13.90, score: 55, reasons: 'MACD金叉, RSI64, 均线多头, 布林中上轨, KDJ金叉, 当日流入' },
        { code: 'sh600640', name: '国脉文化', price: 13.82, score: 55, reasons: 'MACD金叉, RSI72, 均线多头, KDJ金叉, 当日流入' },
        { code: 'sh603602', name: '纵横通信', price: 13.67, score: 55, reasons: 'MACD金叉, RSI53中性偏多, 均线多头, 主力持续流入' },
        { code: 'sz002920', name: '德赛西威', price: 104.19, score: 55, reasons: 'MACD金叉, RSI45合理, 均线多头, 布林中下轨(估值合理), KDJ金叉' },
    ];
    
    let html = '<p><strong>📊 基于 2026-05-18 收盘数据 · 模型 v2.5</strong></p>';
    html += '<p style="font-size:12px;color:#94a3b8;">候选池160只 | 有效数据104只 | 策略: 短线强势突破 / 中长线趋势+基本面</p>';
    
    if (type === 'short' || type === 'both') {
        html += '<p><strong>短线推荐（1-5天）— 动量+突破+资金</strong></p>';
        html += '<table><tr><th>#</th><th>代码</th><th>名称</th><th>价格</th><th>评分</th><th>核心逻辑</th></tr>';
        shortStocks.forEach((s, i) => {
            html += `<tr><td>${i+1}</td><td>${s.code}</td><td>${s.name}</td><td>${s.price}元</td><td>+${s.score}</td><td>${s.reasons}</td></tr>`;
        });
        html += '</table>';
    }
    
    if (type === 'long' || type === 'both') {
        if (type === 'both') html += '<br>';
        html += '<p><strong>中长线推荐（1-3个月）— 趋势+估值+持续资金</strong></p>';
        html += '<table><tr><th>#</th><th>代码</th><th>名称</th><th>价格</th><th>评分</th><th>核心逻辑</th></tr>';
        longStocks.forEach((s, i) => {
            html += `<tr><td>${i+1}</td><td>${s.code}</td><td>${s.name}</td><td>${s.price}元</td><td>+${s.score}</td><td>${s.reasons}</td></tr>`;
        });
        html += '</table>';
    }
    
    html += '<p style="margin-top:12px;font-size:12px;color:#94a3b8;">⚠️ 免责声明：仅供学习研究，不构成投资建议。股市有风险，投资需谨慎。</p>';
    return html;
}

// ===== 生成大盘概览 =====
function generateMarketOverview() {
    return `
        <p><strong>📈 2026-05-18 大盘概览</strong></p>
        <table>
            <tr><th>指数</th><th>收盘</th><th>涨跌</th><th>成交额</th><th>判断</th></tr>
            <tr><td>上证综指</td><td>4126.35</td><td style="color:#22c55e">+0.85%</td><td>0.87万亿</td><td>大盘收红</td></tr>
            <tr><td>深证成指</td><td>15513.13</td><td style="color:#22c55e">+1.99%</td><td>1.05万亿</td><td>强势反弹</td></tr>
            <tr><td>沪深300</td><td>4826.19</td><td style="color:#22c55e">+0.45%</td><td>0.49万亿</td><td>权重稳健</td></tr>
        </table>
        <p><strong>市场情绪：</strong>指数普涨，深成指涨近2%。<strong style="color:#22c55e">元件</strong>、<strong style="color:#22c55e">半导体</strong>、<strong style="color:#22c55e">自动化设备</strong>资金流入居前。</p>
        <p>热点板块：元件(元件板块主力+30.7亿)、半导体(+21.4亿)、自动化设备(+16.3亿)</p>
        <p style="font-size:12px;color:#94a3b8;">数据来源：westock-data · 模型 v2.5</p>
    `;
}

// ===== 生成个股分析 =====
function generateStockAnalysis(code) {
    const stockData = {
        'sz300274': { name: '阳光电源', price: 151.04, rsi: 66.62, macd: 1.21, fund: 2.21, advice: 'MACD金叉+均线多头+KDJ金叉，主力+2.2亿强势突破，短线可追但注意追高风险' },
        'sz300782': { name: '卓胜微', price: 130.12, rsi: 66.16, macd: 2.17, fund: 0.31, advice: 'MACD金叉+均线多头+KDJ金叉，主力流入，趋势健康' },
        'sz002126': { name: '银轮股份', price: 52.00, rsi: 63.37, macd: 1.41, fund: 0.52, advice: 'MACD金叉+均线多头+KDJ金叉，主力+0.5亿，短线强势' },
        'sz002527': { name: '新时达', price: 13.90, rsi: 64.35, macd: 0.78, fund: 0.10, advice: 'MACD金叉+均线多头+KDJ金叉，低价+强势区，短线可关注' },
        'sh600519': { name: '贵州茅台', price: 1325.02, rsi: 12.43, macd: -26.36, fund: -4.99, advice: 'RSI12.43极度超卖但MACD死叉+主力流出，底未确认，不抄底' },
        'sz000858': { name: '五粮液', price: 85.39, rsi: 2.93, macd: -4.02, fund: -3.04, advice: 'RSI2.93极端超卖+MACD死叉+主力流出，弱势，观望' },
        'sz002594': { name: '比亚迪', price: 94.66, rsi: 18.34, macd: -1.19, fund: -4.72, advice: 'RSI18.34严重超卖+主力流出，不补仓' },
        'sh600036': { name: '招商银行', price: 37.46, rsi: 10.92, macd: -0.48, fund: -1.96, advice: 'RSI10.92极度超卖+主力流出，弱势' },
        'sz300124': { name: '汇川技术', price: 77.35, rsi: 67.47, macd: 2.42, fund: -0.42, advice: 'MACD金叉+RSI67强势区但主力流出，有量价背离风险，持有设止盈' },
    };
    
    const data = stockData[code];
    if (!data) {
        return `<p>暂无 ${code} 的详细分析数据。</p><p>你可以问"选股"来获取最新推荐，或提供具体持仓让我分析。</p>`;
    }
    
    return `
        <p><strong>📊 ${data.name} (${code})</strong> · 2026-05-18</p>
        <table>
            <tr><td>最新价</td><td><strong>${data.price}元</strong></td></tr>
            <tr><td>RSI(6)</td><td>${data.rsi}</td></tr>
            <tr><td>MACD</td><td>${data.macd}</td></tr>
            <tr><td>主力净流入</td><td>${data.fund > 0 ? '+' : ''}${data.fund}亿</td></tr>
        </table>
        <p style="margin-top:12px"><strong>建议：</strong>${data.advice}</p>
        <p style="font-size:12px;color:#94a3b8;">模型 v2.5 · 数据源 westock-data</p>
    `;
}

// ===== 生成持仓建议 =====
function generatePortfolioAdvice() {
    return `
        <p><strong>💼 持仓调仓建议（2026-05-18）</strong></p>
        <p><strong>你的持仓今天表现：</strong></p>
        <ul>
            <li>阳光电源 151.04（-1.25%）— 大盘涨它跌，但RSI66+MACD金叉+主力+2.2亿，<strong>短线强势，持有</strong></li>
            <li>汇川技术 77.35（+0.04%）— 平收，RSI67+MACD金叉但主力流出，<strong>设止盈</strong></li>
            <li>中芯国际 117.89（-0.95%）— RSI47+MACD死叉，<strong>观望</strong></li>
            <li>比亚迪 94.66（-1.70%）— RSI18超卖+主力流出，<strong>不补仓</strong></li>
            <li>茅台 1325.02（-0.60%）— RSI12极端超卖+MACD死叉，<strong>底未确认</strong></li>
            <li>五粮液 85.39（-1.70%）— RSI2.93极端超卖+主力流出，<strong>弱势</strong></li>
            <li>招行 37.46（-0.50%）— RSI10.92极度超卖，<strong>观望</strong></li>
        </ul>
        <p><strong>今天该关注（非建议买入）：</strong></p>
        <ul>
            <li><strong>立新能源 sz001258</strong>（10.27元）— 评分+95，MACD金叉+均线多头+突破上轨+主力+1.2亿</li>
            <li><strong>银轮股份 sz002126</strong>（52.00元）— 评分+85，均线多头排列+KDJ金叉</li>
        </ul>
        <p><strong>风险提示：</strong>短线突破布林上轨的股票（阳光电源、立新能源）存在追高风险，下一版模型将增加追高惩罚。</p>
        <p style="font-size:12px;color:#94a3b8;">模型 v2.5 · 候选池160只 · 强势突破策略</p>
    `;
}

// ===== 生成自我介绍 =====
function generateIntro() {
    return `
        <p><strong>你好！我是你的 AI 智能助手 🤖</strong></p>
        <p>目前我专注于 <strong>股票分析与选股</strong>，基于 westock-data 实时数据源，0-API Token 依赖，开箱即用。</p>
        <p><strong>当前模型版本：v2.5（量化迭代模型）</strong></p>
        <p><strong>模型能力：</strong></p>
        <ul>
            <li>📊 查询实时行情、技术指标（MACD/RSI/布林带/KDJ/均线）、资金流向</li>
            <li>🔍 智能选股：短线（1-5天）强势突破策略 + 中长线（1-3个月）趋势+基本面策略</li>
            <li>📈 大盘概览与市场情绪判断</li>
            <li>💡 持仓分析与调仓建议</li>
            <li>📰 每日收盘自动生成报告</li>
        </ul>
        <p><strong>v2.5 改进：</strong>候选池扩展至160只 · 引入均线多头排列评分 · KDJ金叉信号 · 历史失败惩罚机制 · 强势突破策略（弃用RSI超卖抄底）</p>
        <p><strong>试试这些指令：</strong></p>
        <ul>
            <li>"推荐短线股" / "推荐中长线股"</li>
            <li>"分析 sz300274"</li>
            <li>"分析大盘"</li>
            <li>"我的持仓建议"</li>
        </ul>
        <p>我是基于 <strong>kimi-coding/k2p5</strong> 模型运行，数据来自腾讯自选股（westock-data）和新浪财经。</p>
        <p style="font-size:12px;color:#94a3b8;">网站已适配国内代理，零外部 CDN 依赖</p>
    `;
}

// ===== 默认回复 =====
function generateDefaultReply(text) {
    return `
        <p>收到你的问题：<strong>${text}</strong></p>
        <p>目前我支持以下功能（模型 v2.5）：</p>
        <ul>
            <li>📊 <strong>选股</strong> — 输入"推荐短线股"或"推荐中长线股"</li>
            <li>📈 <strong>大盘</strong> — 输入"分析大盘"或"今天市场怎么样"</li>
            <li>🔍 <strong>个股</strong> — 输入"分析 sz300274"（带股票代码）</li>
            <li>💼 <strong>持仓</strong> — 输入"分析我的持仓"或"持仓建议"</li>
        </ul>
        <p style="font-size:12px;color:#94a3b8;">当前运行模式：本地模拟（无后端API）· 数据基于 2026-05-18 收盘</p>
    `;
}

// ===== 工具函数 =====
function extractStockCode(text) {
    const match = text.match(/(sh|sz|bj)[0-9]{6}/i);
    return match ? match[0].toLowerCase() : null;
}

// ===== 后端 API 调用 =====
async function callBackendAPI(text) {
    const response = await fetch(CONFIG.apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            messages: chatHistory,
            model: 'kimi-coding/k2p5',
            temperature: 0.7,
        }),
    });
    
    if (!response.ok) throw new Error('API 请求失败');
    const data = await response.json();
    return data.choices?.[0]?.message?.content || data.reply || '无响应';
}

// ===== 界面操作 =====
function startNewChat() {
    chatHistory = [];
    document.getElementById('messages').innerHTML = '';
    addMessage('bot', generateIntro(), true);
    saveChatHistory();
}

function clearChat() {
    if (confirm('确定要清空当前对话吗？')) {
        chatHistory = [];
        document.getElementById('messages').innerHTML = '';
        addMessage('bot', generateIntro(), true);
        saveChatHistory();
    }
}

function exportChat() {
    const blob = new Blob([JSON.stringify(chatHistory, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chat-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

function switchMode(mode) {
    currentMode = mode;
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    event.currentTarget.classList.add('active');
    
    if (mode === 'stock') {
        document.getElementById('stockPanel').classList.add('active');
    } else if (mode === 'screen') {
        document.getElementById('screenPanel').classList.add('active');
    }
}

function closePanel() {
    document.querySelectorAll('.panel-overlay').forEach(el => el.classList.remove('active'));
    // 恢复导航状态
    document.querySelectorAll('.nav-item').forEach((el, i) => {
        el.classList.toggle('active', i === 0);
    });
}

function toggleSidebar() {
    document.querySelector('.sidebar').classList.toggle('open');
}

// ===== 股票面板操作 =====
function analyzeStock() {
    const code = document.getElementById('stockCode').value.trim();
    if (!code) return;
    
    const resultDiv = document.getElementById('stockResult');
    resultDiv.innerHTML = '<div class="loading"><div class="spinner"></div>正在分析...</div>';
    
    // 模拟分析（实际应调用后端API）
    setTimeout(() => {
        resultDiv.innerHTML = generateStockAnalysis(code.toLowerCase());
    }, 800);
}

function runScreen() {
    const type = document.querySelector('input[name="screenType"]:checked').value;
    const resultDiv = document.getElementById('screenResult');
    resultDiv.innerHTML = '<div class="loading"><div class="spinner"></div>正在选股...</div>';
    
    setTimeout(() => {
        resultDiv.innerHTML = generateStockScreen(type);
    }, 1000);
}

// ===== 本地存储 =====
function saveChatHistory() {
    localStorage.setItem('ai_chat_history', JSON.stringify(chatHistory));
}

function loadChatHistory() {
    try {
        const saved = localStorage.getItem('ai_chat_history');
        if (saved) {
            chatHistory = JSON.parse(saved);
            // 不自动加载历史消息到界面，保持清爽
        }
    } catch (e) {
        console.error('加载历史失败', e);
    }
}

// ===== 暴露全局函数 =====
window.sendMessage = sendMessage;
window.sendQuick = sendQuick;
window.handleKeydown = handleKeydown;
window.startNewChat = startNewChat;
window.clearChat = clearChat;
window.exportChat = exportChat;
window.switchMode = switchMode;
window.closePanel = closePanel;
window.toggleSidebar = toggleSidebar;
window.analyzeStock = analyzeStock;
window.runScreen = runScreen;
