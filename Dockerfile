# Jitsi Meet — interface web (jitsi/web) da plataforma, para PRODUCAO.
#
# Esta imagem e a UNICA das quatro do Jitsi que construimos. prosody, jicofo e
# jvb sobem das imagens oficiais sem alteracao, configuradas por ambiente no
# docker-compose.yml ao lado. O que justifica construir a web e so isto: travar
# a configuracao do cliente na imagem, em vez de depender de o navegador
# receber os overrides certos.
#
# A aplicacao ja embute a chamada por `JitsiMeetExternalAPI` com
# `configOverwrite`/`interfaceConfigOverwrite` (ver INTEGRACAO.md). Esses
# overrides sao do LADO DO CLIENTE: valem
# para quem entra pela nossa tela e para mais ninguem. Quem abrir a sala
# direto no dominio do Jitsi — com um JWT valido, copiado da nossa propria
# pagina — pega os padroes do servidor. Por isso gravacao, transcricao e
# pedidos a terceiros sao desligados AQUI: no servidor, onde nao ha override
# que reative.

# `stable` FLUTUA. Fixe a tag antes de implantar (ex.: stable-10008), e use a
# MESMA nos quatro servicos: misturar versoes entre web, prosody, jicofo e jvb
# quebra a sinalizacao, e o sintoma e a sala abrir e ninguem se ver.
# Tags publicadas: https://github.com/jitsi/docker-jitsi-meet/releases
ARG JITSI_TAG=stable

FROM jitsi/web:${JITSI_TAG}

# `curl` para o healthcheck abaixo. A imagem oficial nao garante nenhum cliente
# HTTP instalado, e um HEALTHCHECK cujo binario nao existe falha sempre: o
# container fica `unhealthy` com o nginx servindo normalmente.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Configuracao do cliente. O init da imagem gera `/config/config.js` a partir
# das variaveis de ambiente e, no fim, ANEXA estes dois arquivos se existirem —
# por isso eles contem atribuicoes (`config.x = y;`), nao um objeto literal:
# sao concatenados depois do `var config = {...}` ja fechado.
#
# Ficam em `/config` de proposito, e o compose NAO monta volume nesse caminho:
# um volume sobre `/config` esconderia estes arquivos e a configuracao voltaria
# calada para o padrao do Jitsi. A web nao guarda estado ali — `/config` e
# reescrito a cada boot a partir do ambiente —, entao nao ha o que preservar.
COPY config/custom-config.js /config/custom-config.js
COPY config/custom-interface_config.js /config/custom-interface_config.js

RUN chmod 0644 /config/custom-config.js /config/custom-interface_config.js

# Nome da aplicacao, vindo do `.env` pelo build arg do compose. Declarado DEPOIS
# do FROM: o `ARG JITSI_TAG` la de cima so vale para o proprio FROM.
#
# O valor entra entre aspas simples num arquivo JS e passa por `sed` com `|`
# como separador — por isso nao pode conter `'`, `|`, `&` nem `\`.
ARG APP_NAME="Cyberic Technologies"
RUN case "$APP_NAME" in *"'"*|*"|"*|*"&"*|*"\\"*) \
        echo "APP_NAME nao pode conter ' | & ou \\" >&2; exit 1;; \
    esac \
    && sed -i "s|__APP_NAME__|${APP_NAME}|g" /config/custom-interface_config.js

# Sem TLS e sem Let's Encrypt nesta imagem: quem termina o HTTPS e o Traefik,
# e o certificado e dele. Publicar 443 aqui criaria um segundo caminho para a
# mesma sala, esse sem os cabecalhos do proxy.
EXPOSE 80

# A imagem oficial nao traz healthcheck. Sem ele o compose considera a web
# saudavel assim que o processo sobe, mesmo que o nginx esteja recusando —
# e o Traefik passa a rotear para um container que responde 502.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD curl -fsS http://127.0.0.1/ -o /dev/null || exit 1
