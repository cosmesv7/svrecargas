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
    // 1. Validar segredo recebido pela URL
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

    // 2. Ler notificação da PushinPay
    const data = JSON.parse(event.body || "{}");

    const paymentId = String(data.id || "");
    const status = String(data.status || "").toLowerCase();

    if (
      !paymentId ||
      !["paid", "created", "canceled"].includes(status)
    ) {
      return json(400, {
        error: "Dados inválidos."
      });
    }

    // 3. Acessar armazenamento
   const { connectLambda, getStore } = await import("@netlify/blobs");

connectLambda(event);

const store = getStore({
  name: "sv-recargas-pagamentos",
  consistency: "strong"
});

    const order = await store.get(paymentId, {
      type: "json"
    });

    if (!order) {
      return json(404, {
        error: "Pedido não encontrado."
      });
    }

    // 4. Conferir valor recebido em centavos
    if (
      data.value !== undefined &&
      Number(data.value) !== Math.round(Number(order.value) * 100)
    ) {
      return json(400, {
        error: "Valor do pagamento não confere."
      });
    }

    // 5. Não permitir rebaixar pagamento aprovado
    if (order.paid === true) {
      return json(200, {
        received: true
      });
    }

    // 6. Atualizar pedido
    order.status = status;
    order.paid = status === "paid";

    await store.setJSON(paymentId, order);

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
