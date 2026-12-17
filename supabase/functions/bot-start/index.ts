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
    const { claim, release, messageId, ...start } = JSON.parse(raw);
    const endpoint = Deno.env.get('SUPABASE_URL') + '/rest/v1/bot_starts';
    const headers = {
        apikey: serviceKey,
        Authorization: 'Bearer ' + serviceKey,
        'Content-Type': 'application/json',
    };
    if (!Number.isSafeInteger(start.telegram_id) || (claim && !/^[0-9a-f-]{36}$/.test(claim))) {
        return new Response(null, { status: 400 });
    }
    if (!release) {
        // Older webhook versions send the welcome themselves and use the database default.
        const inserted = await fetch(endpoint + '?on_conflict=telegram_id', {
            method: 'POST',
            headers: { ...headers, Prefer: 'resolution=ignore-duplicates,return=minimal' },
            body: JSON.stringify(claim ? { ...start, welcome_claim: null } : start),
        });
        if (!inserted.ok) return new Response(null, { status: 502 });
    }
    if (!claim) return new Response(null, { status: 204 });

    // A conditional update selects a single sender even for simultaneous /start requests.
    const condition = release ? 'eq.' + claim : 'is.null';
    const result = await fetch(endpoint + '?telegram_id=eq.' + start.telegram_id +
        '&welcome_claim=' + condition + '&select=telegram_id', {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({
            welcome_claim: release ? null : claim,
            welcome_message_id: release ? null : messageId,
        }),
    });
    if (!result.ok) return new Response(null, { status: 502 });
    const updated = await result.json();
    if (release || !Number.isSafeInteger(messageId)) {
        return new Response(null, { status: !release && updated.length === 1 ? 201 : 204 });
    }
    if (updated.length === 1) return new Response(null, { status: 201 });

    // A redelivery of the original update must leave the first command in chat.
    const lookup = await fetch(endpoint + '?telegram_id=eq.' + start.telegram_id +
        '&welcome_claim=not.is.null&select=welcome_message_id', { headers });
    if (!lookup.ok) return new Response(null, { status: 502 });
    const [first] = await lookup.json();
    return Response.json({ removeCommand: !!first && first.welcome_message_id !== messageId });
});
