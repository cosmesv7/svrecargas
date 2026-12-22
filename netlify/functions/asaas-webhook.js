const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify(body)
});

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Método não permitido." });
  const expected = process.env.ASAAS_WEBHOOK_TOKEN;
  const received = event.headers["asaas-access-token"] || event.headers["Asaas-Access-Token"];
  if (!expected || !received || received !== expected) return json(401, { error: "Não autorizado." });

  try {
    const payload = JSON.parse(event.body || "{}");
    if (payload.event !== "PAYMENT_RECEIVED" && payload.event !== "PAYMENT_CONFIRMED") return json(200, { received: true, ignored: true });
    const payment = payload.payment || {};
    const parts = String(payment.externalReference || "").split("|");
    if (parts.length !== 6 || parts[0] !== "SVR") return json(200, { received: true, ignored: true });

    const [, operator, credit, pay, phone, orderId] = parts;
    const waToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const templateName = process.env.WHATSAPP_TEMPLATE_NAME;
    const language = process.env.WHATSAPP_TEMPLATE_LANGUAGE || "pt_BR";
    if (!waToken || !phoneNumberId || !templateName) {
      console.log("Pagamento confirmado; WhatsApp Cloud API ainda não configurada.", orderId);
      return json(200, { received: true, whatsappConfigured: false });
    }

    const message = {
      messaging_product: "whatsapp",
      to: process.env.WHATSAPP_DESTINATION || "5511979904525",
      type: "template",
      template: {
        name: templateName,
        language: { code: language },
        components: [{
          type: "body",
          parameters: [
            { type: "text", text: orderId },
            { type: "text", text: operator },
            { type: "text", text: `R$ ${credit}` },
            { type: "text", text: `R$ ${pay}` },
            { type: "text", text: phone }
          ]
        }]
      }
    };
    const waResponse = await fetch(`https://graph.facebook.com/v22.0/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${waToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(message)
    });
    if (!waResponse.ok) {
      const details = await waResponse.text();
      console.error("Falha no envio WhatsApp:", details);
      return json(500, { error: "Pagamento confirmado, mas o aviso do WhatsApp falhou." });
    }
    return json(200, { received: true, whatsappSent: true });
  } catch (error) {
    console.error("Erro no webhook Asaas:", error);
    return json(500, { error: "Falha ao processar notificação." });
  }
};
