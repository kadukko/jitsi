# Atualizações de segurança do servidor

Como manter o servidor do Jitsi com os patches em dia sem derrubar consulta no
meio do atendimento.

Este guia supõe **Ubuntu LTS**, que é o sistema que o EasyPanel instala e
suporta. Confira antes de seguir:

```bash
cat /etc/os-release          # NAME="Ubuntu", VERSION="24.04 ... LTS"
```

Em Debian os comandos são os mesmos, mas o nome das origens no
`unattended-upgrades` muda (ver a observação na seção 1).

## O que precisa ser atualizado

Os comandos `docker compose` deste guia rodam **na pasta da stack**, onde estão
o `docker-compose.yml` e o `.env`. Pelo EasyPanel, use as ações do serviço no
painel, que têm o mesmo efeito.

São cinco camadas, e **cada uma se atualiza de um jeito**. Atualizar o sistema
não atualiza o Jitsi, e atualizar o Jitsi não atualiza o sistema.

| Camada | Como chega o patch | Frequência | Derruba chamada? |
|---|---|---|---|
| Pacotes do Ubuntu (OpenSSL, OpenSSH, libc...) | `unattended-upgrades`, automático | Diário | Não |
| Kernel | `unattended-upgrades` instala; **só vale depois do reboot** | Reboot agendado | **Sim**, no reboot |
| Docker Engine | Manual, na janela de manutenção | Mensal | **Sim**: reinicia todos os containers |
| EasyPanel | Pelo próprio painel | Mensal | Rápido, só o painel |
| Imagens do Jitsi (`JITSI_TAG`) | Manual: trocar a tag e reconstruir | A cada release | **Sim**: reinicia os quatro |

A regra é simples: **o que não derruba chamada é automático; o que derruba
entra na janela de manutenção**, de madrugada, com teste no final.

---

## 1. Patches do sistema automáticos (`unattended-upgrades`)

Configuração única. Depois disso, as correções de segurança do Ubuntu entram
sozinhas todo dia.

```bash
sudo apt update
sudo apt install -y unattended-upgrades apt-listchanges needrestart
sudo dpkg-reconfigure -plow unattended-upgrades    # responder "Sim"
```

Isso cria `/etc/apt/apt.conf.d/20auto-upgrades`. Confira que ficou assim:

```
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
```

### Ajustes próprios em arquivo separado

**Não edite** o `50unattended-upgrades`: ele é do pacote e pode ser sobrescrito
numa atualização. Crie um arquivo seu, que é lido depois:

```bash
sudo tee /etc/apt/apt.conf.d/52unattended-upgrades-local >/dev/null <<'EOF'
// Reboot automatico quando um patch exigir (kernel, libc). Sem isto o kernel
// novo fica instalado e NAO protege nada ate alguem reiniciar a mao.
// 04:00 e o horario com menos consultas; ajuste se o atendimento for 24h.
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";

// Limpeza: kernels antigos enchem o /boot e um dia o apt para de funcionar.
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
EOF
```

O reboot é seguro para a stack. Todos os serviços do compose têm
`restart: unless-stopped`, e voltam sozinhos quando o Docker sobe.

### O Docker fica fora, de propósito

O padrão do `unattended-upgrades` só aceita as origens do próprio Ubuntu
(`...-security`, ESM). O repositório do Docker (`download.docker.com`) **não está
na lista, e não deve entrar**: atualizar o `docker-ce` reinicia o daemon, e com
ele todos os containers, inclusive o EasyPanel, a qualquer hora do dia. O Docker
é atualizado à mão, na seção 3.

Confira que é isso mesmo:

```bash
grep -A8 'Allowed-Origins' /etc/apt/apt.conf.d/50unattended-upgrades
```

Só devem aparecer linhas com `${distro_id}`. Nenhuma com `Docker`.

