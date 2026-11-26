// Anexado ao /config/config.js gerado pela imagem. Por isso sao atribuicoes:
// o objeto `config` ja foi declarado e fechado acima.
//
// O que esta aqui vale para QUALQUER entrada na sala, inclusive a que nao passa
// pela nossa tela. Os mesmos ajustes existem em `configOverwrite` nas views —
// la eles servem a quem entra pelo iframe; aqui, a todo mundo.

// A chamada nao e gravada. E regra do produto, nao preferencia: o que sobra da
// consulta e o registro clinico. Desligado no servidor para que nenhum
// participante consiga ligar pela interface.
config.fileRecordingsEnabled = false;
config.liveStreamingEnabled = false;
config.localRecording = { enabled: false, disable: true, notifyAllParticipants: true };
config.transcribingEnabled = false;
config.transcription = { enabled: false, autoTranscribeOnRecord: false };

// Nenhum pedido a terceiro a partir de uma pagina que exibe consulta medica —
// sem Gravatar, sem analytics, sem callstats. Mesma regra do resto da
// plataforma: CSS, JS e fontes saem do nosso proprio dominio.
config.disableThirdPartyRequests = true;
config.analytics = { disabled: true, rtcstatsEnabled: false };
config.callStatsID = '';
config.callStatsSecret = '';

// A identidade vem do JWT que a plataforma emite: nome do medico e do paciente
// ja chegam assinados. Sem o perfil editavel, ninguem se renomeia dentro da
// sala — num atendimento, quem esta na tela precisa ser quem o token diz.
config.disableProfile = true;
config.requireDisplayName = false;

// Sem tela intermediaria: o paciente ja confirmou camera e microfone na nossa
// tela, e o medico chega pela fila. Um passo a mais aqui e um paciente parado
// numa tela que ele nao esperava.
config.prejoinConfig = { enabled: false };
config.prejoinPageEnabled = false;

// `disableDeepLinking` e o que impede o celular de oferecer "abrir no
// aplicativo Jitsi" no meio da consulta — de la o paciente nao volta, porque o
// aplicativo nao tem o JWT da sala.
config.disableDeepLinking = true;
config.enableClosePage = false;

// Nada de convidar terceiro para dentro da consulta: quem entra, entra por um
// token que a plataforma emitiu para aquela pessoa.
config.disableInviteFunctions = true;
config.doNotStoreRoom = true;

// P2P ligado: com duas pessoas na sala a midia vai direto entre elas, sem
// passar pelo JVB. Menos atraso e menos banda no servidor — o caso comum aqui
// e exatamente duas pessoas.
config.p2p = { enabled: true };

config.startWithAudioMuted = false;
config.startWithVideoMuted = false;
config.startAudioOnly = false;

// 720p e suficiente para teleconsulta e nao derruba a chamada em conexao
// domestica. Acima disso o ganho clinico e nulo e a queda, frequente.
config.resolution = 720;
config.constraints = { video: { height: { ideal: 720, max: 720, min: 240 } } };
