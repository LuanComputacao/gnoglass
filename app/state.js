// Decide o que o painel mostra. Pura: sem GTK, sem D-Bus, sem arquivos (tests/app/state.test.js).
export const ENABLED = 1, DISABLED = 2, ERROR = 3, OUT_OF_DATE = 4, INITIALIZED = 6;

export function decide({status, extInfo, diskExtVersion, session, appVersion, userThemes}) {
    const canRestart = session === 'x11' && extInfo?.state === ENABLED;
    if (status === null)
        return {page: 'error', notices: [], canRestart};
    if (!status.installed)
        return {page: 'install', notices: [], canRestart};
    const notices = [];
    if (extInfo === null)
        notices.push({id: 'no-shell'});
    else if (Object.keys(extInfo).length === 0)
        notices.push({id: 'activate', session});
    else if (extInfo.state === ERROR || extInfo.state === OUT_OF_DATE)
        notices.push({id: 'ext-error', message: extInfo.error || ''});
    else if (extInfo.state === DISABLED || extInfo.state === INITIALIZED)
        notices.push({id: 'ext-disabled'});
    else if (extInfo.state === ENABLED && diskExtVersion !== null && diskExtVersion !== extInfo.version)
        notices.push({id: 'restart', session});
    if (status.version !== appVersion)
        notices.push({id: 'update', version: appVersion});
    if (userThemes)
        notices.push({id: 'user-themes'});
    return {page: 'panel', notices, canRestart};
}
