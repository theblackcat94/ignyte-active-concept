// Runs outside Next.js so app outages cannot suppress maintenance alerts.
import { createHash, createHmac } from "node:crypto";
import { readFile, writeFile, rename } from "node:fs/promises";

const stateFile = process.env.IGNYTE_MAINTENANCE_STATE_FILE ?? "/var/lib/ignyte/maintenance-alert-state.json";
const probeUrl = process.env.IGNYTE_MAINTENANCE_PROBE_URL ?? "https://ignyteactive.com/";
const recipients = (process.env.IGNYTE_MAINTENANCE_ALERT_EMAILS ?? "").split(",").map(v => v.trim()).filter(Boolean);
if (recipients.length !== 3 || recipients.some(v => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)))
  throw new Error("Configure exactly three maintenance alert recipients");

const hash = value => createHash("sha256").update(value).digest("hex");
const hmac = (key, value) => createHmac("sha256", key).update(value).digest();
async function send(to, subject, text) {
  if (process.env.IGNYTE_MAINTENANCE_DRY_RUN === "true") {
    console.info(`Dry-run maintenance email: ${subject} to ${to}`);
    return;
  }
  const { SES_AWS_ACCESS_KEY_ID: accessKey, SES_AWS_SECRET_ACCESS_KEY: secretKey,
    SES_AWS_REGION: region, SES_FROM_EMAIL: from, SES_AWS_SESSION_TOKEN: sessionToken } = process.env;
  if (!accessKey || !secretKey || !region || !from) throw new Error("SES is not configured");
  const host = `email.${region}.amazonaws.com`;
  const path = "/v2/email/outbound-emails";
  const body = JSON.stringify({ FromEmailAddress: from, Destination: { ToAddresses: [to] },
    Content: { Simple: { Subject: { Data: subject, Charset: "UTF-8" },
      Body: { Text: { Data: text, Charset: "UTF-8" } } } } });
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = hash(body);
  const headers = { "content-type": "application/json", host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate };
  if (sessionToken) headers["x-amz-security-token"] = sessionToken;
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers).sort().map(k => `${k}:${headers[k].trim()}\n`).join("");
  const canonicalRequest = ["POST", path, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${region}/ses/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, hash(canonicalRequest)].join("\n");
  const dateKey = hmac(`AWS4${secretKey}`, dateStamp);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, "ses");
  const signature = createHmac("sha256", hmac(serviceKey, "aws4_request")).update(stringToSign).digest("hex");
  const response = await fetch(`https://${host}${path}`, { method: "POST",
    headers: { ...headers, Authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` },
    body, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`SES rejected maintenance alert: HTTP ${response.status}`);
}

if (process.argv[2] === "--test-email") {
  const text = "This is a test of the IGNYTE Active maintenance alert. The site has not been taken offline. No action is needed.";
  await Promise.all(recipients.map(to => send(to, "TEST: IGNYTE Active maintenance alert", text)));
  console.info("Ignyte maintenance test emails accepted by SES");
  process.exit(0);
}
if (process.argv.length > 2) throw new Error("Unexpected maintenance alert argument");

let state = { phase: "healthy", failures: 0 };
try {
  const saved = JSON.parse(await readFile(stateFile, "utf8"));
  if (["healthy", "down"].includes(saved.phase) && Number.isSafeInteger(saved.failures)) state = saved;
} catch (error) { if (error?.code !== "ENOENT") throw error; }
let status = "unreachable";
try {
  const response = await fetch(probeUrl, { cache: "no-store", headers: { "User-Agent": "IgnyteIndependentHealth/1.0" }, signal: AbortSignal.timeout(8000) });
  status = String(response.status);
} catch { /* Network or DNS failure also counts as unavailable. */ }
const healthy = status === "200";
const now = new Date().toISOString();
if (healthy && state.phase === "down") {
  const text = `IGNYTE Active is responding normally again.\n\nChecked: ${now}\nURL: ${probeUrl}\nHTTP: 200\n`;
  await Promise.all(recipients.map(to => send(to, "IGNYTE Active is back online", text)));
  state = { phase: "healthy", failures: 0 };
  console.info("Ignyte recovery alert sent");
} else if (!healthy) {
  state.failures += 1;
  if (state.phase !== "down" && state.failures >= 2) {
    const text = `IGNYTE Active appears unavailable and customers may see the maintenance page.\n\nChecked: ${now}\nURL: ${probeUrl}\nHTTP: ${status}\n\nPlease check NGINX, ignyte.service, and recent deployment logs. This alert is sent once per incident.`;
    await Promise.all(recipients.map(to => send(to, "IGNYTE Active maintenance alert", text)));
    state.phase = "down";
    console.info("Ignyte outage alert sent");
  }
} else state.failures = 0;
const next = `${stateFile}.next`;
await writeFile(next, JSON.stringify(state), { mode: 0o600 });
await rename(next, stateFile);
console.info(`Ignyte probe: ${status}; state: ${state.phase}; failures: ${state.failures}`);
