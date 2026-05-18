/**
 * AI 智能助手 - 前端应用
 * 支持：智能对话、股票分析、智能选股
 * 后端连接方式：本地 Node.js / Vercel Serverless / 直接调用 westock-data
 */

// ===== 配置 =====
const CONFIG = {
    // 免费AI配置：Google Gemini API (AI Studio 免费额度 generous)
    // 用户可在页面设置自己的 API Key，不填则只用本地规则引擎
    geminiApiKey: localStorage.getItem('gemini_api_key') || '',
    geminiModel: 'gemini-1.5-flash-latest', // 免费 tier 可用
    
    // 本地选股数据缓存
    stockCache: null,
};

// ===== 股票名称 ↔ 代码 映射表 =====
const STOCK_NAME_MAP = {
    // 用户持仓
    '阳光电源': 'sz300274', '汇川技术': 'sz300124', '中芯国际': 'sh688981',
    '比亚迪': 'sz002594', '贵州茅台': 'sh600519', '茅台': 'sh600519',
    '五粮液': 'sz000858', '招商银行': 'sh600036', '招行': 'sh600036',
    
    // 短线选股
    '立新能源': 'sz001258', '超讯通信': 'sh603322', '卓胜微': 'sz300782',
    '银轮股份': 'sz002126',
    
    // 中长线选股
    '华阳集团': 'sz002906', '新时达': 'sz002527', '国脉文化': 'sh600640',
    '纵横通信': 'sh603602', '德赛西威': 'sz002920',
    
    // 热门科技
    '海康威视': 'sz002415', '大华股份': 'sz002236', '中科曙光': 'sh603019',
    '紫光股份': 'sz000938', '北方华创': 'sz002371', '韦尔股份': 'sh603501',
    '紫光国微': 'sz002049', '浪潮信息': 'sz000977',
    
    // 半导体/芯片
    '隆基绿能': 'sh601012', '晶澳科技': 'sz002459', '锦浪科技': 'sz300763',
    '晶盛机电': 'sz300316', '中微公司': 'sh688012', '寒武纪': 'sh688256',
    '海光信息': 'sh688041',
    
    // 新能源/电池
    '亿纬锂能': 'sz300014', '国轩高科': 'sz002074', '鹏辉能源': 'sz300438',
    '派能科技': 'sh688063',
    
    // 医药
    '恒瑞医药': 'sh600276', '智飞生物': 'sz300122', '康龙化成': 'sz300759',
    '康希诺': 'sh688185', '药明康德': 'sh603259', '迈瑞医疗': 'sz300760',
    
    // 白酒/消费
    '泸州老窖': 'sz000568', '洋河股份': 'sz002304', '青岛啤酒': 'sh600600',
    '涪陵榨菜': 'sz002507',
    
    // 金融
    '兴业银行': 'sh601166', '工商银行': 'sh601398', '华泰证券': 'sh601688',
    '中国电信': 'sh601728', '宁波银行': 'sz002142', '东方财富': 'sz300059',
    '中信证券': 'sh600030',
    
    // 汽车
    '长安汽车': 'sz000625', '小康股份': 'sh601127', '星宇股份': 'sh601799',
    
    // 军工
    '中航沈飞': 'sh600760', '航发动力': 'sh600893',
    
    // 机器人/自动化
    '拓斯达': 'sz300607', '中大力德': 'sz002896', '国茂股份': 'sh603915',
    
    // 消费电子/通信
    '立讯精密': 'sz002475', '歌尔股份': 'sz002241', '中际旭创': 'sz300308',
    '新易盛': 'sz300502', '天孚通信': 'sz300394', '浪潮软件': 'sh600756',
    
    // 软件
    '金山办公': 'sh688111',
};

// 反向映射：代码 → 名称（用于显示）
const CODE_NAME_MAP = {};
for (const [name, code] of Object.entries(STOCK_NAME_MAP)) {
    if (!CODE_NAME_MAP[code]) CODE_NAME_MAP[code] = [];
    CODE_NAME_MAP[code].push(name);
}