> **Debian:** as origens são escritas como `Origins-Pattern` com
> `origin=Debian,codename=${distro_codename}-security`. A lógica é a mesma.

### Testar sem aplicar

```bash
sudo unattended-upgrade --dry-run --debug 2>&1 | tail -20
```

Deve listar os pacotes que seriam atualizados, ou dizer que não há nada, sem erro.

### Onde ver o que aconteceu

```bash
less /var/log/unattended-upgrades/unattended-upgrades.log   # o que foi instalado
cat /var/run/reboot-required 2>/dev/null                    # existe = falta reboot
cat /var/run/reboot-required.pkgs 2>/dev/null               # e por causa de quê
systemctl list-timers 'apt-daily*'                          # quando roda de novo
```

### Serviços que ficaram com biblioteca velha

Quando uma biblioteca é corrigida (OpenSSL, por exemplo), o processo que já
estava rodando continua com a versão antiga na memória até reiniciar. O
`needrestart` cuida disso. Para ele reiniciar os serviços sozinho em vez de
perguntar quando você rodar `apt` à mão:

```bash
sudo sed -i "s/^#\?\s*\$nrconf{restart} = .*/\$nrconf{restart} = 'a';/" /etc/needrestart/needrestart.conf
grep 'nrconf{restart}' /etc/needrestart/needrestart.conf   # deve mostrar = 'a';
```

---

## 2. Kernel e reboot

O kernel é a correção que mais importa e a única que **não vale nada sem
reboot**. Com o `Automatic-Reboot` da seção 1, o servidor reinicia às 04:00 do
dia seguinte ao patch.

Se preferir não ter reboot automático (por exemplo, atendimento de madrugada),
deixe `Automatic-Reboot "false"` e inclua na rotina semanal:

```bash
[ -f /var/run/reboot-required ] && echo "FALTA REBOOT" && cat /var/run/reboot-required.pkgs
```

Reboot pendente há mais de uma semana é patch de segurança instalado e inativo.

### Opcional: Livepatch

O Ubuntu Pro, gratuito para até 5 máquinas, aplica correções críticas do kernel
**sem reboot**. Ele diminui a urgência do reboot, mas não a elimina: nem todo
patch de kernel sai como livepatch.

```bash
sudo pro attach <TOKEN>          # token em https://ubuntu.com/pro
sudo pro enable livepatch
sudo pro status
```

---

## 3. Janela de manutenção mensal

Tudo o que reinicia containers fica aqui. Escolha um horário fixo com pouca
consulta (ex.: primeira terça do mês, 04:00) e avise quem atende.

### Antes

- [ ] **Snapshot da VPS** no painel do provedor. É o único rollback real de uma
      atualização de Docker ou de kernel que deu errado.
- [ ] Anotar o `JITSI_TAG` atual, para poder voltar a ele.
- [ ] Nenhuma consulta em andamento.

### Sistema e Docker

```bash
sudo apt update
apt list --upgradable 2>/dev/null          # ver o que vem, antes de aplicar
sudo apt full-upgrade -y                   # inclui o Docker, que o automático pula
sudo apt autoremove --purge -y
```

O `full-upgrade` instala a versão nova do Docker Engine, se houver. Os
containers reiniciam nesse momento, o que é esperado dentro da janela.

Se houver reboot pendente, reinicie agora, dentro da janela, e não às 04:00 de
outro dia:

```bash
[ -f /var/run/reboot-required ] && sudo reboot
```

### EasyPanel

Atualize pelo próprio painel, na área de configurações/atualização da
interface. A atualização reinicia só o painel e o Traefik dele. O Jitsi continua
no ar, mas o HTTPS pode cair por alguns segundos.

### Depois

Siga a seção 5 (verificar).

---

## 4. Imagens do Jitsi (`JITSI_TAG`)

