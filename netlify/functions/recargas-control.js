const crypto = require("crypto");
const { connectLambda, getStore } = require("@netlify/blobs");

const DEFAULT_CONFIG = {
  operators: {
    TIM: true,
    Claro: true,
    Vivo: true
  },
  offers: {
    TIM:{20:true,30:true,40:true},
    Claro:{20:true,25:true,30:true,35:true},
    Vivo:{20:true,25:true,30:true,35:true,40:true,50:true}
  },
  prices: {
    TIM: { 20: 15, 30: 20, 40: 25 },
    Claro: { 20: 15, 25: 17, 30: 20, 35: 22 },
    Vivo: { 20: 15, 25: 17, 30: 20, 35: 22, 40: 25, 50: 30 }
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

function sign(value, secret) {
  return crypto.createHmac("sha256", secret)
    .update(value)
    .digest("hex");
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function cookieValue(event) {
  const cookie = event.headers.cookie || event.headers.Cookie || "";
  const match = cookie.match(/sv_admin_session=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

function validSession(event, secret) {
  const token = cookieValue(event);
  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const [expires, signature] = parts;
  if (!/^\d+$/.test(expires) || Number(expires) < Date.now()) {
    return false;
  }

  return safeEqual(signature, sign(expires, secret));
}

function sessionCookie(secret) {
  const expires = String(Date.now() + 8 * 60 * 60 * 1000);
  const token = `${expires}.${sign(expires, secret)}`;

  return `sv_admin_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800`;
}

function clearCookie() {
  return "sv_admin_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
}

function normalizeConfig(config) {
  if (!config.offers) config.offers = {};
  for (const operator of ["TIM","Claro","Vivo"]) {
    if (!config.offers[operator]) config.offers[operator] = {};
    for (const credit of Object.keys(config.prices?.[operator] || {})) {
      if (typeof config.offers[operator][credit] !== "boolean") config.offers[operator][credit] = true;
    }
  }
  return config;
}

function validConfig(config) {
  if (!config || !config.operators || !config.prices) return false;

  for (const operator of ["TIM", "Claro", "Vivo"]) {
    if (typeof config.operators[operator] !== "boolean") return false;

    const prices = config.prices[operator];
    if (!prices || typeof prices !== "object" || !config.offers?.[operator]) return false;

    for (const [credit, price] of Object.entries(prices)) {
      if (typeof config.offers[operator][credit] !== "boolean") return false;
      if (
        !/^\d+$/.test(credit) ||
        !Number.isInteger(price) ||
        price < 1 ||
        price > 500
      ) return false;
    }
  }

  return true;
}

exports.handler = async (event) => {
  if (!["GET", "POST"].includes(event.httpMethod)) {
    return json(405, { error: "Método não permitido." });
  }

  const password = process.env.RECARGAS_ADMIN_PASSWORD;
  if (!password) {
    return json(500, { error: "Senha administrativa não configurada." });
  }

  try {
    connectLambda(event);
    const store = getStore({ name: "sv-recargas-config" });

    if (event.httpMethod === "GET") {
      const config = normalizeConfig(await store.get("config", { type: "json" }) || JSON.parse(JSON.stringify(DEFAULT_CONFIG)));
      const isAdmin = validSession(event, password);

      if (event.queryStringParameters?.public === "1") {
        return json(200, {
          operators: config.operators,
          prices: config.prices
        });
      }

      if (!isAdmin) {
        return json(401, { error: "Acesso não autorizado." });
      }

      return json(200, config);
    }

    const body = JSON.parse(event.body || "{}");

    if (body.action === "login") {
      if (!safeEqual(body.password, password)) {
        return json(401, { error: "Senha incorreta." });
      }

      return json(200, { ok: true }, {
        "Set-Cookie": sessionCookie(password)
      });
    }

    if (body.action === "logout") {
      return json(200, { ok: true }, {
        "Set-Cookie": clearCookie()
      });
    }

    if (!validSession(event, password)) {
      return json(401, { error: "Sessão expirada. Entre novamente." });
    }

    if (body.action === "save") {
      if (!validConfig(body.config)) {
        return json(400, { error: "Configuração inválida." });
      }

      await store.setJSON("config", body.config);
      return json(200, { ok: true, message: "Configuração salva." });
    }

    return json(400, { error: "Ação inválida." });

  } catch (error) {
    return json(500, { error: "Erro interno ao salvar a configuração." });
  }
};
