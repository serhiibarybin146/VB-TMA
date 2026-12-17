const { createHmac } = require('node:crypto');
const { BlockList } = require('node:net');

const telegramNetworks = new BlockList();
telegramNetworks.addSubnet('149.154.160.0', 20);
telegramNetworks.addSubnet('91.108.4.0', 22);

async function recordStart(message, source, token) {
    const body = JSON.stringify({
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
    if (!response.ok) console.error('Start tracking failed', response.status);
}

module.exports = async (req, res) => {
    const token = process.env.BOT_TOKEN;

    const welcomeVersion = '20261217.1';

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
                const tracking = ip && telegramNetworks.check(ip)
                    ? recordStart(message, start[1], token).catch(() => console.error('Start tracking unavailable'))
                    : Promise.resolve();
                const chatId = message.chat.id;
                const text = '<b>Мой личный Нумеролог</b>\nЛичное пространство от Виктории Барыбиной ✨\n\nВаша матрица, прогнозы и персональные разборы — в одном месте.\n\nНачните с <b>основной матрицы</b>: откройте приложение и введите дату рождения.\n\nВаши сохранённые расчёты и приобретённые продукты будут доступны здесь при следующих входах.';

                const response = await fetch(`${baseUrl}/sendMessage`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        chat_id: chatId,
                        text: text,
                        parse_mode: 'HTML',
                        reply_markup: {
                            inline_keyboard: [[
                                {
                                    text: "Открыть личное пространство →",
                                    web_app: { url: "https://tma.viktoriibarybina.com/" }
                                }
                            ]]
                        }
                    })
                });

                const result = await response.json();
                await tracking;
                if (!response.ok || !result.ok) {
                    console.error('Telegram welcome delivery failed:', result.error_code);
                    return res.status(502).send('Delivery Error');
                }
            }

            return res.status(200).send('OK');
        } catch (error) {
            console.error('Bot Error:', error);
            return res.status(500).send('Internal Error');
        }
    } else {
        return res.status(200).send(`Bot is running. Welcome version: ${welcomeVersion}`);
    }
};
