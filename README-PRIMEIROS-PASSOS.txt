SV RECARGAS + ASAAS — PRIMEIROS PASSOS

O QUE ESTA VERSÃO FAZ
- Mantém o visual e as ofertas que já existiam no HTML.
- Gera uma cobrança Pix individual no Asaas.
- Mostra QR Code e Pix copia e cola.
- Consulta o status no Asaas automaticamente a cada 5 segundos.
- Recebe webhook do Asaas para confirmar pagamento.
- Tem suporte opcional para aviso automático ao WhatsApp via WhatsApp Cloud API.

IMPORTANTE
Este pacote ainda NÃO está conectado à sua conta. Não cole API Key em arquivos HTML, mensagens ou chats. Configure-a somente nas variáveis privadas do Netlify.

PUBLICAÇÃO
1. Crie um repositório no GitHub (pode ser privado) e envie todos os arquivos e pastas deste pacote para a raiz do repositório. A página fica dentro de public/ e as funções dentro de netlify/functions/.
2. No Netlify, escolha Add new project > Import an existing project > GitHub e selecione o repositório.
3. Publish directory: public   (o netlify.toml já informa isso).
4. Faça o deploy. As funções ficam em netlify/functions.

VARIÁVEIS NO NETLIFY
No projeto: Project configuration > Environment variables, adicione:
- ASAAS_API_KEY = sua chave de API de PRODUÇÃO do Asaas (somente depois dos testes)
- ASAAS_API_URL = https://api.asaas.com/v3
- ASAAS_WEBHOOK_TOKEN = token aleatório forte com 32 a 255 caracteres, sem espaços. NÃO use a API Key do Asaas aqui.

Depois de salvar/alterar variáveis, faça novo deploy.

WEBHOOK ASAAS
No Asaas, acesse Integrações > Webhooks > Criar webhook.
- URL: https://SEU-SITE.netlify.app/.netlify/functions/asaas-webhook
- API version: 3
- Token de autenticação: exatamente o valor de ASAAS_WEBHOOK_TOKEN
- Ativo: sim
- Tipo de envio: sequencial
- Evento: PAYMENT_RECEIVED (e opcionalmente PAYMENT_CONFIRMED)
Salve e faça primeiro um teste no Sandbox. Sandbox e produção usam chaves e webhooks separados.

AVISO AUTOMÁTICO NO WHATSAPP
Para o sistema enviar uma mensagem automaticamente ao número 5511979904525 depois do pagamento, é necessário configurar a WhatsApp Business Platform (Cloud API) da Meta, com número remetente habilitado e modelo de mensagem aprovado. O WhatsApp comum ou apenas um link wa.me não permite envio automático pelo servidor.
Adicione no Netlify:
- WHATSAPP_ACCESS_TOKEN = token de acesso da Meta
- WHATSAPP_PHONE_NUMBER_ID = ID do número remetente na Meta
- WHATSAPP_DESTINATION = 5511979904525
- WHATSAPP_TEMPLATE_NAME = nome do modelo aprovado
- WHATSAPP_TEMPLATE_LANGUAGE = pt_BR

O modelo aprovado deve ser do tipo utilidade e ter 5 variáveis no corpo, nesta ordem:
1. número do pedido
2. operadora
3. valor da recarga
4. valor pago
5. telefone que receberá a recarga
Sugestão de texto para o modelo:
"Pagamento confirmado! Pedido {{1}}. Operadora: {{2}}. Recarga: {{3}}. Pago: {{4}}. Número para recarga: {{5}}."

OBSERVAÇÕES DE OPERAÇÃO
- O código valida os preços no servidor para impedir que o valor seja alterado pelo navegador.
- O fluxo cria um cadastro de cliente no Asaas por pedido. Para uma operação maior, vale adicionar busca/reutilização de clientes e armazenamento persistente de pedidos.
- O sistema confirma o pagamento; ele NÃO realiza a recarga telefônica automaticamente. Para isso é necessária uma API de distribuição de recargas/operadora.
- Antes de vender de verdade, teste todo o fluxo no Sandbox do Asaas.
