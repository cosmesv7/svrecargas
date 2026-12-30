const { randomUUID } = require("crypto");

const PRICE_TABLE = {
  TIM: { 20: 15, 30: 20, 40: 25 },
  Claro: { 20: 15, 25: 17, 30: 20, 35: 22 },
  Vivo: { 20: 15, 25: 17, 30: 20, 35: 22, 40: 25, 50: 30 }
};

const json = (statusCode, body) => ({
  statusCode,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  },
  body: JSON.stringify(body)
});

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Método não permitido." });
  }

  const token = process.env.PUSHINPAY_TOKEN;
  const webhookUrl = process.env.PUSHINPAY_WEBHOOK_URL;
  const webhookSecret = process.env.PUSHINPAY_WEBHOOK_TOKEN;
  const apiUrl = (process.env.PUSHINPAY_API_URL || "").replace(/\/+$/, "");

  if (!token || !webhookUrl || !webhookSecret || !apiUrl) {
    return json(500, {
      error: "Configure as variáveis da PushinPay no Netlify."
    });
  }

  try {
    const { connectLambda, getStore } = await import("@netlify/blobs");
    connectLambda(event);
    const configStore = getStore({ name: "sv-recargas-config" });
    const savedConfig = await configStore.get("config", { type: "json" });
    if (savedConfig) {
      if (savedConfig.operators?.[operator] === false) return json(400, { error: "Esta operadora está temporariamente desativada." });
      if (savedConfig.offers?.[operator]?.[String(credit)] === false) return json(400, { error: "Esta opção de recarga está temporariamente desativada." });
      const configuredPrice = savedConfig.prices?.[operator]?.[String(credit)];
      if (Number.isInteger(configuredPrice) && configuredPrice > 0 && configuredPrice <= 500) pay = configuredPrice;
    }
    if (!pay) return json(400, { error: "Oferta inválida. Escolha novamente." });

    const parsedApi = new URL(apiUrl);
    const parsedWebhook = new URL(webhookUrl);

    if (
      parsedApi.protocol !== "https:" ||
      parsedApi.hostname !== "api.pushinpay.com.br"
    ) {
      return json(500, {
        error: "Endereço da API PushinPay inválido."
      });
    }

    if (
      parsedWebhook.hostname !== "svrecargas.netlify.app" ||
      parsedWebhook.pathname !== "/.netlify/functions/pushinpay-webhook" ||
      parsedWebhook.searchParams.get("token") !== webhookSecret
    ) {
      return json(500, {
        error: "A URL de segurança do webhook está incorreta."
      });
    }

    const data = JSON.parse(event.body || "{}");

    const operator = String(data.operator || "");
    const credit = Number(data.credit);
    const phone = String(data.phone || "").replace(/\D/g, "");

    const customerName = String(data.customerName || "")
      .trim()
      .slice(0, 100);

    let pay = PRICE_TABLE[operator]?.[credit];

    if (phone.length !== 10 && phone.length !== 11) {
      return json(400, {
        error: "Informe um celular válido com DDD."
      });
    }

    if (customerName.length < 2) {
      return json(400, {
        error: "Informe seu nome completo."
      });
    }

    // Criar cobrança PIX
    const response = await fetch(`${apiUrl}/pix/cashIn`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        value: Math.round(pay * 100),
        webhook_url: webhookUrl
      })
    });

    const payment = await response.json();

    if (!response.ok || !payment.id || !payment.qr_code) {
      console.error("Erro PushinPay:", payment);

      return json(502, {
        error: payment.message ||
          "Não foi possível gerar o Pix. Tente novamente."
      });
    }

    const orderId =
      `SV${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;

    // Salvar pedido no Netlify Blobs
    const store = getStore({
      name: "sv-recargas-pagamentos"
    });

    await store.setJSON(payment.id, {
      paymentId: payment.id,
      orderId,
      customerName,
      operator,
      credit,
      phone,
      value: pay,
      status: payment.status || "created",
      paid: payment.status === "paid",
      createdAt: new Date().toISOString()
    });

    return json(200, {
      paymentId: payment.id,
      orderId,
      value: pay,
      encodedImage: payment.qr_code_base64 || "",
      payload: payment.qr_code,
      expirationDate: null
    });

  } catch (error) {
    console.error("Erro create-pix:", error);

    return json(500, {
      error: "Não foi possível processar o pedido. Tente novamente."
    });
  }
};
