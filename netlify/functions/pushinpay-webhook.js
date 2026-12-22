const crypto = require("crypto");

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
    return json(405, {
      error: "Método não permitido."
    });
  }

  try {
    // 1. Validar segredo do webhook
    const expected = process.env.PUSHINPAY_WEBHOOK_TOKEN;
    const received = event.queryStringParameters?.token || "";

    if (!expected || !received) {
      return json(401, {
        error: "Webhook não autorizado."
      });
    }

    const a = Buffer.from(expected);
    const b = Buffer.from(received);

    if (
      a.length !== b.length ||
      !crypto.timingSafeEqual(a, b)
    ) {
      return json(401, {
        error: "Webhook não autorizado."
      });
    }

    // 2. Ler o conteúdo recebido
    const raw = Buffer.from(
      event.body || "",
      event.isBase64Encoded ? "base64" : "utf8"
    ).toString("utf8").trim();

    let data;

    // Aceitar JSON ou formulário URL-encoded
    try {
      data = JSON.parse(raw);
    } catch {
      const params = new URLSearchParams(raw);
      data = Object.fromEntries(params.entries());
    }

    // 3. Identificar a transação
    const paymentId = String(
      data.transaction_id || data.id || ""
    ).trim().toLowerCase();

    const status = String(
      data.status || ""
    ).toLowerCase().trim();

    if (
      !paymentId ||
      !["paid", "created", "canceled", "expired"].includes(status)
    ) {
      console.error("Dados inválidos no webhook:", {
        hasPaymentId: Boolean(paymentId),
        status
      });

      return json(400, {
        error: "Dados inválidos."
      });
    }

    // 4. Conectar ao Netlify Blobs
    const { connectLambda, getStore } =
      await import("@netlify/blobs");

    connectLambda(event);

    const store = getStore({
      name: "sv-recargas-pagamentos"
    });

    // 5. Buscar pedido
    const order = await store.get(paymentId, {
      type: "json"
    });

    if (!order) {
      console.error("Pedido não encontrado:", paymentId);

      return json(404, {
        error: "Pedido não encontrado."
      });
    }

    // 6. Conferir valor em centavos
    if (
      data.value !== undefined &&
      Number(data.value) !== Math.round(Number(order.value) * 100)
    ) {
      return json(400, {
        error: "Valor do pagamento não confere."
      });
    }

    // 7. Não rebaixar pagamento já aprovado
    if (order.paid === true) {
      return json(200, {
        received: true
      });
    }

    // 8. Atualizar pedido
    order.status = status;
    order.paid = status === "paid";

    if (data.end_to_end_id) {
      order.endToEndId = String(data.end_to_end_id);
    }

    await store.setJSON(paymentId, order);

    console.log("Webhook processado:", {
      paymentId,
      status,
      paid: order.paid
    });

    return json(200, {
      received: true
    });

  } catch (error) {
    console.error("Erro webhook PushinPay:", error);

    return json(500, {
      error: "Erro ao processar webhook."
    });
  }
};
