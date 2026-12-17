const { createHmac, randomUUID } = require('node:crypto');
const { BlockList } = require('node:net');

const telegramNetworks = new BlockList();
telegramNetworks.addSubnet('149.154.160.0', 20);
telegramNetworks.addSubnet('91.108.4.0', 22);

async function recordStart(message, source, token, claim, release = false) {
    const body = JSON.stringify({
        claim, release, messageId: message.message_id,
        telegram_id: message.from.id,
        username: message.from.username || null,
        first_name: message.from.first_name || null,
        started_at: new Date(message.date * 1000).toISOString(),
        source: source || 'direct',
    });
    const timestamp = String(Date.now());
    const signature = createHmac('sha256', token).update('bot-start:' + timestamp + ':' + body).digest('hex');
    const response = await fetch('https://mekxxekswaunqhfkyosc.supabase.co/functions/v1/bot-start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-start-time': timestamp, 'x-start-signature': signature },
        body,
        signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error('Start tracking failed: ' + response.status);
    if (response.status === 201) return 'welcome';
    if (response.status === 200 && (await response.json()).removeCommand === true) return 'delete';
    return 'ignore';
}

module.exports = async (req, res) => {
    const token = process.env.BOT_TOKEN;

    const welcomeVersion = '20261217.4';

    if (!token) {
        console.error('BOT_TOKEN is not defined in environment variables');
        return res.status(500).send('Config Error');
    }

    const baseUrl = `https://api.telegram.org/bot${token}`;

    if (req.method === 'POST') {
        try {
            const { message } = req.body;

            const start = message?.text?.match(/^\/start(?:@My_NumerologistBot)?(?: ([A-Za-z0-9_-]{1,64}))?$/i);
            if (start && message.chat?.type === 'private' && message.from?.id === message.chat.id) {
                const ip = req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'];
                if (!ip || !telegramNetworks.check(ip)) return res.status(403).send('Forbidden');
                const claim = randomUUID();
                const action = await recordStart(message, start[1], token, claim);
                const chatId = message.chat.id;
                if (action === 'delete') {
                    const deleted = await fetch(`${baseUrl}/deleteMessage`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ chat_id: chatId, message_id: message.message_id }),
                        signal: AbortSignal.timeout(3500),
                    });
                    if (deleted.status === 429 || deleted.status >= 500) {
                        return res.status(503).send('Retry later');
                    }
                    if (!deleted.ok) console.warn('Repeat start deletion failed:', deleted.status);
                }
                if (action !== 'welcome') return res.status(200).send('OK');
                const text = "✨ Добро пожаловать в ваше Личное Пространство.\n\nЯ помогу вам расшифровать коды вашей даты рождения и создать территорию для глубокого анализа вашей личности. Без лишних глаз, только вы и ваша Матрица.\n\nГотовы начать? Нажмите «Личное пространство ✨🔮» ниже. 👇";

                const response = await fetch(`${baseUrl}/sendMessage`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        chat_id: chatId,
                        text: text,
                        reply_markup: {
                            inline_keyboard: [[
                                {
                                    text: "Личное пространство ✨🔮",
                                    web_app: { url: "https://tma.viktoriibarybina.com/" }
                                }
                            ]]
                        }
                    })
                });

                const result = await response.json();
                if (!response.ok || !result.ok) {
                    // Only release a claim when Telegram explicitly rejected delivery.
                    if (result.ok === false) await recordStart(message, start[1], token, claim, true);
                    console.error('Telegram welcome delivery failed:', result.error_code);
                    return res.status(502).send('Delivery Error');
                }
            }

            return res.status(200).send('OK');
        } catch (error) {
            console.error('Bot request failed');
            return res.status(500).send('Internal Error');
        }
    } else {
        return res.status(200).send(`Bot is running. Welcome version: ${welcomeVersion}`);
    }
};
