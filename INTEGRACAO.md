# Integração com o Jitsi

Como uma aplicação coloca uma videochamada deste servidor dentro da própria
página.

## Como funciona

A aplicação **não conversa com nenhum container do Jitsi**. Ela faz duas coisas:

1. **No servidor:** assina um JWT para cada pessoa que vai entrar na sala.
2. **No navegador:** carrega o `external_api.js` deste servidor e abre a sala
   num iframe, passando o token.

```
 Aplicação (backend)                Navegador                    Jitsi
 ───────────────────                ─────────                    ─────
 gera nome da sala
 assina JWT (HS256) ──── página ──▶ carrega external_api.js ───▶ web
                                    abre iframe com o JWT  ─────▶ prosody valida o token
                                    mídia (UDP 10000) ──────────▶ jvb
```

Consequências práticas:

- **Não existe API para "criar sala".** A sala passa a existir quando o primeiro
  participante com token válido entra, e some quando o último sai.
- **Não existe rede compartilhada** entre a aplicação e o Jitsi, e ela não é
  necessária.
- **Quem decide quem entra é o token.** O servidor recusa qualquer entrada sem
  token (`ENABLE_GUESTS=0`, `JWT_ALLOW_EMPTY=0`).

---

## 1. Configuração: três valores casados

A aplicação precisa conhecer quatro valores, e três deles têm de ser
**idênticos** aos do `.env` desta stack:

| `.env` da aplicação | `.env` deste Jitsi | Vai no token como |
|---|---|---|
| `JITSI_DOMAIN` | `JITSI_DOMAIN` | (endereço do script e do iframe) |
| `JITSI_XMPP_DOMAIN` | `JITSI_DOMAIN` | claim `sub` |
| `JITSI_APP_ID` | `JITSI_APP_ID` | claims `iss` e `aud` |
| `JITSI_APP_SECRET` | `JITSI_APP_SECRET` | chave da assinatura HS256 |

Neste stack o domínio XMPP **é o próprio domínio público**, e não o
`meet.jitsi` padrão do docker-jitsi-meet. Por isso `JITSI_XMPP_DOMAIN` e
`JITSI_DOMAIN` têm o mesmo valor.

Se qualquer um divergir, todo token é recusado e a tela mostra só "falha de
autenticação", sem dizer qual valor está errado. Para gerar o segredo:

```bash
openssl rand -hex 32
```

O segredo só pode existir no servidor da aplicação. **Nunca** o envie ao
navegador: com ele, qualquer pessoa assina token para qualquer sala.

---

## 2. O token

### Claims

```json
{
  "iss": "jitsi_med_platform",
  "aud": "jitsi_med_platform",
  "sub": "jitsi.cyberictechnologies.com.br",
  "room": "sala-123-9f2c4a1b7e3d5a60",
  "iat": 1764190000,
  "nbf": 1764190000,
  "exp": 1764197200,
  "context": {
    "user": {
      "id": "42",
      "name": "Dra. Ana Souza",
      "email": "ana@exemplo.com",
      "avatar": "",
      "moderator": true,
      "affiliation": "owner"
    }
  }
}
```

| Claim | O que o servidor confere | Observação |
|---|---|---|
| `iss` | Igual a `JITSI_APP_ID` (`JWT_ACCEPTED_ISSUERS`) | |
| `aud` | Igual a `JITSI_AUD`, ou ao `JITSI_APP_ID` se vazio | |
| `sub` | Igual ao domínio XMPP (`JWT_ENABLE_DOMAIN_VERIFICATION=1`) | |
| `room` | Igual ao nome da sala que está sendo aberta | Veja a seção 3. **Não use `*`**: o token abriria qualquer sala |
| `nbf` / `exp` | Janela de validade | Veja "Validade" abaixo |
| `context.user.name` | Nome exibido na sala | Como o perfil é travado no servidor, ninguém se renomeia |
| `context.user.moderator` | `true` dá controles de moderador | Só para quem conduz a chamada |
| `context.user.affiliation` | `owner` para o moderador, `member` para os demais | Mantenha coerente com `moderator` |

Em `avatar`, deixe vazio ou use uma URL do seu próprio domínio. O servidor
bloqueia pedidos a terceiros (`disableThirdPartyRequests`), então um Gravatar não
carrega.

### Validade

- **`exp` precisa cobrir a chamada inteira, com folga.** A reconexão (wi-fi que
  cai, troca de rede no celular) usa o mesmo token. Se ele expirou, a pessoa não
  volta para a sala. **2 horas** (`JITSI_TOKEN_TTL=7200`) é um bom ponto de partida.
- **Não exagere no `exp`.** O token vai na URL do iframe e aparece nos logs do
  proxy e no histórico do navegador. Um token de dias é uma chave de dias.
- **Relógio sincronizado.** Com `nbf = agora`, um servidor da aplicação adiantado
  em relação ao do Jitsi gera tokens que "ainda não valem". Os dois servidores
  devem estar com NTP ativo (`timedatectl` mostra `System clock synchronized: yes`).

