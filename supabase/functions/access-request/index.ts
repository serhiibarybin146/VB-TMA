import { verifyTelegram } from '../_shared/telegram.mjs';

const chatIds = [-5289444628, -1005289444628];
const chatTitle = 'Тест';
const products = new Map([
    ['money_code', 'Денежный код'],
    ['compatibility', 'Совместимость'],
    ['year_forecast', 'Прогноз на год'],
    ['month_forecast', 'Прогноз на месяц'],
]);
const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'content-type,apikey,authorization',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

async function telegram(token: string, method: string, params: object) {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(5000),
    });
    const data = await response.json();
    return data.ok === true ? data.result : null;
}

async function findGroup(token: string) {
    const matches = await Promise.all(chatIds.map(async id => {
        const chat = await telegram(token, 'getChat', { chat_id: id });
        return chat?.id === id && chat.title === chatTitle &&
            ['group', 'supergroup'].includes(chat.type) && !chat.username ? id : null;
    }));
    const ids = matches.filter(id => id !== null);
    return ids.length === 1 ? ids[0] : null;
}

Deno.serve(async request => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const token = Deno.env.get('TELEGRAM_BOT_TOKEN') || Deno.env.get('BOT_TOKEN');
    if (!token) return reply({ error: 'NOT_CONFIGURED' }, 503);
    try {
        if (request.method === 'GET') {
            const [bot, chatId] = await Promise.all([telegram(token, 'getMe', {}), findGroup(token)]);
            const member = bot?.username === 'My_NumerologistBot' && chatId
                ? await telegram(token, 'getChatMember', { chat_id: chatId, user_id: bot.id })
                : null;
            const ready = member?.status === 'administrator';
            return reply({ ready }, ready ? 200 : 503);
        }
        if (request.method !== 'POST') return reply({ error: 'METHOD_NOT_ALLOWED' }, 405);
        const raw = await request.text();
        if (raw.length > 20000) return reply({ error: 'INVALID_REQUEST' }, 400);
        let body;
        try { body = JSON.parse(raw); } catch { return reply({ error: 'INVALID_REQUEST' }, 400); }
        const user = await verifyTelegram(body?.initData, token);
        const product = products.get(body.feature);
        const contact = typeof body.telegram === 'string' ? body.telegram.trim().replace(/^@/, '') : '';
        const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
        if (!product || !/^[A-Za-z0-9_]{5,32}$/.test(contact) || comment.length > 500) {
            return reply({ error: 'INVALID_REQUEST' }, 400);
        }
        const chatId = await findGroup(token);
        if (!chatId) return reply({ error: 'NOT_CONFIGURED' }, 503);
        const lines = ['Заявка на доступ', product, `Контакт: @${contact}`, `Telegram ID: ${user.id}`];
        if (comment) lines.push('', comment);
        const sent = await telegram(token, 'sendMessage', {
            chat_id: chatId,
            text: lines.join('\n'),
            link_preview_options: { is_disabled: true },
        });
        return sent ? reply({ ok: true }) : reply({ error: 'DELIVERY_FAILED' }, 502);
    } catch (error) {
        if (error instanceof Error && error.message === 'UNAUTHORIZED') return reply({ error: 'UNAUTHORIZED' }, 401);
        return reply({ error: 'DELIVERY_UNCONFIRMED' }, 502);
    }
});
