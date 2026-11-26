// Anexado ao /config/interface_config.js gerado pela imagem.
//
// A marca importa pouco no uso normal — a chamada roda dentro de um iframe na
// nossa pagina, que ja tem cabecalho proprio. Isto cobre o que o iframe nao
// esconde: notificacao, tela de erro e a aba quando a chamada e aberta direto.

// O marcador abaixo e substituido no build pelo APP_NAME do `.env` (ver Dockerfile).
interfaceConfig.APP_NAME = '__APP_NAME__';
interfaceConfig.NATIVE_APP_NAME = '__APP_NAME__';
interfaceConfig.PROVIDER_NAME = '__APP_NAME__';
interfaceConfig.DEFAULT_REMOTE_DISPLAY_NAME = 'Participante';

interfaceConfig.SHOW_JITSI_WATERMARK = false;
interfaceConfig.SHOW_WATERMARK_FOR_GUESTS = false;
interfaceConfig.SHOW_BRAND_WATERMARK = false;
interfaceConfig.SHOW_POWERED_BY = false;
interfaceConfig.JITSI_WATERMARK_LINK = '';

// Sem promocao de aplicativo: o paciente esta numa consulta, nao numa loja.
interfaceConfig.MOBILE_APP_PROMO = false;
interfaceConfig.HIDE_INVITE_MORE_HEADER = true;
interfaceConfig.DISABLE_JOIN_LEAVE_NOTIFICATIONS = true;

// Barra enxuta. Sem "gravar", sem "transmitir", sem "convidar" — os tres estao
// desligados no servidor, e um botao que existe e nao funciona e pior do que
// botao nenhum.
interfaceConfig.TOOLBAR_BUTTONS = [
    'microphone', 'camera', 'toggle-camera', 'desktop',
    'chat', 'tileview', 'settings', 'videoquality', 'hangup',
];

// Sem a aba de perfil: o nome vem do JWT (config.disableProfile).
interfaceConfig.SETTINGS_SECTIONS = ['devices', 'language'];