As quatro imagens (`web`, `prosody`, `jicofo`, `jvb`) trazem dentro delas um
Debian com seus próprios pacotes. **O `unattended-upgrades` do host não as
alcança.** As correções de segurança delas, do Jitsi e do Debian de base, só
chegam com uma **tag nova**.

### Acompanhar os releases

Em https://github.com/jitsi/docker-jitsi-meet/releases, use **Watch → Custom →
Releases** para receber um e-mail a cada versão nova. Leia as notas: release
que cita *security* ou *CVE* não espera a janela mensal.

### Atualizar

As quatro sobem **juntas, sempre**. Versões misturadas quebram a sinalização
(ver o README).

1. No `.env` (ou nas variáveis do serviço no EasyPanel), troque a tag:
   ```env
   JITSI_TAG=stable-NOVA
   ```
2. Reconstrua a `web` puxando a base nova e suba tudo:
   ```bash
   docker compose pull prosody jicofo jvb
   docker compose build --pull web
   docker compose up -d
   ```
   Pelo EasyPanel, salvar a variável e fazer o deploy do serviço tem o mesmo efeito.
3. Limpe as imagens antigas para o disco não encher:
   ```bash
   docker image prune -f
   ```

O `--pull` no build é necessário: sem ele o Docker reaproveita a imagem
`jitsi/web` que já está em cache, e o patch não entra.

### Voltar atrás

Volte o `JITSI_TAG` para a tag anotada antes e repita o passo 2. Os volumes não
guardam estado que dependa da versão: tudo é gerado de novo do ambiente no boot.

---

## 5. Verificar depois de qualquer atualização

```bash
docker compose ps                         # quatro no ar, web "healthy"
curl -sI https://SEU-DOMINIO/ | head -1   # HTTP/2 200
docker compose logs --since 10m prosody | grep -iE 'error|jwt' | tail
```

E o teste que importa: **uma chamada pela aplicação, com os dois vídeos
aparecendo**. Contêiner de pé com vídeo preto não conta como atualização
concluída (ver "Quando der errado" no README).

---

## 6. Rotina

| Quando | O quê | Tempo |
|---|---|---|
| **Diário** (automático) | `unattended-upgrades` aplica patches do Ubuntu | — |
| **Semanal** | Conferir o log do `unattended-upgrades` e se há reboot pendente | 2 min |
| **Mensal** (janela) | Snapshot → `apt full-upgrade` (Docker) → reboot → EasyPanel → verificar | 20–30 min |
| **A cada release do Jitsi** | Ler as notas; se for de segurança, atualizar a `JITSI_TAG` na hora | 10 min |
| **Anual** | Conferir o fim do suporte da versão do Ubuntu | 1 min |

### Fim de suporte do Ubuntu

Uma versão sem suporte para de receber patches, e o `unattended-upgrades`
continua rodando sem instalar nada e sem avisar.

```bash
sudo pro status          # mostra o fim do suporte padrão e do ESM
lsb_release -a
```

As LTS têm 5 anos de suporte padrão: a 22.04 até abril de 2027 e a 24.04 até
abril de 2029. Planeje a migração com uns 6 meses de folga. O caminho mais
seguro é subir uma VPS nova na LTS atual e migrar a stack para ela, em vez de
fazer `do-release-upgrade` no servidor de produção.

---

## Checagem rápida (copiar e colar)

```bash
echo "== reboot pendente";  cat /var/run/reboot-required 2>/dev/null || echo "nao"
echo "== pacotes pendentes"; apt list --upgradable 2>/dev/null | tail -n +2 | wc -l
echo "== ultimo unattended"; grep -h 'Packages that will be upgraded\|No packages found' /var/log/unattended-upgrades/unattended-upgrades.log | tail -1
echo "== docker";            docker version --format '{{.Server.Version}}'
echo "== jitsi";             docker compose ps --format '{{.Service}} {{.Image}} {{.Status}}'
echo "== suporte";           pro status 2>/dev/null | grep -i -A2 'support' | head -4
```
