# Jitsi Meet — produção

Servidor de videochamada próprio, no lugar do `meet.jit.si`. Quatro containers:

| Serviço | O que faz | Porta pública |
|---|---|---|
| `web` | nginx + interface; **única imagem que construímos** (`Dockerfile`) | Não. O Traefik roteia |
| `prosody` | XMPP — **verifica o JWT** que a plataforma emite | Não |
| `jicofo` | escolhe a ponte, distribui participantes | Não |
| `jvb` | ponte de mídia | **Sim: UDP 10000** |

A aplicação não conversa com nenhum deles. Ela só assina um JWT; quem fala com
o Jitsi é o navegador de cada participante, dentro do iframe que a aplicação
embute na própria página (ver [INTEGRACAO.md](INTEGRACAO.md)).

## Por que construir a `web`

A aplicação já passa `configOverwrite`/`interfaceConfigOverwrite` ao embutir a
chamada. Esses overrides são **do lado do cliente**: valem para quem entra pela
nossa tela e para mais ninguém. Quem abrir a sala direto no domínio do Jitsi —
com um JWT válido, copiado da própria página — recebe os padrões do servidor.

Por isso gravação, transcrição, pedidos a terceiros e perfil editável são
desligados na imagem (`config/custom-config.js`), onde não há override que
reative. A chamada não ser gravada é regra do produto, não preferência de tela.

## O que está desligado de propósito

- **Gravação, transmissão e transcrição** — o que sobra da consulta é o registro clínico.
- **Pedidos a terceiros** (Gravatar, analytics, callstats) — mesma regra do resto
  da plataforma: nada de terceiro numa página que exibe consulta médica.
- **Convidado anônimo** (`ENABLE_GUESTS=0`) — sem token, não entra. É isto que
  torna o JWT uma porta e não um enfeite.
- **Página inicial** — a raiz do domínio não oferece "crie uma reunião".
- **Perfil editável** — o nome vem assinado no token; ninguém se renomeia no meio
  de um atendimento.
- **Deep linking** — o celular não oferece "abrir no aplicativo". De lá o
  paciente não voltaria: o aplicativo não tem o JWT da sala.

## Três valores acoplados à aplicação

Estes existem em dois lugares e precisam ser **idênticos**. Divergiram, todo
token é recusado e a tela mostra apenas "falha de autenticação":

| `infra/prod/jitsi/.env` | `repositories/plataforma/.env` | Claim |
|---|---|---|
| `JITSI_DOMAIN` | `JITSI_DOMAIN` **e** `JITSI_XMPP_DOMAIN` | `sub` |
| `JITSI_APP_ID` | `JITSI_APP_ID` | `iss` e `aud` |
| `JITSI_APP_SECRET` | `JITSI_APP_SECRET` | segredo HS256 |

O `sub` é conferido de verdade porque `JWT_ENABLE_DOMAIN_VERIFICATION=1`. Este
stack usa o domínio público como domínio XMPP (`jitsi.cyberictechnologies.com.br`),
não o `meet.jitsi` padrão do docker-jitsi-meet. Por isso o `JITSI_XMPP_DOMAIN`
da aplicação tem o mesmo valor do `JITSI_DOMAIN`.

## Antes de subir

- [ ] `A` do domínio apontando para o IP do servidor (**sem proxy da Cloudflare**
      neste host: o WebSocket do colibri passa por aqui e a mídia não passa pela
      Cloudflare de todo jeito)
- [ ] **UDP 10000 liberado** no firewall do provedor
- [ ] Rede do Traefik já existente no host (`docker network ls`)
- [ ] `JITSI_TAG` fixada — `stable` flutua

## Subir

```bash
cd infra/prod/jitsi
cp .env.example .env    # preencher: segredo, senhas, IP público
docker compose up -d --build
```

Senhas internas do XMPP (`JICOFO_AUTH_PASSWORD`, `JVB_AUTH_PASSWORD`): nenhuma
pessoa as usa, são os componentes se autenticando entre si. `openssl rand -hex 16`.
Elas são gravadas na **primeira** inicialização, no volume `<projeto>_prosody_config`
— trocá-las depois no `.env` não basta: o prosody mantém a conta antiga e os
outros dois passam a falhar na autenticação. Para rotacionar, `down -v` e subir
de novo; não há estado a perder, tudo é regerado do ambiente.

### Por um painel (EasyPanel e semelhantes)

O painel avisa sobre `ports` no jvb. **É para ignorar**: mídia RTP em UDP não
passa por proxy reverso, e sem essa porta no host a sala abre com os nomes na
tela e o vídeo fica preto. Se o painel tiver campo próprio de portas, declare
`10000/udp` por lá. Confira também o nome da rede do proxy em `TRAEFIK_NETWORK`
— no EasyPanel é `easypanel` (o padrão); num VPS com Traefik próprio, `traefik`.
`docker network ls` no servidor confirma. Errado aqui o deploy nem sobe:
*"Could not attach to network ...: network not found"*.

## Verificar

```bash
docker compose ps                      # quatro no ar, web healthy
curl -sI https://SEU-DOMINIO/          # 200 pelo Traefik
docker compose logs prosody | grep -i jwt
```

E então, na aplicação: entrar na fila como paciente, atender como médico, e
**ver os dois vídeos**. Sala que abre com os nomes na tela e imagem preta não é
sucesso parcial — é o sintoma clássico de `JVB_ADVERTISE_IPS` errado.

## Quando der errado

| Sintoma | Causa quase sempre |
|---|---|
| Sala abre, nomes aparecem, **vídeo preto** | `JVB_ADVERTISE_IPS` com IP de rede Docker, ou UDP 10000 fechado |
| "Falha de autenticação" em toda entrada | `JITSI_APP_ID`/`APP_SECRET`/`DOMAIN` diferentes do `.env` da aplicação |
| Entra, mas cai em segundos | Versões misturadas entre os quatro serviços |
| Médico entra sem controles de moderador | O claim `context.user.moderator` não chegou — conferir o token emitido |
| Iframe em branco na nossa tela | `external_api.js` não carregou: conferir o domínio e o TLS no Traefik |

## Atualizar versão

Suba `JITSI_TAG` no `.env` e reconstrua **os quatro juntos** —
`docker compose up -d --build`. Atualizar um serviço só quebra a sinalização, e
o erro aparece como chamada que conecta e cai.

## Integração com a aplicação

Token, nome da sala, como embutir a chamada na página e como testar. Ver
[INTEGRACAO.md](INTEGRACAO.md).

## Patches de segurança

Sistema, kernel, Docker, EasyPanel e as próprias imagens do Jitsi: o que é
automático, o que vai para a janela mensal e como verificar depois. Ver
[ATUALIZACOES.md](ATUALIZACOES.md).
