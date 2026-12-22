const json = (statusCode, body) => ({
  statusCode,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  },
  body: JSON.stringify(body)
});

exports.handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return json(405, {
      error: "Método não permitido."
    });
  }

  const id = String(event.queryStringParameters?.id || "").trim();

  // Validar o ID da cobrança
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) {
    return json(400, {
      error: "Identificação do pagamento inválida."
    });
  }

  try {
    const { getStore } = await import("@netlify/blobs");

    const store = getStore({
      name: "sv-recargas-pagamentos",
      consistency: "strong"
    });

    const payment = await store.get(id, {
      type: "json"
    });

    if (!payment) {
      return json(404, {
        error: "Pagamento não encontrado."
      });
    }

    return json(200, {
      status: payment.status || "created",
      paid: payment.paid === true
    });

  } catch (error) {
    console.error("Erro payment-status:", error);

    return json(500, {
      error: "Falha ao consultar o pagamento."
    });
  }
};