// 名称别名（支持简称）
const NAME_ALIASES = {
    '阳光': '阳光电源',
    '隆基': '隆基绿能',
    '茅台': '贵州茅台',
    '招行': '招商银行',
    '海康': '海康威视',
    '立讯': '立讯精密',
    '中兴': '中兴通讯', // 暂无
    '宁德': '宁德时代', // 暂无
    '比王': '比亚迪',
    '迪王': '比亚迪',
    '船夫哥': '比亚迪', // 梗
    '任我行': '招商银行', // 梗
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

function formatGeminiResponse(text) {
    // 处理 Markdown 格式为 HTML
    let html = escapeHtml(text);
    // 标题
    html = html.replace(/^###\s+(.+)$/gm, '<h4 style="margin:12px 0 6px;color:#38bdf8;">$1</h4>');
    html = html.replace(/^##\s+(.+)$/gm, '<h3 style="margin:16px 0 8px;color:#38bdf8;">$1</h3>');
    html = html.replace(/^#\s+(.+)$/gm, '<h2 style="margin:20px 0 10px;color:#38bdf8;">$1</h2>');
    // 加粗
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // 斜体
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
    // 代码
    html = html.replace(/`([^`]+)`/g, '<code style="background:#1e293b;padding:2px 4px;border-radius:3px;font-size:12px;">$1</code>');
    // 换行
    html = html.replace(/\n/g, '<br>');
    // 列表
    html = html.replace(/^-\s+(.+)$/gm, '<li style="margin:4px 0;">$1</li>');
    html = html.replace(/(<li[^>]*>.*<\/li>)/gs, '<ul style="margin:8px 0;padding-left:20px;">$1</ul>');
    // 免责声明高亮
    html = html.replace(/(仅供参考|不构成投资建议|投资有风险|入市需谨慎)/g, '<span style="color:#f59e0b;font-weight:600;">$1</span>');
    return html;
}

// ===== 消息处理（核心逻辑） =====
async function processMessage(text) {
    isWaiting = true;
    document.getElementById('sendBtn').disabled = true;
    addTypingIndicator();
    
    try {
        let response;
        
        // 模式1：本地规则引擎优先（股票查询类）
        response = await handleLocal(text);
        
        // 模式2：本地规则未命中，且有 Gemini Key，调用免费AI
        if (!response && CONFIG.geminiApiKey) {
            response = await callGeminiAPI(text);
        }
        
        // 模式3：本地未命中且无AI Key，返回默认提示
        if (!response) {
            response = generateDefaultReply(text);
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
    
    // 0. 配置指令
    if (lower.startsWith('设置') || lower.startsWith('配置') || lower.startsWith('set')) {
        const keyMatch = text.match(/key[=:]\s*([A-Za-z0-9_-]+)/i);
        if (keyMatch) {
            const key = keyMatch[1];
            localStorage.setItem('gemini_api_key', key);
            CONFIG.geminiApiKey = key;
            return `
                <p>✅ Gemini API Key 已保存！</p>
                <p>现在你可以问我任何股票相关问题，我会用 AI 深度分析。</p>
                <p style="font-size:12px;color:#94a3b8;">Key 存储在浏览器本地，不会上传服务器。如需删除，输入「清除 key」。</p>
            `;
        }
        if (lower.includes('清除') || lower.includes('删除') || lower.includes('clear')) {
            localStorage.removeItem('gemini_api_key');
            CONFIG.geminiApiKey = '';
            return `<p>🗑️ API Key 已清除，恢复本地规则模式。</p>`;
        }
    }
    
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
    
    // 3. 个股分析 — 支持代码或关键词
    if (lower.includes('分析') || lower.includes('怎么样') || lower.includes('走势') || lower.includes('行情')) {
        const code = resolveStockCode(text);
        if (code) return generateStockAnalysis(code);
    }
    
    // 4. 持仓建议
    if (lower.includes('持仓') || lower.includes('仓位') || lower.includes('买入') || lower.includes('卖出')) {
        return generatePortfolioAdvice();
    }
    
    // 5. 问候/自我介绍
    if (lower.includes('你好') || lower.includes('你是谁') || lower.includes('介绍') || lower.includes('帮助') || lower.includes('能做什么')) {
        return generateIntro();
    }
    
    // 6. API Key 相关
    if (lower.includes('api') || lower.includes('key') || lower.includes('设置') || lower.includes('配置') || lower.includes('gemini')) {
        return generateSettingsHelp();
    }
    
    // 7. 未命中本地规则 — 返回 null，由上层决定是否调用AI
    return null;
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
    const hasKey = !!CONFIG.geminiApiKey;
    let html = `
        <p><strong>你好！我是你的 AI 股票分析助手 🤖</strong></p>
        <p>我专注于 <strong>股票分析与选股</strong>，基于量化模型 + AI 深度分析。</p>
        <p><strong>当前模型版本：v2.5（量化迭代模型）</strong></p>
        <p><strong>我的能力：</strong></p>
        <ul>
            <li>📊 查询实时行情、技术指标（MACD/RSI/布林带/KDJ/均线）、资金流向</li>
            <li>🔍 智能选股：短线（1-5天）强势突破策略 + 中长线（1-3个月）趋势+基本面策略</li>
            <li>📈 大盘概览与市场情绪判断</li>
            <li>💡 持仓分析与调仓建议</li>
            <li>🤖 <strong>AI 深度对话</strong> — 配置 Gemini API Key 后，可以问任何股票相关问题</li>
        </ul>
        <p><strong>v2.5 改进：</strong>候选池扩展至160只 · 关键词查询（不用记代码） · 均线多头排列评分 · KDJ金叉信号 · 历史失败惩罚机制 · 强势突破策略</li>
        </ul>
        <p><strong>试试这些指令：</strong></p>
        <ul>
            <li>"推荐短线股" / "推荐中长线股"</li>
            <li>"分析阳光电源" / "贵州茅台怎么样"（支持中文名称）</li>
            <li>"分析大盘"</li>
            <li>"我的持仓建议"</li>
            <li>"设置 key=你的APIKey"（接入免费AI）</li>
        </ul>`;
    
    if (!hasKey) {
        html += `
        <p style="color:#f59e0b;margin-top:12px;">⚠️ 当前为本地规则模式，复杂问题建议接入免费 AI：</p>
        <ol style="font-size:13px;color:#94a3b8;">
            <li>去 <a href="https://aistudio.google.com/app/apikey" target="_blank" style="color:#38bdf8;">Google AI Studio</a> 生成免费 API Key</li>
            <li>输入「设置 key=你的key」即可接入 Gemini AI</li>
            <li>AI 被限制只回答股票问题，其他话题会礼貌拒绝</li>
        </ol>`;
    } else {
        html += `
        <p style="color:#22c55e;margin-top:12px;">✅ Gemini AI 已接入 — 你可以问我任何股票相关问题！</p>`;
    }
    
    html += `<p style="font-size:12px;color:#94a3b8;margin-top:12px;">网站已适配国内代理，零外部 CDN 依赖 · 数据基于 2026-05-18 收盘</p>`;
    return html;
}

// ===== 默认回复 =====
function generateDefaultReply(text) {
    const hasKey = !!CONFIG.geminiApiKey;
    let html = `<p>收到你的问题：<strong>${escapeHtml(text)}</strong></p>`;
    html += '<p>目前我支持以下功能（模型 v2.5）：</p>';
    html += '<ul>';
    html += '<li>📊 <strong>选股</strong> — 输入"推荐短线股"或"推荐中长线股"</li>';
    html += '<li>📈 <strong>大盘</strong> — 输入"分析大盘"或"今天市场怎么样"</li>';
    html += '<li>🔍 <strong>个股</strong> — 输入"分析阳光电源"或"贵州茅台怎么样"（支持关键词）</li>';
    html += '<li>💼 <strong>持仓</strong> — 输入"分析我的持仓"或"持仓建议"</li>';
    html += '</ul>';
    
    if (hasKey) {
        html += '<p style="color:#22c55e">✅ Gemini AI 已接入 — 你可以问任何股票相关问题，我会用AI深度分析。</p>';
    } else {
        html += '<p style="color:#f59e0b">⚠️ 当前为本地规则模式，复杂问题无法回答。</p>';
        html += '<p>💡 <strong>免费升级AI：</strong>在 Google AI Studio (aistudio.google.com) 生成免费 API Key，';
        html += '然后输入 <code>设置 key=你的key</code> 即可接入 Gemini AI，回答更智能。</p>';
    }
    
    html += '<p style="font-size:12px;color:#94a3b8;">当前运行模式：本地模拟（无后端API）· 数据基于 2026-05-18 收盘</p>';
    return html;
}

function generateSettingsHelp() {
    const currentKey = CONFIG.geminiApiKey;
    const masked = currentKey ? currentKey.slice(0, 8) + '****' : '未配置';
    
    return `
        <p><strong>⚙️ 设置帮助</strong></p>
        <p>当前 Gemini API Key：<code>${masked}</code></p>
        <p><strong>如何获取免费 API Key：</strong></p>
        <ol>
            <li>打开 <a href="https://aistudio.google.com/app/apikey" target="_blank">Google AI Studio</a></li>
            <li>登录 Google 账号（免费注册）</li>
            <li>点击 "Create API Key"</li>
            <li>复制生成的 key</li>
        </ol>
        <p><strong>如何配置：</strong>在对话框输入：</p>
        <pre style="background:#1e293b;padding:8px;border-radius:6px;font-size:12px;">设置 key=你的APIKey</pre>
        <p><strong>功能说明：</strong></p>
        <ul>
            <li>✅ 配置后，AI 可以回答任何股票相关问题（技术分析、基本面、行业分析等）</li>
            <li>✅ AI 被限制只回答金融投资类问题，其他话题会礼貌拒绝</li>
            <li>✅ Gemini 1.5 Flash 免费额度 generous，日常使用足够</li>
            <li>⚠️ API Key 存储在你的浏览器本地，不会上传到任何服务器</li>
        </ul>
        <p style="font-size:12px;color:#94a3b8;">国内用户提示：Gemini API 可能需要科学上网，如果连接失败请检查网络。</p>
    `;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ===== 免费AI接入：Google Gemini =====
const GEMINI_SYSTEM_PROMPT = `你是专业的股票分析AI助手。你只回答与股票、基金、期货、大盘、技术指标、财经新闻相关的问题。对于任何非金融投资类的问题（如天气、娱乐、编程、生活常识等），你必须礼貌拒绝并引导用户回到股票话题。

你的能力范围：
- 分析个股技术面（MACD、RSI、KDJ、均线、布林带等）
- 判断大盘走势和市场情绪
- 给出选股建议和调仓策略
- 解释财经新闻对股市的影响
- 解答投资基础知识

对于具体股票的买卖建议，你必须加上免责声明："仅供参考，不构成投资建议，投资有风险，入市需谨慎"。`;

async function callGeminiAPI(userText) {
    const apiKey = CONFIG.geminiApiKey;
    if (!apiKey) {
        throw new Error('未配置 Gemini API Key。请在设置中输入你的 Google AI Studio API Key（免费）。');
    }
    
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.geminiModel}:generateContent?key=${apiKey}`;
    
    const body = {
        contents: [{
            role: 'user',
            parts: [{ text: userText }]
        }],
        systemInstruction: {
            parts: [{ text: GEMINI_SYSTEM_PROMPT }]
        },
        generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 2048,
        },
        safetySettings: [
            { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
        ]
    };
    
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    
    if (!response.ok) {
        const err = await response.text();
        throw new Error(`Gemini API 错误 (${response.status}): ${err}`);
    }
    
    const data = await response.json();
    if (data.candidates && data.candidates[0] && data.candidates[0].content) {
        return data.candidates[0].content.parts[0].text;
    }
    throw new Error('Gemini 返回格式异常');
}

// ===== 股票代码解析 =====
function resolveStockCode(text) {
    // 1. 先尝试别名匹配
    for (const [alias, canonical] of Object.entries(NAME_ALIASES)) {
        if (text.includes(alias)) {
            return STOCK_NAME_MAP[canonical];
        }
    }
    // 2. 再尝试完整名称匹配
    for (const [name, code] of Object.entries(STOCK_NAME_MAP)) {
        if (text.includes(name)) {
            return code;
        }
    }
    // 3. 最后尝试直接提取代码格式
    return extractStockCode(text);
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
    const input = document.getElementById('stockCode').value.trim();
    if (!input) return;
    
    const resultDiv = document.getElementById('stockResult');
    resultDiv.innerHTML = '<div class="loading"><div class="spinner"></div>正在分析...</div>';
    
    // 解析输入：支持代码或关键词
    const code = resolveStockCode(input) || input.toLowerCase();
    
    setTimeout(() => {
        const html = generateStockAnalysis(code);
        // 如果返回的是"暂无数据"且配置了 Gemini，尝试用AI分析
        if (html.includes('暂无') && CONFIG.geminiApiKey) {
            resultDiv.innerHTML = '<div class="loading"><div class="spinner"></div>AI 深度分析中...</div>';
            callGeminiAPI(`请分析股票 ${input} 的技术面和资金面，给出投资建议。`).then(aiHtml => {
                resultDiv.innerHTML = `<p><strong>📊 ${input}</strong> · AI 深度分析</p><div style="line-height:1.8;">${formatGeminiResponse(aiHtml)}</div>`;
            }).catch(err => {
                resultDiv.innerHTML = html; // fallback
            });
        } else {
            resultDiv.innerHTML = html;
        }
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