### Um token por pessoa

Cada participante recebe **o seu** token, com o próprio nome e o próprio papel.
Não reaproveite o token do moderador para o convidado: ele entraria como
moderador e com o nome errado.

### Exemplo: PHP (`firebase/php-jwt`)

```php
use Firebase\JWT\JWT;

function tokenJitsi(string $sala, array $usuario, bool $moderador): string
{
    $agora = time();

    return JWT::encode([
        'iss'  => getenv('JITSI_APP_ID'),
        'aud'  => getenv('JITSI_AUD') ?: getenv('JITSI_APP_ID'),
        'sub'  => getenv('JITSI_XMPP_DOMAIN'),
        'room' => $sala,
        'iat'  => $agora,
        'nbf'  => $agora,
        'exp'  => $agora + (int) (getenv('JITSI_TOKEN_TTL') ?: 7200),
        'context' => [
            'user' => [
                'id'          => (string) $usuario['id'],
                'name'        => $usuario['nome'],
                'email'       => $usuario['email'] ?? '',
                'avatar'      => '',
                'moderator'   => $moderador,
                'affiliation' => $moderador ? 'owner' : 'member',
            ],
        ],
    ], segredoJitsi(), 'HS256');
}

function segredoJitsi(): string
{
    // Sem segredo, a biblioteca assinaria com string vazia e devolveria um
    // token de aparência normal, recusado só na entrada da sala. Falhar aqui
    // aponta direto para a configuração.
    $segredo = getenv('JITSI_APP_SECRET');
    if ($segredo === false || $segredo === '') {
        throw new RuntimeException('JITSI_APP_SECRET não configurado.');
    }
    return $segredo;
}
```

### Exemplo: Node.js (`jsonwebtoken`)

```js
import jwt from 'jsonwebtoken';

export function tokenJitsi(sala, usuario, moderador) {
  const segredo = process.env.JITSI_APP_SECRET;
  if (!segredo) throw new Error('JITSI_APP_SECRET não configurado.');

  const agora = Math.floor(Date.now() / 1000);
  const appId = process.env.JITSI_APP_ID;

  return jwt.sign({
    iss: appId,
    aud: process.env.JITSI_AUD || appId,
    sub: process.env.JITSI_XMPP_DOMAIN,
    room: sala,
    iat: agora,
    nbf: agora,
    exp: agora + Number(process.env.JITSI_TOKEN_TTL || 7200),
    context: {
      user: {
        id: String(usuario.id),
        name: usuario.nome,
        email: usuario.email ?? '',
        avatar: '',
        moderator: moderador,
        affiliation: moderador ? 'owner' : 'member',
      },
    },
  }, segredo, { algorithm: 'HS256' });
}
```

---

## 3. O nome da sala

```php
$sala = 'sala-' . $atendimentoId . '-' . bin2hex(random_bytes(8));
// sala-123-9f2c4a1b7e3d5a60
```

- **Imprevisível.** O sufixo aleatório impede que alguém adivinhe o nome de outra
  sala. O token já protege a entrada, e o nome aleatório é uma segunda barreira.
- **Minúsculas, números e hífen.** Sem espaço, acento ou maiúscula: o Jitsi
  normaliza o nome da sala, e se o nome normalizado não bater com o claim `room`
  o token é recusado.
- **Gerado uma vez e guardado.** Todos os participantes precisam do **mesmo**
  nome. Grave-o junto do atendimento no banco e gere o token de cada pessoa a
  partir dele.

---

## 4. A página: embutir a chamada

### Carregar o script do próprio servidor

```html
<div id="chamada" style="width:100%; height:80vh"></div>
```

```js
function carregarJitsi(dominio) {
  return new Promise((ok, erro) => {
    if (window.JitsiMeetExternalAPI) return ok();
    const s = document.createElement('script');
    s.src = `https://${dominio}/external_api.js`;
    s.onload = ok;
    s.onerror = () => erro(new Error('external_api.js não carregou'));
    document.head.appendChild(s);
  });
}
```

Carregue o script **deste** domínio, e não do `meet.jit.si`. A versão do script
tem de ser a mesma do servidor.

### Abrir a sala

```js
await carregarJitsi(dados.dominio);

