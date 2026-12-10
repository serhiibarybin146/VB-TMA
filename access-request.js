(() => {
    const dialog = document.createElement('dialog');
    dialog.className = 'access-request';
    dialog.setAttribute('aria-labelledby', 'access-request-title');
    dialog.innerHTML = `
        <button type="button" class="request-close" aria-label="Закрыть">×</button>
        <h2 id="access-request-title">Заявка на доступ</h2>
        <p class="request-product"></p>
        <form>
            <p>Укажи свой контакт в Telegram.</p>
            <label for="request-telegram">Ник в Telegram</label>
            <input id="request-telegram" name="telegram" placeholder="@username" autocomplete="off"
                autocapitalize="none" spellcheck="false" required maxlength="33" pattern="@?[A-Za-z0-9_]{5,32}"
                aria-describedby="request-telegram-error">
            <p id="request-telegram-error" class="request-error" role="alert" hidden></p>
            <label for="request-comment">Комментарий <span>по желанию</span></label>
            <textarea id="request-comment" name="comment" rows="3" maxlength="500"
                placeholder="Например, хочу узнать, как получить доступ"></textarea>
            <button class="request-primary" type="submit">Отправить заявку</button>
            <p class="request-error" role="alert" hidden data-delivery-error></p>
        </form>
        <div class="request-confirmation" hidden>
            <p tabindex="-1">Заявка отправлена. Виктория сможет связаться с тобой в Telegram.</p>
            <button class="request-primary" type="button">Готово</button>
        </div>`;
    document.body.append(dialog);

    const form = dialog.querySelector('form');
    const telegramInput = form.elements.telegram;
    const telegramError = dialog.querySelector('#request-telegram-error');
    const clearTelegramError = () => {
        telegramError.hidden = true;
        telegramInput.removeAttribute('aria-invalid');
    };
    telegramInput.addEventListener('input', clearTelegramError);
    telegramInput.addEventListener('invalid', () => {
        telegramInput.setAttribute('aria-invalid', 'true');
        telegramError.textContent = telegramInput.value.trim()
            ? 'Проверь ник: от 5 до 32 латинских букв, цифр или знаков подчёркивания.'
            : 'Укажи ник в Telegram, чтобы Виктория могла ответить.';
        telegramError.hidden = false;
    });
    const confirmation = dialog.querySelector('.request-confirmation');
    dialog.querySelector('.request-close').onclick = () => { if (!submit.disabled) dialog.close(); };
    confirmation.querySelector('button').onclick = () => dialog.close();
    const submit = form.querySelector('button[type="submit"]');
    const deliveryError = form.querySelector('[data-delivery-error]');
    let feature;
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true;
        submit.textContent = 'Отправляем…';
        deliveryError.hidden = true;
        try {
            const initData = window.Telegram?.WebApp?.initData;
            if (!initData) throw new Error('TELEGRAM_REQUIRED');
            await backendRequest('access-request', {
                initData,
                feature,
                telegram: telegramInput.value.trim(),
                comment: form.elements.comment.value.trim(),
            });
            form.hidden = true;
            confirmation.hidden = false;
            confirmation.querySelector('p').focus();
        } catch (error) {
            deliveryError.textContent = ['TELEGRAM_REQUIRED', 'UNAUTHORIZED'].includes(error.message)
                ? 'Открой приложение через Telegram и попробуй снова.'
                : 'Не удалось подтвердить отправку заявки. Попробуй позже.';
            deliveryError.hidden = false;
        } finally {
            submit.disabled = false;
            submit.textContent = 'Отправить заявку';
        }
    });
    dialog.addEventListener('cancel', event => {
        if (submit.disabled) event.preventDefault();
    });
    dialog.addEventListener('close', () => form.reset());

    window.openAccessRequest = (featureName, featureKey) => {
        feature = featureKey;
        deliveryError.hidden = true;
        dialog.querySelector('.request-product').textContent = featureName;
        const username = currentState.user?.username?.trim().replace(/^@/, '');
        telegramInput.value = username ? '@' + username : '';
        clearTelegramError();
        confirmation.hidden = true;
        form.hidden = false;
        if (!dialog.open) dialog.showModal();
        return true;
    };
})();
