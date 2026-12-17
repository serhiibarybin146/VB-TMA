const encoder = new TextEncoder();
Deno.serve(async request => {
    const token = Deno.env.get('TELEGRAM_BOT_TOKEN') || Deno.env.get('BOT_TOKEN');
    if (!token) return new Response(null, { status: 503 });
    if (request.method === 'GET') {
        const info = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`).then(r => r.json());
        return Response.json({ ready: info.result?.url?.replace(/\/$/, '') === 'https://tma.viktoriibarybina.com/api/bot' });
    }
    const signature = request.headers.get('x-start-signature') || '';
    const timestamp = Number(request.headers.get('x-start-time'));
    if (request.method !== 'POST' || !/^[a-f0-9]{64}$/.test(signature) ||
        !Number.isSafeInteger(timestamp) || Math.abs(Date.now() - timestamp) > 120000) {
        return new Response(null, { status: 401 });
    }
    const raw = await request.text();
    const key = await crypto.subtle.importKey('raw', encoder.encode(token), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const bytes = Uint8Array.from(signature.match(/../g)!, hex => parseInt(hex, 16));
    const valid = await crypto.subtle.verify('HMAC', key, bytes, encoder.encode('bot-start:' + timestamp + ':' + raw));
    if (!valid) return new Response(null, { status: 401 });
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const response = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/bot_starts?on_conflict=telegram_id', {
        method: 'POST',
        headers: {
            apikey: serviceKey,
            Authorization: 'Bearer ' + serviceKey,
            'Content-Type': 'application/json',
            Prefer: 'resolution=ignore-duplicates,return=minimal',
        },
        body: raw,
    });
    return new Response(null, { status: response.ok ? 204 : 502 });
});