const api = new JitsiMeetExternalAPI(dados.dominio, {
  roomName: dados.sala,          // o mesmo valor do claim `room`
  jwt: dados.token,              // o token DESTA pessoa
  parentNode: document.getElementById('chamada'),
  width: '100%',
  height: '100%',
  configOverwrite: {
    startWithAudioMuted: false,
    startWithVideoMuted: false,
    prejoinConfig: { enabled: false },
    disableDeepLinking: true,
  },
  interfaceConfigOverwrite: {
    TOOLBAR_BUTTONS: ['microphone', 'camera', 'toggle-camera', 'hangup', 'chat', 'tileview'],
  },
});
```

`dados` vem do backend: domínio, nome da sala e o token já assinado. O segredo
nunca vai para a página.

### O que a página pode e o que não pode mudar

Os `configOverwrite` e `interfaceConfigOverwrite` valem **só para quem entra pela
sua página**. O que é regra fica gravado no servidor
([config/custom-config.js](config/custom-config.js)) e **não pode ser religado
pelo cliente**:

| Travado no servidor | Pode ajustar na página |
|---|---|
| Gravação, transmissão, transcrição: desligadas | Botões da barra (dentro dos que existem) |
| Pedidos a terceiros: bloqueados | Começar com áudio/vídeo ligados |
| Perfil editável: desligado (nome vem do token) | Tela de pré-entrada |
| Convite de terceiros: desligado | Tamanho e posição do iframe |
| Resolução máxima: 720p | |

Não coloque botões de `recording`, `livestreaming` ou `invite` na barra. Eles
estão desligados no servidor, e um botão que aparece e não funciona confunde
quem está na chamada.

### Eventos úteis

```js
api.addEventListener('videoConferenceJoined', () => { /* entrou na sala */ });
api.addEventListener('participantJoined',  (e) => { /* outra pessoa entrou: e.displayName */ });
api.addEventListener('participantLeft',    (e) => { /* outra pessoa saiu */ });
api.addEventListener('videoConferenceLeft', () => {
  // Saiu pelo botão de desligar do próprio Jitsi. Bom ponto para encerrar o
  // atendimento ou voltar à tela anterior.
  api.dispose();
});
```

E para agir sobre a chamada a partir da sua página:

```js
api.executeCommand('hangup');            // encerrar pelo seu próprio botão
api.executeCommand('toggleAudio');
api.executeCommand('toggleVideo');
api.dispose();                           // remove o iframe; obrigatório antes de recriar
```

### Cuidados na página

- **Não recarregue a página com a chamada aberta.** Um `location.reload()` derruba
  o iframe e a pessoa cai da sala. Atualize o resto da tela por `fetch` e
  eventos, sem tocar no iframe.
- **Chame `api.dispose()` antes de criar outra instância.** Duas instâncias na
  mesma página disputam câmera e microfone.
- **HTTPS obrigatório na sua página.** O navegador só libera câmera e microfone
  em contexto seguro. O iframe já pede as permissões (`camera`, `microphone`,
  `display-capture`) sozinho.
- **Content Security Policy.** Se a sua aplicação envia CSP, libere o domínio do
  Jitsi em `script-src` (para o `external_api.js`) e em `frame-src` (para o
  iframe):
  ```
  script-src 'self' https://jitsi.cyberictechnologies.com.br;
  frame-src  'self' https://jitsi.cyberictechnologies.com.br;
  ```

---

## 5. Link direto (sem iframe)

Para abrir a sala fora da sua página, numa aba própria:

```
https://<JITSI_DOMAIN>/<sala>?jwt=<token>
```

Funciona com as mesmas regras do servidor. Use só quando não for possível
embutir: o link carrega o token, então quem recebe o link entra **como aquela
pessoa** até o `exp`. Nunca envie esse link por e-mail ou mensagem para outra
pessoa.

---

## 6. Testar a integração

1. **O token é aceito?** Decodifique-o em um decodificador JWT **local**, como
   `jwt decode` da CLI ou um script, e nunca num site, porque o token dá acesso
   à sala. Confira `iss`, `aud`, `sub` e `room` contra a tabela da seção 1.
2. **O servidor recusou?** O motivo aparece no log do prosody:
   ```bash
   docker compose logs --since 10m prosody | grep -iE 'token|jwt|auth'
   ```
3. **Teste com duas pessoas.** Abra a sala em dois navegadores ou dispositivos,
   um como moderador e outro como participante, e confira:
   - os **dois vídeos** aparecem (vídeo preto indica `JVB_ADVERTISE_IPS` ou UDP 10000);
   - o moderador tem os controles de moderação e o participante não;
   - o nome exibido é o do token, e o perfil não deixa trocar;
   - sem token (`https://<JITSI_DOMAIN>/<sala>` puro) **não entra**.

## Quando der errado

| Sintoma | Causa provável |
|---|---|
| "Falha de autenticação" para todos | `JITSI_APP_ID`, `JITSI_APP_SECRET` ou domínio diferentes entre a aplicação e o Jitsi |
| Funciona para um, falha para outro | Tokens gerados para salas diferentes, ou nome da sala com maiúscula/acento |
| Recusado só logo após gerar o token | Relógio do servidor da aplicação adiantado (`nbf` no futuro) |
| Cai e não volta depois de muito tempo | `exp` menor que a duração da chamada |
| Iframe em branco | `external_api.js` bloqueado: CSP, domínio errado ou TLS do Traefik |
| Câmera/microfone não pedem permissão | Página da aplicação fora de HTTPS |
| Entra, nomes aparecem, vídeo preto | Problema do servidor, não da integração: veja o README |
| Moderador entra sem controles | `context.user.moderator` não chegou como `true` (booleano, não string) |
