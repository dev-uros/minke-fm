/**
 * The Clipboard API, with the old textarea trick behind it: the Android
 * webview can refuse the API even in a secure context.
 */
export async function writeClipboard(text: string) {
    try {
        await navigator.clipboard.writeText(text);
        return;
    } catch {
        // Falls through to the fallback.
    }
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    document.execCommand('copy');
    field.remove();
}
