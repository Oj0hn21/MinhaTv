# Minha TV

Transforma os canais do YouTube em que você é inscrito em um canal de TV. O app monta a grade do dia, coloca os canais que você mais assiste em primeiro e com mais frequência, e toca os vídeos de verdade, entrando no ponto certo de cada programa.

Tudo roda no navegador. Não há servidor nem banco de dados: seus dados ficam guardados só no seu aparelho.

## O que você vai precisar

- Um navegador (Chrome, Edge, Firefox ou Safari).
- Python 3 ou qualquer servidor de arquivos estáticos, para abrir o app em `http://localhost`.
- Uma conta Google com as inscrições do YouTube.
- Cerca de 10 minutos para criar o ID de cliente (passo 2).

## 1. Abrir o app em um servidor local

O login do Google e o player do YouTube não funcionam com o arquivo aberto direto (`file://`). Na pasta do projeto:

```
python3 -m http.server 8080
```

Depois abra http://localhost:8080.

## 2. Criar o ID de cliente do Google (uma vez só)

Isso é gratuito e é o que permite ao app ler suas inscrições.

1. Acesse https://console.cloud.google.com e crie um projeto (por exemplo, "Minha TV").
2. Em **APIs e serviços > Biblioteca**, procure **YouTube Data API v3** e clique em **Ativar**.
3. Em **APIs e serviços > Tela de permissão OAuth**:
   - Tipo de usuário: **Externo**.
   - Preencha nome do app e seu e-mail.
   - Em **Escopos**, adicione `https://www.googleapis.com/auth/youtube.readonly`.
   - Em **Usuários de teste**, adicione o seu e-mail do Google.
   - Deixe o app em modo **Teste**. Não precisa publicar nem passar por verificação.
4. Em **APIs e serviços > Credenciais > Criar credenciais > ID do cliente OAuth**:
   - Tipo: **Aplicativo da Web**.
   - Em **Origens JavaScript autorizadas**, adicione `http://localhost:8080` (e, se for hospedar, o endereço do site, veja o passo 6).
   - Não é preciso preencher URIs de redirecionamento.
5. Copie o ID gerado (termina em `.apps.googleusercontent.com`) e cole em `js/config.js`, no campo `CLIENT_ID`.

Na primeira vez, o Google mostra o aviso "app não verificado". Isso é normal em modo Teste: clique em **Avançado** e continue.

## 3. Exportar o histórico no Google Takeout (opcional, recomendado)

A API do YouTube não informa o que você assistiu, por isso o ranking vem do seu histórico exportado.

1. Acesse https://takeout.google.com e clique em **Desmarcar tudo**.
2. Marque **YouTube e YouTube Music**.
3. Clique em **Todos os dados do YouTube incluídos**, desmarque tudo e marque só **histórico**.
4. Clique em **Vários formatos**, e para o histórico escolha **JSON**.
5. Crie a exportação, baixe o arquivo e descompacte.
6. O arquivo que você vai usar é o de histórico de visualização, em `YouTube e YouTube Music/histórico/` (nome em português: `histórico de visualização.json`; em inglês: `watch-history.json`).

Repita de vez em quando para manter o ranking atual. O app também aprende sozinho: o tempo que você assiste dentro dele entra na pontuação.

## 4. Usar

1. Abra o app e, em **Canais e histórico**, clique em **Entrar com Google e carregar canais**.
2. Envie o arquivo do Takeout (passo 2 da mesma área). Se importar depois de carregar os canais, a grade de hoje é refeita sozinha.
3. Clique em **Ligar a TV**. O navegador só libera o som depois desse primeiro clique.

Na tela:

- **No ar / A seguir / Grade de hoje**: o que está passando, o que vem depois e o dia inteiro.
- **Toque em um programa** para assistir desde o início. O botão **Voltar ao vivo** leva de volta ao que está no ar.
- **Mais assistidos**: o ranking, com a parte da grade que cada canal ocupa.
- Quando um vídeo termina, o app vai para o que está no ar naquele momento.
- Vídeos que não podem ser incorporados são pulados e marcados para não voltarem.

## Como a grade é montada

- Cada canal ganha uma pontuação: vídeos assistidos no histórico + tempo assistido no app (a cada 10 minutos contam como uma visualização).
- A grade usa um rodízio ponderado por essa pontuação. Os canais do topo entram primeiro e aparecem mais vezes, mas os pequenos não somem.
- A ordem dos vídeos é sorteada com a data como semente, então a grade de um dia é sempre a mesma e fica guardada. Use **Refazer a grade de hoje** para recalcular.
- Entram só vídeos públicos, incorporáveis, que não sejam transmissões ao vivo e que durem entre 3 e 90 minutos.

Tudo isso pode ser ajustado em `js/config.js` (número de canais, faixa de duração, peso do ranking).

## 5. Instalar como app

Em hospedagem com HTTPS (passo 6), o navegador oferece **Instalar app** ou **Adicionar à tela inicial**. No computador, `localhost` também permite instalar.

## 6. Hospedar de graça (opcional)

Qualquer hospedagem de arquivos estáticos serve: GitHub Pages, Netlify ou Cloudflare Pages. Envie a pasta inteira. Depois, volte ao passo 2.4 e adicione o endereço do site em **Origens JavaScript autorizadas** (por exemplo, `https://seunome.github.io`).

## Limites e cuidados

- **Cota da API**: o limite gratuito é de 10.000 unidades por dia. Carregar 40 canais usa em torno de 60 unidades, então há muita folga.
- **Anúncios**: o YouTube pode exibir anúncios nos vídeos. As regras da API não permitem esconder nem pular, e o app não tenta.
- **Player visível**: ele precisa ficar na tela. O app não toca em segundo plano com a tela bloqueada.
- **Login**: o acesso dura cerca de 1 hora. Passado esse tempo, só é preciso entrar de novo ao atualizar os canais. Para assistir, o login não é necessário.
- **Incorporação bloqueada**: alguns criadores não permitem tocar fora do YouTube. Esses vídeos são ignorados.
- **Privacidade**: inscrições, histórico e tempo assistido ficam no armazenamento do navegador. Use **Apagar dados do app** para limpar.

## Estrutura

```
index.html        página
styles.css        visual
manifest.json     dados do app instalável
sw.js             cache dos arquivos do app
icon.svg          ícone
js/config.js      ajustes e ID de cliente
js/auth.js        login do Google
js/youtube.js     chamadas à YouTube Data API
js/takeout.js     leitura do histórico do Takeout
js/schedule.js    montagem da grade
js/player.js      player do YouTube
js/store.js       armazenamento local
js/app.js         tela e lógica geral
```
