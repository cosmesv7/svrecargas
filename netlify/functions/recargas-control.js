const crypto = require("crypto");

const STORE_NAME = "sv-recargas-config";
const COOKIE_NAME = "sv_admin_session";
const SESSION_HOURS = 12;

const DEFAULT_CONFIG = {
  allEnabled: true,
  operators: {
    TIM: {
      enabled: true,
      offers: {
        20: { enabled: true, price: 15 },
        30: { enabled: true, price: 20 },
        40: { enabled: true, price: 25 }
      }
    },
    Claro: {
      enabled: true,
      offers: {
        20: { enabled: true, price: 15 },
        25: { enabled: true, price: 17 },
        30: { enabled: true, price: 20 },
        35: { enabled: true, price: 22 }
      }
    },
    Vivo: {
      enabled: true,
      offers: {
        20: { enabled: true, price: 15 },
        25: { enabled: true, price: 17 },
        30: { enabled: true, price: 20 },
        35: { enabled: true, price: 22 },
        40: { enabled: true, price: 25 },
        50: { enabled: true, price: 30 }
      }
    }
  }
};

const json = (statusCode, body, extraHeaders = {}) => ({
  statusCode,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders
  },
  body: JSON.stringify(body)
});

function getSecret() {
  return process.env.RECARGAS_ADMIN_PASSWORD || "";
}

function createSession(secret) {
  const expires = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  const data = String(expires);
  const signature = crypto
    .createHmac("sha256", secret)
    .update(data)
    .digest("hex");

  return `${data}.${signature}`;
}

function validSession(event, secret) {
  const cookie = event.headers?.cookie || event.headers?.Cookie || "";
  const match = cookie.match(
    new RegExp(`${COOKIE_NAME}=([^;]+)`)
  );

  if (!match) return false;

  const parts = match[1].split(".");
  if (parts.length !== 2) return false;

  const expires = Number(parts[0]);
  if (!Number.isFinite(expires) || expires < Date.now()) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(parts[0])
    .digest("hex");

  const receivedBuffer = Buffer.from(parts[1]);
  const expectedBuffer = Buffer.from(expected);

  return receivedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(receivedBuffer, expectedBuffer);
}

function cookie(value, maxAge) {
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function validateConfig(config) {
  if (
    !config ||
    typeof config !== "object" ||
    typeof config.allEnabled !== "boolean" ||
    !config.operators
  ) return false;

  for (const operator of Object.keys(DEFAULT_CONFIG.operators)) {
    const current = config.operators[operator];
    const defaults = DEFAULT_CONFIG.operators[operator];

    if (!current || typeof current.enabled !== "boolean") {
      return false;
    }

    for (const credit of Object.keys(defaults.offers)) {
      const offer = current.offers?.[credit];

      if (
        !offer ||
        typeof offer.enabled !== "boolean" ||
        !Number.isInteger(offer.price) ||
        offer.price < 1 ||
        offer.price > 500
      ) return false;
    }
  }

  return true;
}

async function getConfig(event) {
  const { connectLambda, getStore } = await import("@netlify/blobs");
  connectLambda(event);

  const store = getStore({ name: STORE_NAME });
  const saved = await store.get("settings", { type: "json" });

  return saved || DEFAULT_CONFIG;
}

async function saveConfig(event, config) {
  const { connectLambda, getStore } = await import("@netlify/blobs");
  connectLambda(event);

  const store = getStore({ name: STORE_NAME });
  await store.setJSON("settings", config);
}

exports.handler = async (event) => {
  const method = event.httpMethod;

  if (method === "OPTIONS") {
    return json(204, {});
  }

  const secret = getSecret();

  if (!secret) {
    return json(500, {
      error: "Senha administrativa não configurada no Netlify."
    });
  }

  try {
    if (method === "GET") {
      const view = event.queryStringParameters?.view;

      if (view === "admin") {
        if (!validSession(event, secret)) {
          return json(401, { error: "Faça login novamente." });
        }

        return json(200, await getConfig(event));
      }

      const config = await getConfig(event);

      return json(200, config);
    }

    if (method !== "POST") {
      return json(405, { error: "Método não permitido." });
    }

    const data = JSON.parse(event.body || "{}");

    if (data.action === "login") {
      const received = String(data.password || "");
      const a = Buffer.from(received);
      const b = Buffer.from(secret);

      const correct = a.length === b.length &&
        crypto.timingSafeEqual(a, b);

      if (!correct) {
        return json(401, { error: "Senha incorreta." });
      }

      const session = createSession(secret);

      return json(200, { success: true }, {
        "Set-Cookie": cookie(
          session,
          SESSION_HOURS * 60 * 60
        )
      });
    }

    if (!validSession(event, secret)) {
      return json(401, { error: "Sessão inválida. Faça login." });
    }

    if (data.action === "logout") {
      return json(200, { success: true }, {
        "Set-Cookie": cookie("", 0)
      });
    }

    if (data.action === "save") {
      if (!validateConfig(data.config)) {
        return json(400, {
          error: "Configuração inválida."
        });
      }

      await saveConfig(event, data.config);

      return json(200, {
        success: true,
        message: "Configurações salvas."
      });
    }

    return json(400, { error: "Ação inválida." });

  } catch (error) {
    console.error("Erro recargas-control:", error);

    return json(500, {
      error: "Erro ao processar a configuração."
    });
  }
};
